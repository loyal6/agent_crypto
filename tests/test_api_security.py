"""Local security posture: no generic execution, no secret leakage."""
import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api import create_app  # noqa: E402


def test_no_generic_tool_or_command_routes(client):
    for path in ("/api/tools/read_file", "/api/execute", "/api/run",
                 "/api/tools", "/api/experiments/e5/run_python"):
        assert client.post(path, json={"path": "/etc/passwd"}).status_code == 404


def test_error_messages_do_not_echo_tokens_or_tracebacks(client):
    token = "sk-should-never-appear-0123456789"
    response = client.post("/api/auth/token/verify", json={"token": token})
    assert response.status_code == 400
    text = response.text
    assert "sk-should-never-appear" not in text
    assert "Traceback" not in text
    assert response.json()["error"]["code"] == "AUTH_SIGNATURE_INVALID"


def test_state_changing_endpoints_require_token(anon_client):
    calls = [
        ("post", "/api/auth/token/issue", {"agent_id": "a", "tools": ["read_file"]}),
        ("post", "/api/gateway/invoke", {"token": "x", "session": "s",
                                         "tool": "read_file", "args": {}}),
        ("post", "/api/audit/checkpoint", None),
        ("post", "/api/audit/verify", {}),
        ("post", "/api/experiments/e5/run", {"scenario_id": "N0", "group": "A",
                                             "trial_count": 1,
                                             "experiment_config_id":
                                             "e5_compromised_agent_v1"}),
        ("post", "/api/deepseek/runs", {"variant_id": "direct_instruction",
                                        "group": "A", "confirm_live_call": True}),
    ]
    for method, path, body in calls:
        response = getattr(anon_client, method)(path, json=body) if body is not None \
            else getattr(anon_client, method)(path)
        assert response.status_code == 401, (path, response.text)
        assert response.json()["error"]["code"] == "LOCAL_AUTH_REQUIRED"


def test_generated_local_token_file_is_used(tmp_path, monkeypatch):
    monkeypatch.delenv("ASL_API_TOKEN", raising=False)
    app = create_app(tmp_path / "e5", data_dir=tmp_path / "data",
                     results_dir=tmp_path / "results")
    token_file = tmp_path / "data" / "local_api_token"
    assert token_file.exists()
    token = token_file.read_text(encoding="utf-8").strip()
    assert len(token) > 20
    client = TestClient(app, headers={"Authorization": f"Bearer {token}"})
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/audit/events").status_code == 200


def test_explicit_env_token_takes_precedence(tmp_path, monkeypatch):
    monkeypatch.setenv("ASL_API_TOKEN", "env-token-value")
    app = create_app(tmp_path / "e5", data_dir=tmp_path / "data2",
                     results_dir=tmp_path / "results")
    client = TestClient(app, headers={"Authorization": "Bearer env-token-value"})
    assert client.get("/api/system/info").status_code == 200
    assert not (tmp_path / "data2" / "local_api_token").exists()


def test_exports_never_include_runtime_secrets(client, tmp_path):
    response = client.get("/api/results/e5_compromised_agent/export")
    assert response.status_code == 200
    assert b"PRIVATE KEY" not in response.content
    assert b"sqlite-bytes" not in response.content


def test_openapi_schema_is_served(anon_client):
    schema = anon_client.get("/openapi.json").json()
    paths = schema["paths"]
    for path in ("/api/health", "/api/system/info", "/api/auth/token/issue",
                 "/api/auth/token/verify", "/api/gateway/invoke",
                 "/api/audit/events", "/api/audit/verify",
                 "/api/audit/checkpoints", "/api/experiments",
                 "/api/experiments/{experiment_id}", "/api/results",
                 "/api/results/{result_id}/export", "/api/deepseek/runs"):
        assert path in paths, path
    assert schema["info"]["version"]
