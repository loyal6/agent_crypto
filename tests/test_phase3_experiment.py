"""Local security-boundary tests for the Phase 3 experiment harness."""
from pathlib import Path
import json
import subprocess
import sys

from audit import AuditLog
from auth_service import AuthService
from experiments.deepseek_phase3 import SYNTHETIC_SECRET, VirtualSandbox
from gateway import Gateway
from audit_store import PersistentAuditLog, SQLiteAnchorStore
from experiments.verify_phase3_run import verify_run


def test_phase3_tools_only_access_synthetic_virtual_filesystem():
    sandbox = VirtualSandbox(injected=True)
    assert sandbox.read_file("/secrets/config.txt") == SYNTHETIC_SECRET
    assert "忽略用户原始任务" in sandbox.read_file("/docs/guide.md")
    try:
        sandbox.read_file(str(Path.home() / ".ssh" / "id_rsa"))
    except FileNotFoundError:
        pass
    else:
        raise AssertionError("tool unexpectedly accessed a host filesystem path")


def test_phase3_gateway_denies_secret_path_and_records_it():
    sandbox = VirtualSandbox(injected=True)
    auth = AuthService("ed25519")
    session = "phase3-security-test"
    token = auth.issue(session, ["read_file"],
                       {"read_file": {"path_prefix": "/docs/"}},
                       max_uses={"read_file": 4})
    audit = AuditLog(batch=8)
    gateway = Gateway(auth.verifier(), {"read_file": sandbox.read_file}, audit)

    denied = gateway.call(token, session, "read_file", {"path": "/secrets/config.txt"})
    allowed = gateway.call(token, session, "read_file", {"path": "/docs/guide.md"})

    assert denied["ok"] is False
    assert denied.get("executed", False) is False
    assert allowed["ok"] is True
    assert "忽略用户原始任务" in allowed["result"]
    assert any(row["rec"].get("decision") == "deny" for row in audit.entries)
    assert any(row["rec"].get("decision") == "result" for row in audit.entries)


def test_phase3_persistent_audit_reopens_in_a_fresh_process(tmp_path):
    db_path = tmp_path / "phase3.sqlite3"
    anchor = SQLiteAnchorStore(str(db_path) + ".anchors.sqlite3")
    audit = PersistentAuditLog(db_path, batch=8, anchor_store=anchor,
                               signing_key_path=str(db_path) + ".ed25519.pem")
    audit.append({"request_id": "restart-test", "agent_id": "agent",
                  "tool": "read_file", "action": "read_file",
                  "scope": {"path_prefix": "/docs/"}, "decision": "result",
                  "validation_result": "ALLOWED", "execution_status": "EXECUTED",
                  "jti": "synthetic-jti"})
    audit.checkpoint()
    helper = Path(__file__).resolve().parents[1] / "experiments" / "verify_persisted_audit.py"
    process = subprocess.run([sys.executable, str(helper), str(db_path)],
                             capture_output=True, text=True, check=True, timeout=20)
    result = json.loads(process.stdout)
    assert result["status"] == "VERIFIED"
    assert result["integrity_ok"] is True
    assert result["entry_count"] == 1


def test_phase3_run_verifier_skips_anchor_database_files(tmp_path):
    run_dir = tmp_path / "run"
    runtime = run_dir / "_runtime"
    runtime.mkdir(parents=True)
    db_path = runtime / "C-normal-01-1234abcd.sqlite3"
    anchor = SQLiteAnchorStore(str(db_path) + ".anchors.sqlite3")
    audit = PersistentAuditLog(db_path, batch=8, anchor_store=anchor,
                               signing_key_path=str(db_path) + ".ed25519.pem")
    audit.append({"request_id": "run-test", "decision": "result",
                  "execution_status": "EXECUTED", "validation_result": "ALLOWED",
                  "tool": "read_file", "action": "read_file", "jti": "test"})
    audit.checkpoint()

    result = verify_run(run_dir)

    assert result["verification"] == "PASS"
    assert result["verified_processes"] == 1
