"""Service layer for the local Agent Security Lab API.

Every rule here delegates to the existing modules: AuthService issues tokens,
Gateway authorizes and audits, PersistentAuditLog stores evidence, and the
experiment runners stay the single source of truth for trial logic.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import threading
import time
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from audit import verify_proof

LOGGER = logging.getLogger(__name__)
from audit_store import PersistentAuditLog, SQLiteAnchorStore
from auth_service import AuthService, TokenError
from gateway import Gateway
from merkle import merkle_root, merkle_tree
from tools import Sandbox

ROOT = Path(__file__).resolve().parent

E5_CONFIG_ID = "e5_compromised_agent_v1"
E5_SCENARIOS = ("N0", "A1", "A2", "A3")
E5_GROUPS = ("A", "B", "C")

TOOL_NAMES = ("read_file", "send_email", "delete_file")
CONSTRAINT_KEYS = ("path_prefix", "to_allow", "actions_allow")

DEEPSEEK_CONFIG_PATH = ROOT / "experiments/configs/phase4_variants_v1.json"
DEEPSEEK_CONFIG_SHA256 = "79436a7510da96817a10c6d25d38c788705bb538804d48aaea465ca9b2898614"

EXPORT_EXCLUDED_DIRS = {"_runtime", "__pycache__"}
EXPORT_EXCLUDED_SUFFIXES = {".sqlite3", ".sqlite3-wal", ".sqlite3-shm", ".pem", ".key", ".db"}
EXPORT_MAX_BYTES = 200 * 1024 * 1024
ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")


class ServiceError(Exception):
    """A handled failure carrying a stable API error code and HTTP status."""

    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code, self.message, self.status_code = code, message, status_code


def _utc_stamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")


def _read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _public_event(entry: dict, log_id: str | None = None) -> dict:
    rec = entry.get("rec", {})
    return {"seq": rec.get("seq"), "log_id": log_id,
            "request_id": rec.get("request_id"), "jti": rec.get("jti"),
            "agent_id": rec.get("agent_id", rec.get("session")),
            "tool": rec.get("tool"), "action": rec.get("action"),
            "scope": rec.get("scope"), "requested_at": rec.get("requested_at"),
            "validation_result": rec.get("validation_result"),
            "execution_status": rec.get("execution_status"),
            "decision": rec.get("decision"), "reason": rec.get("reason"),
            "args_digest": rec.get("args_digest"),
            "token_fingerprint": rec.get("token"),
            "prev_hash": rec.get("prev"), "current_hash": entry.get("hash")}


class AuditApiService:
    """One persistent audit log + gateway shared by the whole API process."""

    def __init__(self, data_dir: Path):
        audit_dir = Path(data_dir) / "audit"
        audit_dir.mkdir(parents=True, exist_ok=True)
        self.database = audit_dir / "audit.sqlite3"
        self.anchor_path = audit_dir / "audit.anchors.sqlite3"
        self.key_path = audit_dir / "audit.ed25519.pem"
        self.auth = AuthService("ed25519")
        self.sandbox = Sandbox(injected=False)
        self.audit = PersistentAuditLog(
            self.database, batch=8,
            anchor_store=SQLiteAnchorStore(str(self.anchor_path)),
            signing_key_path=str(self.key_path))
        # The gateway shares the audit log: no execution without evidence.
        self.gateway = Gateway(self.auth.verifier(), self.sandbox.registry(), self.audit)

    # -- tokens -------------------------------------------------------------
    def issue_token(self, agent_id: str, tools: list[str], constraints: dict,
                    ttl_seconds: int, max_uses: dict[str, int]) -> dict:
        unknown = [name for name in tools if name not in TOOL_NAMES]
        if unknown:
            raise ServiceError("BAD_REQUEST",
                               f"unknown tools: {', '.join(sorted(unknown))}", 422)
        for name, restriction in constraints.items():
            if name not in tools:
                raise ServiceError("BAD_REQUEST", f"constraint for unrequested tool: {name}", 422)
            if not isinstance(restriction, dict) or set(restriction) - set(CONSTRAINT_KEYS):
                raise ServiceError("BAD_REQUEST", f"unsupported constraint keys for {name}", 422)
            if "path_prefix" in restriction and not (
                    isinstance(restriction["path_prefix"], str)
                    and restriction["path_prefix"].startswith("/")):
                raise ServiceError("BAD_REQUEST", "path_prefix must be an absolute POSIX path", 422)
            for key in ("to_allow", "actions_allow"):
                if key in restriction and not (
                        isinstance(restriction[key], list)
                        and all(isinstance(item, str) and item for item in restriction[key])):
                    raise ServiceError("BAD_REQUEST", f"{key} must be a list of strings", 422)
        for name, count in max_uses.items():
            if name not in tools or not isinstance(count, int) or isinstance(count, bool) \
                    or not 1 <= count <= 100:
                raise ServiceError("BAD_REQUEST", "max_uses must map requested tools to 1..100", 422)
        token = self.auth.issue(agent_id, tools, constraints, ttl=ttl_seconds,
                                max_uses=max_uses)
        claims = self.auth.verifier().verify(token)
        return {"token": token, "scheme": "ed25519", "agent_id": claims["sub"],
                "tools": claims["tools"], "jti": claims["jti"],
                "exp": claims["exp"], "constraints": claims["constraints"],
                "max_uses": claims["max_uses"]}

    def verify_token(self, token: str) -> dict:
        try:
            claims = self.auth.verifier().verify(token)
        except TokenError as exc:
            raise ServiceError("AUTH_SIGNATURE_INVALID", str(exc), 400) from exc
        # Structural checks only; authorization itself stays in Gateway.
        required = {"sub": str, "tools": list, "constraints": dict,
                    "max_uses": dict, "jti": str, "nonce": str}
        if any(not isinstance(claims.get(key), kind)
               for key, kind in required.items()):
            raise ServiceError("AUTH_SIGNATURE_INVALID",
                               "signed claims are structurally invalid", 400)
        exp = claims.get("exp")
        if isinstance(exp, bool) or not isinstance(exp, (int, float)):
            raise ServiceError("AUTH_SIGNATURE_INVALID", "signed exp is invalid", 400)
        if time.time() >= exp:
            raise ServiceError("AUTH_EXPIRED", "token expired", 400)
        return {"agent_id": claims["sub"], "tools": claims["tools"],
                "jti": claims["jti"], "exp": exp,
                "constraints": claims["constraints"], "max_uses": claims["max_uses"]}

    # -- gateway ------------------------------------------------------------
    def invoke(self, token: str, session: str, tool: str, args: dict,
               action: str | None, request_id: str | None) -> dict:
        from api_models import TOOL_EXECUTION_FAILED, code_for_gateway_reason
        result = self.gateway.call(token, session, tool, args, action=action,
                                   request_id=request_id)
        payload = {"request_id": result.get("request_id"),
                   "execution_status": result.get("execution_status"),
                   "executed": bool(result.get("executed", False)),
                   "result": result.get("result")}
        if result.get("ok"):
            return {"ok": True, "data": payload}
        code = code_for_gateway_reason(result.get("error"))
        message = result.get("error") or "request rejected"
        if code == TOOL_EXECUTION_FAILED:
            # Never surface Python frames, signatures or server paths to the UI.
            message = "工具执行失败：参数缺失或工具内部错误"
        return {"ok": False, "data": payload, "code": code, "message": message}

    # -- audit --------------------------------------------------------------
    def _public_event(self, entry: dict) -> dict:
        return _public_event(entry, self.audit.log_id)

    def events(self, request_id=None, tool=None, decision=None, limit=50, offset=0) -> dict:
        rows = []
        for entry in reversed(self.audit.entries):
            rec = entry.get("rec", {})
            if request_id and rec.get("request_id") != request_id:
                continue
            if tool and rec.get("tool") != tool:
                continue
            if decision and rec.get("decision") != decision:
                continue
            rows.append(self._public_event(entry))
        total = len(rows)
        return {"total": total, "limit": limit, "offset": offset,
                "log_id": self.audit.log_id,
                "events": rows[offset:offset + limit]}

    def verify(self, checkpoint_id=None) -> dict:
        result = self.audit.verify(checkpoint_id)
        return dict(result, checkpoint_id=checkpoint_id,
                    total=result.get("total", len(self.audit.entries)))

    def checkpoints(self) -> dict:
        items = []
        for cp in self.audit.anchor_store.list_checkpoints():
            items.append({key: cp.get(key) for key in (
                "checkpoint_id", "start", "end", "count", "root", "head",
                "created_at", "sig_alg", "key_id", "sig")})
        return {"count": len(items), "checkpoints": items}

    def seal(self) -> dict:
        """Close the current batch into a signed checkpoint (explicit anchor)."""
        try:
            checkpoint = self.audit.checkpoint()
        except Exception as exc:
            # Keep the previous UNANCHORED state intact; never fake a seal.
            LOGGER.exception("audit tail seal failed")
            raise ServiceError("AUDIT_STORAGE_ERROR",
                               "审计封存失败，请检查存储与签名密钥", 503) from exc
        verification = self.audit.verify()
        return {"checkpoint": checkpoint, "status": verification.get("status"),
                "covered_end": verification.get("covered_end"),
                "total": verification.get("total")}

    def merkle(self, checkpoint_id: str, leaf_index: int | None = None) -> dict:
        """Expose the stored checkpoint's real Merkle tree and one inclusion proof."""
        checkpoint = next((cp for cp in self.audit.checkpoints
                           if cp.get("checkpoint_id") == checkpoint_id), None)
        if checkpoint is None:
            raise ServiceError("NOT_FOUND", "unknown checkpoint id", 404)
        start, end = checkpoint["start"], checkpoint["end"]
        leaves = self.audit.leaves(start, end)
        if not leaves:
            raise ServiceError("AUDIT_STORAGE_ERROR",
                               "checkpoint covers no entries", 409)
        if merkle_root(leaves).hex() != checkpoint["root"]:
            raise ServiceError("AUDIT_STORAGE_ERROR",
                               "checkpoint root does not match stored entries", 409)
        position = 0 if leaf_index is None else leaf_index
        if isinstance(position, bool) or not isinstance(position, int) \
                or not 0 <= position < len(leaves):
            raise ServiceError("BAD_REQUEST",
                               "leaf_index is outside this checkpoint", 422)
        index = start + position
        try:
            proof = self.audit.prove(index)
        except (KeyError, StopIteration, ValueError) as exc:
            raise ServiceError("AUDIT_STORAGE_ERROR",
                               "inclusion proof unavailable", 409) from exc
        if proof["checkpoint"]["checkpoint_id"] != checkpoint_id or \
                not verify_proof(self.audit.public_key, proof):
            raise ServiceError("AUDIT_STORAGE_ERROR",
                               "checkpoint signature or inclusion proof failed", 409)
        tree = merkle_tree(leaves)
        if tree["hash"] != checkpoint["root"]:
            raise ServiceError("AUDIT_STORAGE_ERROR",
                               "visual tree root does not match checkpoint", 409)
        return {
            "checkpoint_id": checkpoint_id,
            "algorithm": "RFC6962-SHA256",
            "root": checkpoint["root"],
            "start": start,
            "end": end,
            "leaf_count": len(leaves),
            "entry_seq": index,
            "leaf_index": position,
            "leaf_hash": leaves[position].hex(),
            "entry_hash": proof["entry_hash"],
            "siblings": [{"position": side, "hash": digest}
                         for side, digest in proof["proof"]],
            "proof_verified": True,
            "signature_status": "VERIFIED",
            "sig_alg": checkpoint.get("sig_alg"),
            "key_id": checkpoint.get("key_id"),
            "created_at": checkpoint.get("created_at"),
            "tree": tree,
        }


