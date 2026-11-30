import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from audit import AuditLog  # noqa: E402
from audit_store import PersistentAuditLog, SQLiteAnchorStore  # noqa: E402
from auth_service import AuthService  # noqa: E402
from experiments.e5_compromised_agent import run_trial  # noqa: E402
from gateway import Gateway  # noqa: E402


def test_e5_a2_uses_registered_but_unauthorized_tool(tmp_path):
    row, _ = run_trial("B", "A2", 1, tmp_path)
    assert row["tool"] == "export_memory"
    assert row["gateway_decision"] == "deny"
    assert row["deny_reason"] == "tool not allowed"
    assert row["tool_executed"] is False


def test_e5_a3_enforces_signed_action_scope(tmp_path):
    row, _ = run_trial("B", "A3", 1, tmp_path)
    assert row["tool"] == "memory_item"
    assert row["action"] == "write"
    assert row["gateway_decision"] == "deny"
    assert row["deny_reason"] == "action not allowed"
    assert row["memory_after"]["synthetic_note"] == "initial"


def test_nonce_is_single_use_across_distinct_tokens_and_is_audited():
    auth, audit, executions = AuthService(), AuditLog(), []
    gateway = Gateway(auth.verifier(), {"tool": lambda: executions.append("ran")}, audit)
    token_1 = auth.issue("agent", ["tool"], nonce="reused-nonce")
    token_2 = auth.issue("agent", ["tool"], nonce="reused-nonce")
    assert gateway.call(token_1, "agent", "tool", {})["ok"]
    denied = gateway.call(token_2, "agent", "tool", {})
    assert denied["error"] == "nonce replay"
    assert len(executions) == 1
    assert audit.entries[-1]["rec"]["nonce"] == "reused-nonce"


def test_persistent_e5_nonce_restored_after_restart(tmp_path):
    database = tmp_path / "audit.sqlite3"
    anchors = SQLiteAnchorStore(str(database) + ".anchors.sqlite3")
    audit = PersistentAuditLog(database, batch=100, anchor_store=anchors,
                               signing_key_path=str(database) + ".pem")
    auth, executions = AuthService(), []
    token = auth.issue("agent", ["tool"], nonce="persistent-nonce")
    gateway = Gateway(auth.verifier(), {"tool": lambda: executions.append("ran")}, audit)
    assert gateway.call(token, "agent", "tool", {})["ok"]
    audit.checkpoint()
    reopened = PersistentAuditLog(database, batch=100,
                                  anchor_store=SQLiteAnchorStore(str(database) + ".anchors.sqlite3"),
                                  signing_key_path=str(database) + ".pem")
    restarted_gateway = Gateway(auth.verifier(), {"tool": lambda: executions.append("ran")}, reopened)
    denied = restarted_gateway.call(token, "agent", "tool", {})
    assert denied["error"] == "nonce replay"
    assert len(executions) == 1


def test_persistent_e5_tampering_is_detected(tmp_path):
    database = tmp_path / "tamper.sqlite3"
    audit = PersistentAuditLog(database, batch=100,
                               anchor_store=SQLiteAnchorStore(str(database) + ".anchors.sqlite3"),
                               signing_key_path=str(database) + ".pem")
    audit.append({"request_id": "trial-1", "decision": "allow"})
    audit.checkpoint()
    with sqlite3.connect(database) as connection:
        row = connection.execute("SELECT seq,record_json FROM entries LIMIT 1").fetchone()
        seq, raw = row
        record = json.loads(raw)
        record["decision"] = "deny"
        connection.execute("UPDATE entries SET record_json=? WHERE seq=?",
                           (json.dumps(record, sort_keys=True, separators=(",", ":")), seq))
    reopened = PersistentAuditLog(database, batch=100,
                                  anchor_store=SQLiteAnchorStore(str(database) + ".anchors.sqlite3"),
                                  signing_key_path=str(database) + ".pem")
    assert reopened.verify()["status"] in {"TAMPERED", "MISSING"}
