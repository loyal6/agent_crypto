"""System endpoints, local access control and response envelope tests."""
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from conftest import LOCAL_TOKEN  # noqa: E402


def test_health_is_public_and_uses_the_envelope(anon_client):
    response = anon_client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True and body["error"] is None
    assert body["data"]["status"] == "ok"
    assert body["request_id"] and response.headers["X-Request-ID"] == body["request_id"]


def test_system_info_requires_the_local_token(anon_client):
    response = anon_client.get("/api/system/info")
    assert response.status_code == 401
    body = response.json()
    assert body["ok"] is False
    assert body["error"]["code"] == "LOCAL_AUTH_REQUIRED"
    assert body["request_id"]
    # Authentication failures must be traceable with the same id in body and header.
    assert response.headers["X-Request-ID"] == body["request_id"]
    assert body["error"]["request_id"] == body["request_id"]


def test_invalid_local_token_is_rejected(app):
    client = TestClient(app, headers={"Authorization": "Bearer wrong-token"})
    response = client.get("/api/system/info")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "LOCAL_AUTH_INVALID"
    assert response.headers["X-Request-ID"] == response.json()["request_id"]


def test_system_info_reports_runtime_without_secrets(client):
    response = client.get("/api/system/info")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["profile"] == "local-single-process"
    assert "127.0.0.1" in data["bind"]
    assert data["audit"]["status"] in {"VERIFIED", "UNANCHORED"}
    assert "api_key" not in str(data).lower()
    assert data["deepseek"]["configured"] in {True, False}
    assert data["deepseek"]["config_sha256"]


def test_untrusted_host_header_is_rejected(app):
    client = TestClient(app, base_url="http://evil.example",
                        headers={"Authorization": f"Bearer {LOCAL_TOKEN}"})
    response = client.get("/api/health")
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "HOST_REJECTED"
    assert response.headers["X-Request-ID"] == response.json()["request_id"]


def test_untrusted_origin_is_rejected(app):
    client = TestClient(app, headers={"Authorization": f"Bearer {LOCAL_TOKEN}",
                                      "Origin": "https://evil.example"})
    response = client.get("/api/audit/events")
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "ORIGIN_REJECTED"
    assert response.headers["X-Request-ID"] == response.json()["request_id"]


def test_cors_preflight_is_allowed_without_token(anon_client):
    response = anon_client.options("/api/audit/events", headers={
        "Origin": "http://localhost:5173",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization"})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_request_id_is_echoed_for_traceability(client):
    response = client.get("/api/audit/events", headers={"X-Request-ID": "abc123"})
    assert response.status_code == 200
    assert response.json()["request_id"] == "abc123"
    assert response.headers["X-Request-ID"] == "abc123"
    assert response.headers["Cache-Control"] == "no-store"
