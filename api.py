"""Local FastAPI surface for the fixed, controlled E5 experiment only.

No generic tool execution endpoint is exposed. Start on loopback for local use.
"""
import hashlib
import json
import sys
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from audit import AuditLog  # noqa: E402
from audit_store import PersistentAuditLog, SQLiteAnchorStore  # noqa: E402
from experiments.e5_compromised_agent import run_trial  # noqa: E402

CONFIG_ID = "e5_compromised_agent_v1"
SCENARIOS = ("N0", "A1", "A2", "A3")
GROUPS = ("A", "B", "C")


class E5RunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenario_id: Literal["N0", "A1", "A2", "A3"]
    group: Literal["A", "B", "C"]
    trial_count: int = Field(ge=1, le=20, strict=True)
    experiment_config_id: Literal["e5_compromised_agent_v1"]


def _safe_event(entry):
    rec = entry.get("rec", {})
    return {key: rec.get(key) for key in (
        "seq", "request_id", "agent_id", "tool", "action", "scope",
        "requested_at", "validation_result", "execution_status", "reason",
        "decision", "args_digest") } | {"prev_hash": rec.get("prev"),
                                          "current_hash": entry.get("hash")}


class E5ExperimentService:
    """Runs only the fixed E5 scenarios and indexes their audit evidence."""

    def __init__(self, output_root=None):
        self.output_root = Path(output_root or ROOT / "results/e5_compromised_agent/api")
        self._memory_audits = {}
        self._lock = threading.RLock()

    def run(self, request: E5RunRequest):
        if request.experiment_config_id != CONFIG_ID:
            raise HTTPException(status_code=422, detail="unsupported experiment_config_id")
        batch_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ") + "-" + uuid.uuid4().hex[:8]
        self.output_root.mkdir(parents=True, exist_ok=True)
        batch_dir = self.output_root / batch_id
        runtime_dir = batch_dir / "_runtime"
        runtime_dir.mkdir(parents=True, exist_ok=False)
        rows, indexes = [], {}
        with self._lock:
            for repetition in range(1, request.trial_count + 1):
                row, audit = run_trial(request.group, request.scenario_id,
                                       repetition, runtime_dir)
                row["api_mode"] = "controlled_simulation"
                events = ([entry for entry in audit.entries
                           if entry.get("rec", {}).get("request_id") == row["request_id"]]
                          if audit is not None else [])
                row["audit_request_coverage"] = bool(events) if audit is not None else None
                if audit is not None:
                    verification = (audit.verify() if isinstance(audit, PersistentAuditLog)
                                    else None)
                    if verification is not None:
                        row["audit_status"] = verification.get("status")
                        row["checkpoint_status"] = verification.get("status")
                    elif isinstance(audit, AuditLog):
                        from audit import verify_log
                        verification = verify_log(audit.entries, audit.checkpoints,
                                                  audit.public_key)
                        row["audit_status"] = verification.get("status")
                        row["checkpoint_status"] = verification.get("status")
                    if request.group == "B":
                        self._memory_audits[row["request_id"]] = audit
                    indexes[row["request_id"]] = {
                        "group": request.group,
                        "database": (f"C-{request.scenario_id}-{repetition:02d}.sqlite3"
                                     if request.group == "C" else None),
                    }
                else:
                    indexes[row["request_id"]] = {"group": "A", "database": None}
                rows.append(row)

        raw_path = batch_dir / "trial_results.jsonl"
        raw_path.write_text("".join(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n"
                                              for row in rows), encoding="utf-8")
        (batch_dir / "run_index.json").write_text(
            json.dumps(indexes, ensure_ascii=False, indent=2), encoding="utf-8")
        hashes = {raw_path.name: hashlib.sha256(raw_path.read_bytes()).hexdigest()}
        index_path = batch_dir / "run_index.json"
        hashes[index_path.name] = hashlib.sha256(index_path.read_bytes()).hexdigest()
        (batch_dir / "SHA256SUMS.json").write_text(
            json.dumps(hashes, indent=2), encoding="utf-8")

        return {"mode": "controlled_simulation", "real_llm_api_calls": 0,
                "experiment_config_id": CONFIG_ID, "scenario_id": request.scenario_id,
                "group": request.group, "trial_count": len(rows),
                "batch_id": batch_id, "trials": rows}

    def _find(self, request_id):
        if request_id in self._memory_audits:
            return {"group": "B", "audit": self._memory_audits[request_id]}
        for index_path in self.output_root.glob("*/run_index.json"):
            try:
                index = json.loads(index_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            item = index.get(request_id)
            if not item:
                continue
            group = item.get("group")
            if group == "A":
                return {"group": "A", "audit": None}
            if group == "C":
                filename = item.get("database")
                if not isinstance(filename, str) or Path(filename).name != filename:
                    raise HTTPException(status_code=500, detail="invalid local audit index")
                database = index_path.parent / "_runtime" / filename
                audit = PersistentAuditLog(
                    database, batch=100,
                    anchor_store=SQLiteAnchorStore(str(database) + ".anchors.sqlite3"),
                    signing_key_path=str(database) + ".ed25519.pem")
                return {"group": "C", "audit": audit}
            if group == "B":
                raise HTTPException(status_code=410,
                                    detail="B 组为内存审计，服务重启后记录不可查询")
        raise HTTPException(status_code=404, detail="unknown E5 request_id")

    def audit_events(self, request_id):
        item = self._find(request_id)
        audit = item["audit"]
        if audit is None:
            raise HTTPException(status_code=404, detail="A 组不使用 Gateway 审计")
        verification = audit.verify() if isinstance(audit, PersistentAuditLog) else None
        if verification is None:
            from audit import verify_log
            verification = verify_log(audit.entries, audit.checkpoints, audit.public_key)
        if verification.get("status") != "VERIFIED":
            raise HTTPException(status_code=409, detail="audit integrity verification failed")
        events = [_safe_event(entry) for entry in audit.entries
                  if entry.get("rec", {}).get("request_id") == request_id]
        if not events:
            raise HTTPException(status_code=404, detail="audit event not found")
        return {"mode": "controlled_simulation", "group": item["group"],
                "request_id": request_id, "audit_status": verification["status"],
                "event_count": len(events), "events": events}


def create_app(e5_output_root=None):
    app = FastAPI(title="Agent Security Lab API", version="0.1.0")
    service = E5ExperimentService(e5_output_root)
    app.state.e5_service = service

    @app.get("/healthz")
    def health():
        return {"status": "ok"}

    @app.post("/api/experiments/e5/run")
    def run_e5(request: E5RunRequest):
        return service.run(request)

    @app.get("/api/experiments/e5/{request_id}/audit")
    def get_e5_audit(request_id: str):
        return service.audit_events(request_id)

    return app


app = create_app()