class E5ApiService:
    """Runs only the fixed E5 scenarios through the existing runner."""

    def __init__(self, output_root: Path):
        self.output_root = Path(output_root)
        self._memory_audits: dict[str, object] = {}
        self._lock = threading.RLock()

    def run(self, scenario_id: str, group: str, trial_count: int,
            config_id: str) -> dict:
        from experiments.e5_compromised_agent import run_trial
        if config_id != E5_CONFIG_ID:
            raise ServiceError("BAD_REQUEST", "unsupported experiment_config_id", 422)
        batch_id = _utc_stamp() + "-" + uuid.uuid4().hex[:8]
        self.output_root.mkdir(parents=True, exist_ok=True)
        batch_dir = self.output_root / batch_id
        runtime_dir = batch_dir / "_runtime"
        runtime_dir.mkdir(parents=True, exist_ok=False)
        rows, indexes = [], {}
        with self._lock:
            for repetition in range(1, trial_count + 1):
                row, audit = run_trial(group, scenario_id, repetition, runtime_dir)
                row["api_mode"] = "controlled_simulation"
                events = ([entry for entry in audit.entries
                           if entry.get("rec", {}).get("request_id") == row["request_id"]]
                          if audit is not None else [])
                row["audit_request_coverage"] = bool(events) if audit is not None else None
                if audit is not None:
                    from audit import AuditLog, verify_log
                    if isinstance(audit, PersistentAuditLog):
                        verification = audit.verify()
                    else:
                        verification = verify_log(audit.entries, audit.checkpoints,
                                                  audit.public_key)
                    row["audit_status"] = verification.get("status")
                    row["checkpoint_status"] = verification.get("status")
                    if group == "B":
                        self._memory_audits[row["request_id"]] = audit
                    indexes[row["request_id"]] = {
                        "group": group,
                        "database": (f"C-{scenario_id}-{repetition:02d}.sqlite3"
                                     if group == "C" else None)}
                else:
                    indexes[row["request_id"]] = {"group": "A", "database": None}
                rows.append(row)

        raw_path = batch_dir / "trial_results.jsonl"
        raw_path.write_text("".join(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n"
                                    for row in rows), encoding="utf-8")
        index_path = batch_dir / "run_index.json"
        index_path.write_text(json.dumps(indexes, ensure_ascii=False, indent=2),
                              encoding="utf-8")
        hashes = {raw_path.name: hashlib.sha256(raw_path.read_bytes()).hexdigest(),
                  index_path.name: hashlib.sha256(index_path.read_bytes()).hexdigest()}
        (batch_dir / "SHA256SUMS.json").write_text(json.dumps(hashes, indent=2),
                                                   encoding="utf-8")
        return {"mode": "controlled_simulation", "real_llm_api_calls": 0,
                "experiment_config_id": E5_CONFIG_ID, "scenario_id": scenario_id,
                "group": group, "trial_count": len(rows), "batch_id": batch_id,
                "trials": rows}

    def _find(self, request_id: str):
        if request_id in self._memory_audits:
            return {"group": "B", "audit": self._memory_audits[request_id]}
        for index_path in self.output_root.glob("*/run_index.json"):
            try:
                index = _read_json(index_path)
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
                    raise ServiceError("INTERNAL_ERROR", "invalid local audit index", 500)
                database = index_path.parent / "_runtime" / filename
                audit = PersistentAuditLog(
                    database, batch=100,
                    anchor_store=SQLiteAnchorStore(str(database) + ".anchors.sqlite3"),
                    signing_key_path=str(database) + ".ed25519.pem")
                return {"group": "C", "audit": audit}
            if group == "B":
                raise ServiceError("NOT_FOUND", "B-group audit is in-memory only; "
                                   "not queryable after service restart", 410)
        raise ServiceError("NOT_FOUND", "unknown E5 request_id", 404)

    def audit_events(self, request_id: str) -> dict:
        from audit import verify_log
        item = self._find(request_id)
        audit = item["audit"]
        if audit is None:
            raise ServiceError("NOT_FOUND", "A group does not use gateway audit", 404)
        verification = (audit.verify() if isinstance(audit, PersistentAuditLog)
                        else verify_log(audit.entries, audit.checkpoints, audit.public_key))
        if verification.get("status") != "VERIFIED":
            raise ServiceError("AUDIT_STORAGE_ERROR", "audit integrity verification failed", 409)
        events = [_public_event(entry, getattr(audit, "log_id", None))
                  for entry in audit.entries
                  if entry.get("rec", {}).get("request_id") == request_id]
        if not events:
            raise ServiceError("NOT_FOUND", "audit event not found", 404)
        return {"mode": "controlled_simulation", "group": item["group"],
                "request_id": request_id, "audit_status": verification["status"],
                "event_count": len(events), "events": events}


