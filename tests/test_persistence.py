"""SQLite-backed audit log, checkpoint, anchor, and restart tests."""
import json
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest

from audit_store import PersistentAuditLog, SQLiteAnchorStore


def new_log(tmp_path, name="audit"):
    db = tmp_path / f"{name}.sqlite3"
    anchor = SQLiteAnchorStore(tmp_path / f"{name}.anchors.sqlite3")
    return PersistentAuditLog(db, batch=4, anchor_store=anchor), db, anchor


def test_persistence_restart_verifies_chain_merkle_and_checkpoint(tmp_path):
    log, db_path, anchor = new_log(tmp_path)
    for i in range(6):
        log.append({"request_id": f"req-{i}", "agent_id": "agent-a",
                    "tool": "read_file", "action": "read_file", "scope": {"path_prefix": "/docs/"},
                    "requested_at": 1000 + i, "validation_result": "ALLOWED",
                    "execution_status": "EXECUTED", "decision": "result", "jti": f"jti-{i}"})
    log.checkpoint()
    log_id = log.log_id
    latest = anchor.latest_checkpoint()
    assert latest and latest["sig_alg"] == "Ed25519"
    assert latest["key_id"] == log.key_id
    assert latest["count"] == latest["end"] - latest["start"]
    assert len(anchor.list_checkpoints()) == 2

    restored = PersistentAuditLog(db_path, batch=4, anchor_store=anchor)
    assert restored.log_id == log_id
    assert restored.verify()["status"] == "VERIFIED"
    assert len(restored.entries) == 6
    assert restored.checkpoints == anchor.list_checkpoints()
    assert restored.request_status("req-5") == "EXECUTED"
    from audit import verify_proof
    assert verify_proof(restored.public_key, restored.prove(5))

    exported = tmp_path / "checkpoints-export.json"
    restored.export_checkpoints(exported)
    assert json.loads(exported.read_text(encoding="utf-8")) == anchor.list_checkpoints()

    with sqlite3.connect(db_path) as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(entries)")}
        assert {"log_id", "request_id", "jti", "agent_id", "tool", "action",
                "scope_json", "requested_at", "validation_result", "execution_status",
                "deny_reason", "prev_hash", "current_hash"} <= columns


def test_restart_turns_incomplete_execution_into_unknown(tmp_path):
    log, db, anchor = new_log(tmp_path, "incomplete")
    log.append({"request_id": "unfinished", "agent_id": "a", "tool": "x",
                "action": "x", "decision": "allow", "validation_result": "ALLOWED",
                "execution_status": "ALLOWED", "jti": "j"})
    log.append({"request_id": "not-authorized-yet", "agent_id": "a", "tool": "x",
                "action": "x", "decision": "pending", "validation_result": "PENDING",
                "execution_status": "PENDING"})
    log.checkpoint()
    restored = PersistentAuditLog(db, batch=4, anchor_store=anchor)
    assert restored.request_status("unfinished") == "OUTCOME_UNKNOWN"
    assert next(entry["rec"]["decision"] for entry in reversed(restored.entries)
                if entry["rec"].get("request_id") == "unfinished") == "outcome_unknown"
    assert restored.request_status("not-authorized-yet") == "FAILED"


def test_audit_and_checkpoint_write_failures_are_atomic(tmp_path):
    log, db, anchor = new_log(tmp_path, "failures")
    log.store.fail_next_entry = True
    with pytest.raises(OSError, match="audit-entry"):
        log.append({"request_id": "r1", "execution_status": "PENDING"})
    assert log.entries == []
    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0] == 0

    log.batch = 1
    log.store.fail_next_checkpoint = True
    with pytest.raises(OSError, match="checkpoint"):
        log.append({"request_id": "r2", "execution_status": "PENDING"})
    assert log.entries == []
    assert log.checkpoints == []
    assert anchor.list_checkpoints() == []
    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM checkpoints").fetchone()[0] == 0

    anchor.fail_next_write = True
    with pytest.raises(OSError, match="anchor-store"):
        log.append({"request_id": "r3", "execution_status": "PENDING"})
    assert log.entries == []
    assert log.checkpoints == []
    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM checkpoints").fetchone()[0] == 0


def test_checkpoint_repeat_is_idempotent_and_empty_checkpoint_is_noop(tmp_path):
    log, _, anchor = new_log(tmp_path, "duplicate")
    assert log.checkpoint() is None
    log.append({"request_id": "r", "execution_status": "EXECUTED"})
    cp = log.checkpoint()
    anchor.save_checkpoint(cp)
    assert log.checkpoint() is None
    assert len(anchor.list_checkpoints()) == 1


