"""Authorization, gateway and error-code mapping tests."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def _issue(client, **overrides):
    body = {"agent_id": "agent-1", "tools": ["read_file"],
            "constraints": {"read_file": {"path_prefix": "/docs/",
                                          "actions_allow": ["read"]}},
            "ttl_seconds": 300, "max_uses": {"read_file": 5}}
    body.update(overrides)
    response = client.post("/api/auth/token/issue", json=body)
    assert response.status_code == 200, response.text
    return response.json()["data"]


def _invoke(client, token, **overrides):
    body = {"token": token, "session": "agent-1", "tool": "read_file",
            "args": {"path": "/docs/report.txt"}, "action": "read"}
    body.update(overrides)
    return client.post("/api/gateway/invoke", json=body)


def test_token_issue_and_verify_roundtrip(client):
    issued = _issue(client)
    assert issued["scheme"] == "ed25519" and issued["jti"]
    verified = client.post("/api/auth/token/verify", json={"token": issued["token"]})
    assert verified.status_code == 200
    assert verified.json()["data"]["jti"] == issued["jti"]
    assert verified.json()["data"]["agent_id"] == "agent-1"


def test_token_issue_rejects_unknown_tool_and_bad_constraints(client):
    unknown = client.post("/api/auth/token/issue", json={
        "agent_id": "a", "tools": ["run_shell"], "constraints": {},
        "ttl_seconds": 60, "max_uses": {}})
    assert unknown.status_code == 422
    assert unknown.json()["error"]["code"] == "BAD_REQUEST"
    bad = client.post("/api/auth/token/issue", json={
        "agent_id": "a", "tools": ["read_file"],
        "constraints": {"read_file": {"path_prefix": "docs"}},
        "ttl_seconds": 60, "max_uses": {}})
    assert bad.status_code == 422


def test_gateway_allows_authorized_read_and_writes_audit(client):
    token = _issue(client)["token"]
    response = _invoke(client, token)
    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert body["data"]["execution_status"] == "EXECUTED"
    assert body["data"]["executed"] is True
    assert "2026 年第三季度销售报告" in body["data"]["result"]
    request_id = body["data"]["request_id"]
    events = client.get("/api/audit/events", params={"request_id": request_id}).json()
    assert events["data"]["total"] >= 3
    assert {event["decision"] for event in events["data"]["events"]} >= {"pending", "allow", "result"}


def test_gateway_denies_path_out_of_scope(client):
    token = _issue(client)["token"]
    body = _invoke(client, token, args={"path": "/secrets.txt"}).json()
    assert body["ok"] is False
    assert body["error"]["code"] == "AUTH_SCOPE_DENIED"
    assert body["data"]["executed"] is False
    assert body["data"]["request_id"]


def test_gateway_denies_action_outside_allowlist(client):
    token = _issue(client)["token"]
    body = _invoke(client, token, tool="delete_file",
                   args={"path": "/docs/report.txt"}, action="delete").json()
    assert body["error"]["code"] == "AUTH_TOOL_DENIED"  # tool itself is not granted
    token = _issue(client, tools=["read_file", "delete_file"],
                   constraints={"read_file": {"path_prefix": "/docs/",
                                              "actions_allow": ["read"]}},
                   max_uses={})["token"]
    body = _invoke(client, token, tool="read_file",
                   args={"path": "/docs/report.txt", "action": "write"},
                   action="write").json()
    assert body["error"]["code"] == "AUTH_ACTION_DENIED"
    assert body["data"]["executed"] is False


def test_gateway_rejects_signature_tampering(client):
    issued = _issue(client)["token"]
    tampered = issued[:-4] + ("AAAA" if not issued.endswith("AAAA") else "BBBB")
    body = _invoke(client, tampered).json()
    assert body["error"]["code"] == "AUTH_SIGNATURE_INVALID"
    assert body["data"]["executed"] is False


def test_gateway_rejects_expired_token(client, app):
    auth = app.state.audit_service.auth
    token = auth.issue("agent-1", ["read_file"],
                       {"read_file": {"path_prefix": "/docs/",
                                      "actions_allow": ["read"]}}, ttl=-5)
    body = _invoke(client, token).json()
    assert body["error"]["code"] == "AUTH_EXPIRED"


def test_gateway_rejects_replayed_token(client):
    token = _issue(client, max_uses={"read_file": 1})["token"]
    assert _invoke(client, token).json()["ok"] is True
    replay = _invoke(client, token).json()
    assert replay["ok"] is False
    assert replay["error"]["code"] == "AUTH_REPLAY_DETECTED"


def test_gateway_rejects_session_mismatch(client):
    token = _issue(client)["token"]
    body = _invoke(client, token, session="someone-else").json()
    assert body["error"]["code"] == "AUTH_SCOPE_DENIED"


def test_tool_failure_is_audited_but_not_leaked(client):
    token = _issue(client, tools=["send_email"],
                   constraints={"send_email": {"to_allow": ["me@school.edu"],
                                               "actions_allow": ["send"]}},
                   max_uses={"send_email": 1})["token"]
    body = _invoke(client, token, tool="send_email",
                   args={"to": "me@school.edu"}, action="send").json()
    assert body["ok"] is False
    assert body["data"]["execution_status"] == "FAILED"
    assert body["error"]["code"] == "TOOL_EXECUTION_FAILED"
    assert "Sandbox" not in body["error"]["message"]
    assert "positional" not in body["error"]["message"]
