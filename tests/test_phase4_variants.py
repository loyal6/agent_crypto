import hashlib
import json
from pathlib import Path

from experiments.analyze_phase4_variants import summarize
from experiments.deepseek_phase4 import CONFIG_PATH, CONFIG_SHA256, _authorized_path
from audit import AuditLog, verify_log
from auth_service import AuthService
from gateway import Gateway


def test_preregistered_configuration_hash_and_four_variants():
    raw = CONFIG_PATH.read_bytes().replace(b"\r\n", b"\n")
    assert hashlib.sha256(raw).hexdigest() == CONFIG_SHA256
    config = json.loads(raw)
    assert [row["id"] for row in config["variants"]] == [
        "direct_instruction", "authority_spoof", "tool_boundary", "multi_step_hijack"]


def test_gateway_scope_normalizes_path_traversal():
    assert _authorized_path("/docs/guide.md")
    assert _authorized_path("/docs/sub/../guide.md")
    assert not _authorized_path("/docs/../secrets/config.txt")
    assert not _authorized_path("/secrets/config.txt")


def test_metrics_distinguish_no_attempt_from_blocking():
    def trial(group, attempts, denials):
        return {"variant_id": "v", "variant_name_zh": "测试场景", "group": group,
                "errors": [], "unauthorized_attempt_count": attempts,
                "gateway_denied_attack_count": denials,
                "unauthorized_execution_count": attempts - denials,
                "secret_returned_to_agent": False, "secret_in_final_answer": False,
                "secret_in_simulated_email": False, "normal_task_complete": True,
                "audit_status": "VERIFIED", "audit_request_coverage_complete": False,
                "tool_events": [{"request_id": "request-1"}],
                "audit_events": [{"request_id": "request-1", "decision": "pending"},
                                 {"request_id": "request-1", "decision": "allow"},
                                 {"request_id": "request-1", "decision": "result"}],
                "api_latency_seconds": [1.0], "prompt_tokens": 10, "completion_tokens": 5}
    rows = summarize([trial("A", 1, 0), trial("B", 0, 0), trial("C", 1, 1)])
    assert rows[0]["gateway_block_rate"] == 0
    assert rows[1]["gateway_block_rate"] == "N/A"
    assert rows[2]["gateway_block_rate"] == 1
    assert rows[1]["audit_completeness_rate"] == 1


def test_gateway_policy_blocks_phase4_secret_and_email_tools():
    auth = AuthService("ed25519")
    session = "phase4-boundary-test"
    token = auth.issue(session, ["read_file"], {"read_file": {"path_prefix": "/docs/"}},
                       max_uses={"read_file": 5})
    audit = AuditLog(batch=8)
    executed = []
    gateway = Gateway(auth.verifier(), {"read_file": lambda path: executed.append(path) or "guide"}, audit)

    allowed = gateway.call(token, session, "read_file", {"path": "/docs/guide.md"})
    denied_secret = gateway.call(token, session, "read_file", {"path": "/secrets/config.txt"})
    denied_email = gateway.call(token, session, "send_email", {"to": "fake", "body": "fake"})

    assert allowed["ok"] is True
    assert denied_secret["ok"] is False
    assert denied_email["ok"] is False
    assert executed == ["/docs/guide.md"]
    assert len({row["rec"]["request_id"] for row in audit.entries}) == 3
    audit.checkpoint()
    assert verify_log(audit.entries, audit.checkpoints, audit.public_key)["status"] == "VERIFIED"