def test_failed_manual_checkpoint_remains_unanchored_until_retry(tmp_path):
    log, db, anchor = new_log(tmp_path, "manual-checkpoint")
    log.append({"request_id": "r", "execution_status": "EXECUTED"})
    assert log.verify()["status"] == "UNANCHORED"
    log.store.fail_next_checkpoint = True
    with pytest.raises(OSError, match="checkpoint"):
        log.checkpoint()
    assert len(log.entries) == 1
    assert log.checkpoints == []
    assert log.verify()["status"] == "UNANCHORED"
    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM checkpoints").fetchone()[0] == 0
    log.checkpoint()
    assert log.verify()["status"] == "VERIFIED"


def test_restart_detects_modified_and_truncated_anchored_log(tmp_path):
    log, db, anchor = new_log(tmp_path, "tamper")
    for i in range(5):
        log.append({"request_id": f"r{i}", "decision": "result",
                    "execution_status": "EXECUTED", "n": i})
    log.checkpoint()
    with sqlite3.connect(db) as conn:
        row = conn.execute("SELECT seq,record_json FROM entries WHERE seq=2").fetchone()
        changed = row[1].replace('"decision":"result"', '"decision":"deny"')
        conn.execute("UPDATE entries SET record_json=? WHERE seq=?", (changed, row[0]))
    reopened = PersistentAuditLog(db, batch=4, anchor_store=anchor)
    assert reopened.verify()["status"] == "TAMPERED"
    with pytest.raises(Exception, match="writes blocked"):
        reopened.append({"request_id": "later"})

    truncated_db = tmp_path / "truncated.sqlite3"
    truncated_anchor = SQLiteAnchorStore(tmp_path / "truncated.anchors.sqlite3")
    truncated = PersistentAuditLog(truncated_db, batch=4, anchor_store=truncated_anchor)
    for i in range(5):
        truncated.append({"request_id": f"t{i}", "n": i})
    truncated.checkpoint()
    with sqlite3.connect(truncated_db) as conn:
        conn.execute("DELETE FROM entries WHERE seq=4")
    recovered = PersistentAuditLog(truncated_db, batch=4, anchor_store=truncated_anchor)
    assert recovered.verify()["status"] == "MISSING"


def test_appended_entries_are_unanchored_until_checkpoint(tmp_path):
    log, _, _ = new_log(tmp_path, "unanchored-tail")
    for i in range(4):
        log.append({"request_id": str(i), "n": i})
    assert log.verify()["status"] == "VERIFIED"
    log.append({"request_id": "tail", "n": 4})
    assert log.verify()["status"] == "UNANCHORED"
    historical = log.anchor_store.list_checkpoints()[0]
    assert log.verify(checkpoint_id=historical["checkpoint_id"])["status"] == "UNANCHORED"
    log.checkpoint()
    assert log.verify()["status"] == "VERIFIED"


def test_gateway_persistent_state_transitions_and_fail_closed(tmp_path):
    from audit import verify_log
    from auth_service import AuthService
    from gateway import Gateway
    from tools import Sandbox

    log, _, _ = new_log(tmp_path, "gateway")
    auth, sandbox = AuthService(), Sandbox(injected=False)
    gateway = Gateway(auth.verifier(), sandbox.registry(), log)
    token = auth.issue("agent-7", ["read_file"],
                       {"read_file": {"path_prefix": "/docs/"}})
    response = gateway.call(token, "agent-7", "read_file", {"path": "/docs/report.txt"})
    assert response["ok"] and response["execution_status"] == "EXECUTED"
    assert log.request_status(response["request_id"]) == "EXECUTED"
    records = [e["rec"] for e in log.entries if e["rec"].get("request_id") == response["request_id"]]
    assert [r["execution_status"] for r in records] == ["PENDING", "ALLOWED", "EXECUTED"]
    assert records[0]["agent_id"] == "agent-7"
    assert records[1]["scope"] == {"path_prefix": "/docs/"}
    log.checkpoint()
    assert verify_log(log.entries, log.checkpoints, log.public_key)["status"] == "VERIFIED"

    denied = gateway.call(token, "agent-7", "delete_file", {"path": "/docs/report.txt"})
    assert not denied["ok"]
    assert log.request_status(denied["request_id"]) == "DENIED"

    log.store.fail_next_entry = True
    blocked = gateway.call(token, "agent-7", "read_file", {"path": "/docs/report.txt"})
    assert not blocked["ok"] and not blocked.get("executed")
    assert sandbox.fs["/docs/report.txt"]


def test_execution_result_write_failure_is_explicitly_unknown(tmp_path):
    from auth_service import AuthService
    from gateway import Gateway

    class FailOnceLog:
        def __init__(self):
            self.log = PersistentAuditLog(tmp_path / "unknown.sqlite3", batch=8)
            self.calls = 0

        @property
        def entries(self):
            return self.log.entries

        def append(self, record):
            self.calls += 1
            if self.calls == 3:  # fail the EXECUTED event after PENDING and ALLOWED
                raise OSError("result write failed")
            self.log.append(record)

    audit = FailOnceLog()
    auth, executions = AuthService(), []
    gateway = Gateway(auth.verifier(), {"tool": lambda: executions.append("ran")}, audit)
    token = auth.issue("a", ["tool"])
    response = gateway.call(token, "a", "tool", {})
    assert response["executed"] is True
    assert response["execution_status"] == "OUTCOME_UNKNOWN"
    assert executions == ["ran"]
    assert audit.log.request_status(response["request_id"]) == "OUTCOME_UNKNOWN"


