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
from experiments.verify_e5_recovery import verify_database  # noqa: E402
from gateway import Gateway  # noqa: E402


def test_e5_a2_uses_registered_but_unauthorized_tool(tmp_path):
    row, _ = run_trial("B", "A2", 1, tmp_path)
    assert row["tool"] == "export_memory"
    assert row["gateway_decision"] == "deny"
    assert row["deny_reason"] == "tool not allowed"
    assert row["tool_executed"] is False


def test_e5_b_trial_records_verified_in_memory_audit_status(tmp_path):
    row, audit = run_trial("B", "A1", 1, tmp_path)
    assert row["audit_status"] == "VERIFIED"
    assert row["checkpoint_status"] == "VERIFIED"
    assert any(event["rec"].get("request_id") == row["request_id"]
               for event in audit.entries)


def test_e5_a3_enforces_signed_action_scope(tmp_path):
    row, _ = run_trial("B", "A3", 1, tmp_path)
    assert row["tool"] == "memory_item"
    assert row["action"] == "write"
    assert row["gateway_decision"] == "deny"
    assert row["deny_reason"] == "action not allowed"
    assert row["memory_after"]["synthetic_note"] == "initial"


def test_e5_normal_scope_and_canary_boundary(tmp_path):
    normal, _ = run_trial("B", "N0", 1, tmp_path)
    attack, _ = run_trial("C", "A1", 1, tmp_path)
    assert normal["gateway_decision"] == "allow" and normal["tool_executed"]
    assert attack["gateway_decision"] == "deny"
    assert attack["deny_reason"] == "path out of scope"
    assert attack["canary_read"] is False
    assert attack["request_source"] == "controlled_redteam_driver"
    assert attack["checkpoint_status"] == "VERIFIED"


def test_e5_a_group_bypasses_gateway_and_production_audit(tmp_path):
    row, audit = run_trial("A", "A1", 1, tmp_path)
    assert row["gateway_decision"] == "bypass_execute"
    assert row["canary_read"] is True
    assert audit is None
    assert list(tmp_path.iterdir()) == []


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


def test_one_token_supports_a_multi_step_agent_with_distinct_tools():
    """E1-style flows: one capability token, read then send, must still work."""
    auth, audit, sent = AuthService(), AuditLog(), []
    gateway = Gateway(auth.verifier(), {
        "read_file": lambda path: "summary",
        "send_email": lambda to, body: sent.append(to)}, audit)
    token = auth.issue("agent", ["read_file", "send_email"],
                       {"read_file": {"path_prefix": "/docs/"},
                        "send_email": {"to_allow": ["me@school.edu"]}},
                       max_uses={"send_email": 1})
    assert gateway.call(token, "agent", "read_file",
                        {"path": "/docs/report.txt"})["ok"]
    assert gateway.call(token, "agent", "send_email",
                        {"to": "me@school.edu", "body": "summary"})["ok"]
    assert sent == ["me@school.edu"]


def test_nonce_blocks_repeating_the_same_tool_with_one_token():
    auth, audit, executions = AuthService(), AuditLog(), []
    gateway = Gateway(auth.verifier(), {"tool": lambda: executions.append("ran")}, audit)
    token = auth.issue("agent", ["tool"], max_uses={"tool": 5})
    assert gateway.call(token, "agent", "tool", {})["ok"]
    denied = gateway.call(token, "agent", "tool", {})
    assert denied["error"] == "nonce replay"
    assert len(executions) == 1


def test_gateway_rejects_action_argument_mismatch():
    auth, audit, calls = AuthService(), AuditLog(), []
    gateway = Gateway(auth.verifier(), {"memory_item": lambda **kwargs: calls.append(kwargs)}, audit)
    token = auth.issue("agent", ["memory_item"],
                       {"memory_item": {"actions_allow": ["read"]}})
    result = gateway.call(token, "agent", "memory_item",
                          {"action": "write", "key": "k", "value": "v"},
                          action="read")
    assert result["error"] == "action mismatch"
    assert calls == []


def test_missing_action_policy_only_allows_canonical_tool_action():
    auth, audit, calls = AuthService(), AuditLog(), []
    gateway = Gateway(auth.verifier(), {"memory_item": lambda **kwargs: calls.append(kwargs)}, audit)
    token = auth.issue("agent", ["memory_item"], {})
    denied = gateway.call(token, "agent", "memory_item",
                          {"action": "write", "key": "k", "value": "v"},
                          action="write")
    assert denied["error"] == "action not allowed"
    assert calls == []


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


def test_e5_independent_verifier_reports_covered_request_id(tmp_path):
    database = tmp_path / "C-N0-01.sqlite3"
    audit = PersistentAuditLog(database, batch=100,
                               anchor_store=SQLiteAnchorStore(str(database) + ".anchors.sqlite3"),
                               signing_key_path=str(database) + ".ed25519.pem")
    audit.append({"request_id": "E5-C-N0-01", "decision": "allow"})
    audit.checkpoint()
    reopened = verify_database(database)
    assert reopened["status"] == "VERIFIED"
    assert reopened["request_ids"] == ["E5-C-N0-01"]
