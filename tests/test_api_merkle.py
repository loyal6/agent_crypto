"""Tests for the read-only Merkle checkpoint endpoint."""
import pytest

from audit import verify_proof


def _seal(client):
    body = client.post("/api/audit/checkpoint", json={}).json()
    return body["data"]["checkpoint"]


def _invoke(client, token, path="/docs/report.txt", action="read"):
    return client.post("/api/gateway/invoke", json={
        "token": token, "session": "s", "tool": "read_file",
        "args": {"path": path}, "action": action}).json()


def _token(client):
    return client.post("/api/auth/token/issue", json={
        "agent_id": "merkle-agent", "tools": ["read_file"],
        "constraints": {"read_file": {"path_prefix": "/docs/",
                                      "actions_allow": ["read"]}},
        "ttl_seconds": 300, "max_uses": {"read_file": 5}}).json()["data"]["token"]


def test_tree_and_proof_for_real_entries(client, app):
    token = _token(client)
    for _ in range(2):
        _invoke(client, token)
    expected_entries = len(app.state.audit_service.audit.entries)
    checkpoint = _seal(client)
    body = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle",
                      params={"leaf_index": 0}).json()
    assert body["ok"] is True
    data = body["data"]
    assert data["algorithm"] == "RFC6962-SHA256"
    assert data["root"] == checkpoint["root"]
    assert data["leaf_count"] == checkpoint["count"] == expected_entries
    assert data["tree"]["hash"] == checkpoint["root"]
    assert data["proof_verified"] is True
    assert data["signature_status"] == "VERIFIED"
    assert data["leaf_index"] == 0
    assert data["entry_seq"] == 0
    assert len(data["siblings"]) >= 1
    assert {item["position"] for item in data["siblings"]} <= {"L", "R"}


def test_single_leaf_tree(client, app):
    audit = app.state.audit_service.audit
    audit.append({"request_id": "solo", "tool": "t"})
    checkpoint = audit.checkpoint()
    body = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle").json()
    data = body["data"]
    assert data["leaf_count"] == 1
    assert data["siblings"] == []
    assert data["tree"] == {"hash": checkpoint["root"], "leaf": True}


@pytest.mark.parametrize("leaf_index", [0, 1, 2, 3, 4])
def test_non_power_of_two_proofs_verify(client, app, leaf_index):
    audit = app.state.audit_service.audit
    for i in range(5):
        audit.append({"request_id": f"r{i}", "tool": "t"})
    checkpoint = audit.checkpoint()
    body = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle",
                      params={"leaf_index": leaf_index}).json()
    data = body["data"]
    assert data["leaf_count"] == 5
    assert data["proof_verified"] is True
    proof = {
        "entry_hash": data["entry_hash"],
        "proof": [(item["position"], item["hash"]) for item in data["siblings"]],
        "checkpoint": checkpoint,
    }
    assert verify_proof(audit.public_key, proof) is True


def test_leaf_index_is_relative_to_checkpoint_start(client, app):
    audit = app.state.audit_service.audit
    for i in range(9):
        audit.append({"request_id": f"r{i}", "tool": "t"})
    checkpoint = audit.checkpoint()
    assert checkpoint["start"] == 8
    body = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle",
                      params={"leaf_index": 0}).json()
    assert body["ok"] is True
    assert body["data"]["entry_seq"] == 8
    assert body["data"]["leaf_index"] == 0


def test_leaf_index_out_of_range_is_422(client, app):
    audit = app.state.audit_service.audit
    audit.append({"request_id": "r", "tool": "t"})
    checkpoint = audit.checkpoint()
    body = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle",
                      params={"leaf_index": 9}).json()
    assert body["error"]["code"] == "BAD_REQUEST"


def test_tampered_sibling_hash_breaks_proof(client, app):
    audit = app.state.audit_service.audit
    for i in range(3):
        audit.append({"request_id": f"r{i}", "tool": "t"})
    checkpoint = audit.checkpoint()
    data = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle",
                      params={"leaf_index": 0}).json()["data"]
    bad = [(item["position"], "00" * 32) for item in data["siblings"]]
    proof = {"entry_hash": data["entry_hash"], "proof": bad, "checkpoint": checkpoint}
    assert verify_proof(audit.public_key, proof) is False


def test_tampered_entry_causes_root_mismatch(client, app):
    audit = app.state.audit_service.audit
    for i in range(3):
        audit.append({"request_id": f"r{i}", "tool": "t"})
    checkpoint = audit.checkpoint()
    audit.entries[0]["hash"] = "11" * 32
    body = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle").json()
    assert body["ok"] is False
    assert body["error"]["code"] == "AUDIT_STORAGE_ERROR"
    assert "root" in body["error"]["message"]


def test_bad_checkpoint_signature_is_rejected(client, app):
    audit = app.state.audit_service.audit
    for i in range(3):
        audit.append({"request_id": f"r{i}", "tool": "t"})
    checkpoint = audit.checkpoint()
    checkpoint["sig"] = "00" * 64
    body = client.get(f"/api/audit/checkpoints/{checkpoint['checkpoint_id']}/merkle").json()
    assert body["ok"] is False
    assert body["error"]["code"] == "AUDIT_STORAGE_ERROR"
    assert "signature" in body["error"]["message"]


def test_unknown_checkpoint_is_404(client):
    body = client.get("/api/audit/checkpoints/does-not-exist/merkle").json()
    assert body["error"]["code"] == "NOT_FOUND"


def test_requires_auth(anon_client):
    body = anon_client.get("/api/audit/checkpoints/x/merkle").json()
    assert body["error"]["code"] == "LOCAL_AUTH_REQUIRED"