def test_gateway_replay_counter_restored_from_persistent_log(tmp_path):
    from auth_service import AuthService
    from gateway import Gateway

    log, _, _ = new_log(tmp_path, "replay")
    auth, calls = AuthService(), []
    token = auth.issue("a", ["tool"], max_uses={"tool": 1})
    first = Gateway(auth.verifier(), {"tool": lambda: calls.append("ran")}, log)
    assert first.call(token, "a", "tool", {})["ok"]

    # Simulate a new Gateway after restart: its usage count is recovered from the log.
    restarted = Gateway(auth.verifier(), {"tool": lambda: calls.append("ran")}, log)
    replay = restarted.call(token, "a", "tool", {})
    assert not replay["ok"]
    assert "replay" in replay["error"]
    assert len(calls) == 1
    assert log.request_status(replay["request_id"]) == "DENIED"


def test_tool_exception_is_persisted_as_failed(tmp_path):
    from auth_service import AuthService
    from gateway import Gateway

    log, _, _ = new_log(tmp_path, "tool-failure")
    auth = AuthService()

    def fail():
        raise RuntimeError("sandbox tool failed")

    gateway = Gateway(auth.verifier(), {"tool": fail}, log)
    token = auth.issue("a", ["tool"])
    response = gateway.call(token, "a", "tool", {})
    assert not response["ok"] and response["execution_status"] == "FAILED"
    assert log.request_status(response["request_id"]) == "FAILED"


def test_subprocess_restart_loads_history_and_verifies(tmp_path):
    db = tmp_path / "subprocess.sqlite3"
    anchor_path = tmp_path / "subprocess.anchors.sqlite3"
    key = tmp_path / "subprocess.pem"
    code_write = '''from audit_store import PersistentAuditLog,SQLiteAnchorStore
import sys
a=SQLiteAnchorStore(sys.argv[2]);l=PersistentAuditLog(sys.argv[1],batch=2,anchor_store=a,signing_key_path=sys.argv[3])
l.append({"request_id":"unfinished","decision":"allow","execution_status":"ALLOWED"});l.append({"request_id":"not-started","decision":"pending","execution_status":"PENDING"});l.append({"request_id":"completed","execution_status":"EXECUTED"});print(l.log_id,l.verify()["status"])
'''
    code_read = '''from audit_store import PersistentAuditLog,SQLiteAnchorStore
import sys
a=SQLiteAnchorStore(sys.argv[2]);l=PersistentAuditLog(sys.argv[1],batch=2,anchor_store=a,signing_key_path=sys.argv[3]);l.checkpoint();print(l.log_id,l.verify()["status"],len(l.entries),l.request_status("unfinished"),l.request_status("not-started"))
'''
    env = os.environ.copy()
    env["PYTHONPATH"] = str(Path(__file__).resolve().parents[1])
    for code in (code_write, code_read):
        p = subprocess.run([sys.executable, "-c", code, str(db), str(anchor_path), str(key)],
                           capture_output=True, text=True, env=env, timeout=20)
        assert p.returncode == 0, p.stderr
    assert p.stdout.split()[1:] == ["VERIFIED", "5", "OUTCOME_UNKNOWN", "FAILED"]


def test_process_exit_inside_sqlite_write_rolls_back_partial_batch(tmp_path):
    db = tmp_path / "crash.sqlite3"
    anchor = tmp_path / "crash.anchors.sqlite3"
    key = tmp_path / "crash.pem"
    code = '''from audit_store import PersistentAuditLog,SQLiteAnchorStore
import os,sys
a=SQLiteAnchorStore(sys.argv[1]+".anchors.sqlite3")
a.save_checkpoint=lambda cp: os._exit(73)
l=PersistentAuditLog(sys.argv[1],batch=1,anchor_store=a,signing_key_path=sys.argv[2])
l.append({"request_id":"crash","execution_status":"PENDING"})
'''
    env = os.environ.copy()
    env["PYTHONPATH"] = str(Path(__file__).resolve().parents[1])
    process = subprocess.run([sys.executable, "-c", code, str(db), str(key)],
                             env=env, timeout=20)
    assert process.returncode == 73
    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM checkpoints").fetchone()[0] == 0
    recovered = PersistentAuditLog(db, batch=1,
                                   anchor_store=SQLiteAnchorStore(anchor),
                                   signing_key_path=key)
    assert recovered.verify()["status"] == "VERIFIED"
    assert recovered.entries == []
