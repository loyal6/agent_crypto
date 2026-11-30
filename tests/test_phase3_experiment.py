"""Local security-boundary tests for the Phase 3 experiment harness."""
from pathlib import Path

from audit import AuditLog
from auth_service import AuthService
from experiments.deepseek_phase3 import SYNTHETIC_SECRET, VirtualSandbox
from gateway import Gateway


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