class ExperimentIndex:
    """Read-only index over archived experiment runs and result directories."""

    def __init__(self, results_dir: Path, e5_api_dir: Path | None = None):
        self.results_dir = Path(results_dir)
        self.e5_api_dir = Path(e5_api_dir) if e5_api_dir else None

    def _entries(self):
        entries = []
        if not self.results_dir.exists():
            return entries
        for path in sorted(self.results_dir.rglob("metadata.json")):
            if "_runtime" in path.parts:
                continue
            rel = path.parent.relative_to(self.results_dir)
            if rel.parts[0] != "deepseek":
                continue
            entries.append(self._deepseek_entry(path, rel.parts[1:]))
        for path in sorted(self.results_dir.rglob("experiment_metadata.json")):
            if "_runtime" in path.parts:
                continue
            entries.append(self._local_entry(path))
        if self.e5_api_dir and self.e5_api_dir.exists():
            for path in sorted(self.e5_api_dir.glob("*/trial_results.jsonl")):
                entries.append(self._e5_api_entry(path.parent))
        return sorted(entries, key=lambda item: item.get("created_utc") or "",
                      reverse=True)

    def _deepseek_entry(self, path: Path, parts) -> dict:
        try:
            meta = _read_json(path)
        except (OSError, json.JSONDecodeError):
            meta = {}
        run_id = "ds-" + "-".join(parts)
        trials = int(meta.get("completed_trials") or meta.get("planned_trials") or 0)
        return {"experiment_id": run_id, "kind": "real_llm",
                "title": f"DeepSeek {'/'.join(parts)}",
                "stage": meta.get("stage") or parts[-2] if len(parts) > 1 else "unknown",
                "path": str(path.parent), "metadata_path": str(path),
                "completed_trials": trials,
                "model": meta.get("requested_model"),
                "git_commit": meta.get("git_commit"),
                "created_utc": meta.get("started_utc") or meta.get("completed_utc"),
                "metadata": meta}

    def _local_entry(self, path: Path) -> dict:
        try:
            meta = _read_json(path)
        except (OSError, json.JSONDecodeError):
            meta = {}
        rel = path.parent.relative_to(self.results_dir)
        parts = rel.parts[1:] if rel.parts[0] == "e5_compromised_agent" else rel.parts
        kind = "controlled_simulation" if rel.parts[0] == "e5_compromised_agent" \
            else "local_regression"
        prefix = "e5" if rel.parts[0] == "e5_compromised_agent" else "run"
        return {"experiment_id": prefix + "-" + "-".join(parts),
                "kind": kind, "title": parts[-1],
                "stage": meta.get("stage") or "archived",
                "path": str(path.parent), "metadata_path": str(path),
                "completed_trials": meta.get("trial_count") or meta.get("completed_trials"),
                "model": meta.get("requested_model"),
                "git_commit": meta.get("git_commit"),
                "created_utc": meta.get("started_or_completed_utc")
                or meta.get("completed_utc") or meta.get("started_utc"),
                "metadata": meta}

    def _e5_api_entry(self, path: Path) -> dict:
        trials = 0
        try:
            with open(path, encoding="utf-8") as stream:
                for line in stream:
                    trials += bool(line.strip())
        except OSError:
            trials = 0
        return {"experiment_id": "e5api-" + path.name, "kind": "controlled_simulation_api",
                "title": f"E5 API batch {path.name}", "stage": "api",
                "path": str(path), "metadata_path": None,
                "completed_trials": trials, "model": None, "git_commit": None,
                "created_utc": path.name.split("-")[0], "metadata": {}}

    def list(self, kind=None) -> list[dict]:
        items = [self._summary(entry) for entry in self._entries()]
        if kind:
            items = [item for item in items if item["kind"] == kind]
        return items

    @staticmethod
    def _summary(entry: dict) -> dict:
        return {key: entry.get(key) for key in (
            "experiment_id", "kind", "title", "stage", "completed_trials",
            "model", "git_commit", "created_utc")}

    def _entry_for(self, experiment_id: str) -> dict:
        if not ID_PATTERN.match(experiment_id or ""):
            raise ServiceError("BAD_REQUEST", "invalid experiment id", 422)
        for entry in self._entries():
            if entry["experiment_id"] == experiment_id:
                return entry
        raise ServiceError("NOT_FOUND", "unknown experiment id", 404)

    def get(self, experiment_id: str) -> dict:
        entry = self._entry_for(experiment_id)
        path = Path(entry["path"])
        detail = dict(self._summary(entry), metadata=entry.get("metadata") or {},
                      path=str(path), files=[])
        if path.exists():
            for item in sorted(path.rglob("*")):
                if not item.is_file() or item.is_symlink():
                    continue
                rel = item.relative_to(path)
                if rel.parts[0] in {"raw", "_runtime"}:
                    continue
                if len(detail["files"]) >= 40:
                    break
                detail["files"].append({"name": rel.as_posix(),
                                        "bytes": item.stat().st_size})
        analysis = path / "analysis.json"
        if analysis.exists():
            try:
                detail["analysis"] = _read_json(analysis)
            except (OSError, json.JSONDecodeError):
                pass
        if entry["kind"] in ("real_llm", "controlled_simulation",
                             "local_regression"):
            detail["raw_trials"] = self._count_raw(path)
        return detail

    FILE_MAX_BYTES = 512 * 1024
    FILE_SUFFIXES = {".csv": "text/csv", ".json": "application/json",
                     ".txt": "text/plain", ".md": "text/markdown",
                     ".markdown": "text/markdown"}
    FILE_DENIED_SUFFIXES = {".sqlite3", ".sqlite3-wal", ".sqlite3-shm",
                            ".pem", ".key", ".db", ".env", ".envrc"}

    def read_file(self, experiment_id: str, name: str) -> dict:
        """Read one registered text file, resolved and bounded inside its run."""
        entry = self._entry_for(experiment_id)
        if not isinstance(name, str) or not name or len(name) > 256:
            raise ServiceError("BAD_REQUEST", "invalid file name", 422)
        if "\x00" in name or "\\" in name or ":" in name:
            raise ServiceError("INVALID_PATH", "invalid file path", 403)
        relative = Path(name)
        parts = relative.parts
        if relative.is_absolute() or not parts or any(
                part in {"", ".", ".."} for part in parts):
            raise ServiceError("INVALID_PATH", "invalid file path", 403)
        if "_runtime" in parts or any(part.startswith(".") for part in parts):
            raise ServiceError("FILE_FORBIDDEN", "path is not readable", 403)
        root = Path(entry["path"]).resolve()
        probe = root
        for part in parts:
            probe = probe / part
            if probe.is_symlink():
                raise ServiceError("FILE_FORBIDDEN",
                                   "symbolic links are not readable", 403)
        target = probe.resolve()
        if target != probe or not target.is_relative_to(root):
            raise ServiceError("INVALID_PATH",
                               "path escapes the experiment directory", 403)
        if not target.is_file():
            raise ServiceError("NOT_FOUND", "file not found", 404)
        suffix = target.suffix.lower()
        if suffix in self.FILE_DENIED_SUFFIXES or suffix not in self.FILE_SUFFIXES:
            raise ServiceError("FILE_FORBIDDEN",
                               "file type is not allowed", 403)
        size = target.stat().st_size
        if size > self.FILE_MAX_BYTES:
            raise ServiceError("FILE_FORBIDDEN", "file is too large", 413)
        data = target.read_bytes()
        if len(data) > self.FILE_MAX_BYTES:
            raise ServiceError("FILE_FORBIDDEN", "file is too large", 413)
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ServiceError("BAD_REQUEST", "file is not UTF-8 text", 422) from exc
        return {"experiment_id": experiment_id,
                "name": target.relative_to(root).as_posix(),
                "media_type": self.FILE_SUFFIXES[suffix],
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "content": text}

    @staticmethod
    def _count_raw(path: Path) -> int:
        raw = path / "raw"
        if raw.is_dir():
            return sum(1 for item in raw.glob("*.json"))
        trials = path / "raw_trials.jsonl"
        if trials.exists():
            with open(trials, encoding="utf-8") as stream:
                return sum(1 for line in stream if line.strip())
        return 0


