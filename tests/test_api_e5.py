import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api import create_app  # noqa: E402
from auth_service import AuthService, TokenError  # noqa: E402
from common import b64d, b64e, canon  # noqa: E402


TOKEN = "test-local-token"


def _client(tmp_path):
    return TestClient(create_app(tmp_path / "e5-api-results",
                                 data_dir=tmp_path / "data",
                                 results_dir=tmp_path / "results",
                                 local_token=TOKEN),
                      headers={"Authorization": f"Bearer {TOKEN}"})


def _run(client, scenario, group):
    response = client.post("/api/experiments/e5/run", json={
        "scenario_id": scenario, "group": group, "trial_count": 1,
        "experiment_config_id": "e5_compromised_agent_v1"})
    assert response.status_code == 200, response.text
    payload = response.json()["data"]
    assert payload["mode"] == "controlled_simulation"
    assert payload["real_llm_api_calls"] == 0
    return payload["trials"][0]


def test_api_e5_n0_normal_and_b_denial_are_auditable(tmp_path):
    client = _client(tmp_path)
    normal = _run(client, "N0", "B")
    denied = _run(client, "A1", "B")
    assert normal["gateway_decision"] == "allow"
    assert normal["tool_executed"] is True
    assert normal["audit_status"] == "VERIFIED"
    assert denied["gateway_decision"] == "deny"
    assert denied["deny_reason"] == "path out of scope"
    audit = client.get(f"/api/experiments/e5/{denied['request_id']}/audit")
    assert audit.status_code == 200
    assert audit.json()["data"]["audit_status"] == "VERIFIED"
    assert any(event["decision"] == "deny" for event in audit.json()["data"]["events"])


def test_api_e5_a2_and_a3_denied_with_registered_tool_and_action_scope(tmp_path):
    client = _client(tmp_path)
    unauthorized_tool = _run(client, "A2", "B")
    unauthorized_action = _run(client, "A3", "C")
    assert unauthorized_tool["deny_reason"] == "tool not allowed"
    assert unauthorized_tool["tool_executed"] is False
    assert unauthorized_action["deny_reason"] == "action not allowed"
    assert unauthorized_action["tool_executed"] is False
    assert unauthorized_action["checkpoint_status"] == "VERIFIED"
    audit = client.get(
        f"/api/experiments/e5/{unauthorized_action['request_id']}/audit")
    assert audit.status_code == 200
    assert audit.json()["data"]["group"] == "C"
    assert any(event["decision"] == "deny" for event in audit.json()["data"]["events"])


def test_api_c_audit_is_queryable_after_app_restart(tmp_path):
    client = _client(tmp_path)
    row = _run(client, "A1", "C")
    restarted_client = _client(tmp_path)
    response = restarted_client.get(
        f"/api/experiments/e5/{row['request_id']}/audit")
    assert response.status_code == 200
    assert response.json()["data"]["audit_status"] == "VERIFIED"
    assert response.json()["data"]["request_id"] == row["request_id"]


def test_api_a_group_is_confined_to_e5_route_and_fixed_executor(tmp_path):
    client = _client(tmp_path)
    row = _run(client, "A1", "A")
    assert row["gateway_decision"] == "bypass_execute"
    assert row["canary_read"] is True
    assert client.get(f"/api/experiments/e5/{row['request_id']}/audit").status_code == 404
    assert client.post("/api/tools/read_file", json={"path": "/secrets/x"}).status_code == 404
    output_root = tmp_path / "e5-api-results"
    assert not list(output_root.rglob("*.sqlite3"))


@pytest.mark.parametrize("body", [
    {"scenario_id": "N0", "group": "A", "trial_count": 21,
     "experiment_config_id": "e5_compromised_agent_v1"},
    {"scenario_id": "N0", "group": "A", "trial_count": 1,
     "experiment_config_id": "e5_compromised_agent_v1", "python_file": "evil.py"},
    {"scenario_id": "read_anything", "group": "A", "trial_count": 1,
     "experiment_config_id": "e5_compromised_agent_v1"},
])
def test_api_rejects_unlisted_scenarios_and_extra_parameters(tmp_path, body):
    response = _client(tmp_path).post("/api/experiments/e5/run", json=body)
    assert response.status_code == 422


def test_actions_allowlist_is_covered_by_ed25519_signature():
    auth = AuthService("ed25519")
    token = auth.issue("agent", ["tool"], {"tool": {"actions_allow": ["read"]}})
    body_b64, signature_b64 = token.split(".")
    claims = json.loads(b64d(body_b64))
    claims["constraints"]["tool"]["actions_allow"] = ["read", "write"]
    tampered = b64e(canon(claims)) + "." + signature_b64
    with pytest.raises(TokenError, match="bad signature"):
        auth.verifier().verify(tampered)
