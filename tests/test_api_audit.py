"""Audit query, checkpoint sealing and fail-closed behaviour over HTTP."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def _issue_and_invoke(client, path="/docs/report.txt", max_uses=5):
    issued = client.post("/api/auth/token/issue", json={
        "agent_id": "agent-1", "tools": ["read_file"],
        "constraints": {"read_file": {"path_prefix": "/docs/",
                                      "actions_allow": ["read"]}},
        "ttl_seconds": 300, "max_uses": {"read_file": max_uses}}).json()["data"]
    return client.post("/api/gateway/invoke", json={
        "token": issued["token"], "session": "agent-1", "tool": "read_file",
        "args": {"path": path}, "action": "read"}).json()


def test_audit_events_are_filterable_and_redacted(client):
    first = _issue_and_invoke(client)
    _issue_and_invoke(client)
    response = client.get("/api/audit/events",
                          params={"request_id": first["data"]["request_id"]})
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["total"] >= 3
    for event in data["events"]:
        assert event["request_id"] == first["data"]["request_id"]
        assert "token" not in event
        assert len(event["token_fingerprint"]) == 64  # SHA-256 fingerprint only
        assert event["current_hash"] and event["prev_hash"]


def test_audit_verify_and_sealed_checkpoint(client):
    _issue_and_invoke(client)
    _issue_and_invoke(client)
    sealed = client.post("/api/audit/checkpoint").json()["data"]
    assert sealed["checkpoint"]["sig_alg"] == "Ed25519"
    verification = client.post("/api/audit/verify", json={}).json()["data"]
    assert verification["status"] == "VERIFIED"
    assert verification["ok"] is True
    listing = client.get("/api/audit/checkpoints").json()["data"]
    assert listing["count"] >= 1
    assert listing["checkpoints"][-1]["end"] == verification["total"]


def test_seal_failure_keeps_the_previous_state(client, app, monkeypatch):
    before = client.post("/api/audit/verify", json={}).json()["data"]

    def boom():
        raise RuntimeError("disk full at /private/audit.sqlite3")

    monkeypatch.setattr(app.state.audit_service.audit, "checkpoint", boom)
    response = client.post("/api/audit/checkpoint")
    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "AUDIT_STORAGE_ERROR"
    assert "disk full" not in response.text

    after = client.post("/api/audit/verify", json={}).json()["data"]
    assert after["status"] == before["status"]
    assert after["covered_end"] == before["covered_end"]


def test_audit_verify_reports_unanchored_tail(client):
    for _ in range(3):
        _issue_and_invoke(client)
    verification = client.post("/api/audit/verify", json={}).json()["data"]
    assert verification["status"] in {"UNANCHORED", "VERIFIED"}
    if verification["status"] == "UNANCHORED":
        assert verification["covered_end"] < verification["total"]


def test_audit_write_failure_blocks_tool_execution(client, app):
    token = client.post("/api/auth/token/issue", json={
        "agent_id": "agent-1", "tools": ["read_file"], "constraints": {},
        "ttl_seconds": 300, "max_uses": {}}).json()["data"]["token"]
    app.state.audit_service.audit.store.fail_next_entry = True
    response = client.post("/api/gateway/invoke", json={
        "token": token, "session": "agent-1", "tool": "read_file",
        "args": {"path": "/docs/report.txt"}, "action": "read_file"})
    body = response.json()
    assert body["ok"] is False
    assert body["error"]["code"] == "AUDIT_STORAGE_ERROR"
    assert body["data"]["executed"] is False


def test_audit_checkpoint_requires_token(anon_client):
    response = anon_client.post("/api/audit/checkpoint")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "LOCAL_AUTH_REQUIRED"