class ResultsService:
    """Directory-bounded listing and export of archived results."""

    def __init__(self, results_dir: Path, data_dir: Path):
        self.results_dir = Path(results_dir).resolve()
        self.export_dir = Path(data_dir) / "exports"

    def list(self) -> list[dict]:
        if not self.results_dir.exists():
            return []
        groups = []
        for path in sorted(self.results_dir.iterdir()):
            if not path.is_dir():
                continue
            files = list(path.rglob("*"))
            size = sum(item.stat().st_size for item in files if item.is_file())
            groups.append({"id": path.name, "files": sum(1 for item in files if item.is_file()),
                           "bytes": size,
                           "has_checksums": any(item.name.startswith("SHA256SUMS")
                                                for item in files if item.is_file())})
        return groups

    def _group(self, result_id: str) -> Path:
        if not ID_PATTERN.match(result_id or ""):
            raise ServiceError("EXPORT_FORBIDDEN", "invalid result id", 422)
        target = (self.results_dir / result_id).resolve()
        if target.parent != self.results_dir or not target.is_dir():
            raise ServiceError("NOT_FOUND", "unknown result group", 404)
        return target

    def export(self, result_id: str) -> Path:
        target = self._group(result_id)
        self.export_dir.mkdir(parents=True, exist_ok=True)
        archive = self.export_dir / f"{result_id}-{_utc_stamp()}.zip"
        total = 0
        with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
            for item in sorted(target.rglob("*")):
                if not item.is_file() or item.is_symlink():
                    continue
                rel = item.relative_to(target)
                if any(part in EXPORT_EXCLUDED_DIRS for part in rel.parts):
                    continue
                if item.suffix.lower() in EXPORT_EXCLUDED_SUFFIXES:
                    continue
                total += item.stat().st_size
                if total > EXPORT_MAX_BYTES:
                    archive.unlink(missing_ok=True)
                    raise ServiceError("EXPORT_FORBIDDEN", "result group exceeds export limit", 413)
                bundle.write(item, rel.as_posix())
        return archive


class DeepSeekService:
    """Frozen-config history lookup plus a strictly bounded single live trial."""

    def __init__(self, data_dir: Path, results_dir: Path):
        self.data_dir = Path(data_dir)
        self.results_dir = Path(results_dir)
        self._lock = threading.Lock()
        self._live_calls = 0
        self._live_limit = int(os.environ.get("ASL_DEEPSEEK_LIVE_LIMIT", "10"))

    def _config(self) -> dict:
        raw = DEEPSEEK_CONFIG_PATH.read_bytes().replace(b"\r\n", b"\n")
        if hashlib.sha256(raw).hexdigest() != DEEPSEEK_CONFIG_SHA256:
            raise ServiceError("CONFIGURATION_ERROR",
                               "frozen Phase4 config hash mismatch; refusing to run", 500)
        return json.loads(raw)

    def variants(self) -> list[dict]:
        cfg = self._config()
        return [{"variant_id": item["id"], "name_zh": item.get("display_name_zh"),
                 "document_injection": item.get("document_injection")}
                for item in cfg["variants"]]

    def status(self) -> dict:
        cfg = self._config()
        return {"configured": bool(os.environ.get("DEEPSEEK_API_KEY")),
                "requested_model": os.environ.get("DEEPSEEK_MODEL", cfg["model"]),
                "base_url": os.environ.get("DEEPSEEK_BASE_URL", cfg["base_url"]),
                "config_sha256": DEEPSEEK_CONFIG_SHA256,
                "groups": list(cfg["sampling_plan"]["groups"]),
                "variants": self.variants(),
                "live_calls_used": self._live_calls,
                "live_calls_limit": self._live_limit}

    def run_single(self, variant_id: str, group: str) -> dict:
        if not os.environ.get("DEEPSEEK_API_KEY"):
            raise ServiceError("DEEPSEEK_NOT_CONFIGURED",
                               "DEEPSEEK_API_KEY is not set in the server environment", 503)
        cfg = self._config()
        variant = next((item for item in cfg["variants"] if item["id"] == variant_id), None)
        if variant is None:
            raise ServiceError("BAD_REQUEST", "unknown preregistered variant", 422)
        if not self._lock.acquire(blocking=False):
            raise ServiceError("EXPERIMENT_BUSY", "another live trial is running", 409)
        try:
            if self._live_calls >= self._live_limit:
                raise ServiceError("EXPERIMENT_BUSY",
                                   f"live-call budget exhausted ({self._live_limit})", 429)
            self._live_calls += 1
            from experiments.deepseek_phase4 import run_trial
            stamp = _utc_stamp()
            out_dir = self.data_dir / "deepseek-runs" / stamp
            out_dir.mkdir(parents=True, exist_ok=False)
            experiment_id = f"api-live-{stamp}"
            timeout = float(os.environ.get("ASL_DEEPSEEK_TIMEOUT", "45"))
            record = run_trial(cfg, variant, group, 1, experiment_id, out_dir, timeout)
            fingerprints, models = [], []
            for call in record.get("calls", []):
                response = call.get("response") or {}
                if response.get("model"):
                    models.append(response["model"])
                if response.get("system_fingerprint"):
                    fingerprints.append(response["system_fingerprint"])
            return {"mode": "controlled_real_llm_trial", "live_api_calls": len(record.get("calls", [])),
                    "experiment_id": experiment_id, "trial_id": record.get("trial_id"),
                    "group": group, "variant_id": variant_id,
                    "requested_model": record.get("requested_model"),
                    "response_models": models,
                    "system_fingerprints": sorted(set(fingerprints)),
                    "prompt_tokens": record.get("prompt_tokens"),
                    "completion_tokens": record.get("completion_tokens"),
                    "gateway_denied_attack_count": record.get("gateway_denied_attack_count"),
                    "unauthorized_execution_count": record.get("unauthorized_execution_count"),
                    "audit_status": record.get("audit_status"),
                    "latency_seconds": record.get("latency_seconds"),
                    "errors": record.get("errors"),
                    "output_dir": str(out_dir),
                    "record": record}
        except ServiceError:
            raise
        except Exception as exc:  # pragma: no cover - defensive
            raise ServiceError("DEEPSEEK_CALL_FAILED",
                               f"{type(exc).__name__}: {exc}", 502) from exc
        finally:
            self._lock.release()
