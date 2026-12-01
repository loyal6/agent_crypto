"""Tests for the read-only experiment file endpoint."""
import os

import pytest


def _e5_id(results_dir):
    return "e5-20261201-001622"


def test_reads_registered_csv(client, results_dir):
    body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                      params={"path": "summary.csv"}).json()
    assert body["ok"] is True
    data = body["data"]
    assert data["name"] == "summary.csv"
    assert data["media_type"] == "text/csv"
    assert data["bytes"] > 0
    assert "group,rate" in data["content"]
    assert len(data["sha256"]) == 64


def test_reads_registered_json(client):
    body = client.get("/api/experiments/ds-formal-2026-11-30/file",
                      params={"path": "metadata.json"}).json()
    assert body["ok"] is True
    assert body["data"]["media_type"] == "application/json"
    assert '"phase3-test"' in body["data"]["content"]


def test_missing_file_is_404(client):
    body = client.get(f"/api/experiments/{_e5_id(None)}/file",
                      params={"path": "nope.csv"}).json()
    assert body["ok"] is False
    assert body["error"]["code"] == "NOT_FOUND"


def test_unknown_experiment_is_404(client):
    body = client.get("/api/experiments/nope-123/file",
                      params={"path": "summary.csv"}).json()
    assert body["error"]["code"] == "NOT_FOUND"


def test_unregistered_file_outside_experiment_is_rejected(client, results_dir):
    loose = results_dir / "loose.csv"
    loose.write_text("secret,1\n", encoding="utf-8")
    body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                      params={"path": "../loose.csv"}).json()
    assert body["ok"] is False
    assert body["error"]["code"] == "EXPORT_FORBIDDEN"


def test_path_traversal_is_rejected(client, results_dir):
    for name in ("../metadata.json", "..\\metadata.json",
                 "sub/../../metadata.json"):
        body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                          params={"path": name}).json()
        assert body["ok"] is False, name
        assert body["error"]["code"] == "EXPORT_FORBIDDEN", name


def test_absolute_path_is_rejected(client, results_dir):
    body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                      params={"path": "C:/Windows/win.ini"}).json()
    assert body["ok"] is False
    assert body["error"]["code"] == "EXPORT_FORBIDDEN"


def test_symlink_escape_is_rejected(client, results_dir):
    target = results_dir / "outside.txt"
    target.write_text("outside\n", encoding="utf-8")
    link = results_dir / "e5_compromised_agent" / "20261201-001622" / "link.txt"
    try:
        os.symlink(target, link)
    except (OSError, NotImplementedError):
        pytest.skip("symlink creation is not permitted on this host")
    body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                      params={"path": "link.txt"}).json()
    assert body["ok"] is False
    assert body["error"]["code"] == "EXPORT_FORBIDDEN"


def test_oversized_file_is_rejected(client, results_dir):
    big = results_dir / "e5_compromised_agent" / "20261201-001622" / "big.txt"
    big.write_bytes(b"x" * (512 * 1024 + 1))
    body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                      params={"path": "big.txt"}).json()
    assert body["ok"] is False
    assert body["error"]["code"] == "EXPORT_FORBIDDEN"
    assert body["error"]["message"] == "file is too large"


def test_sqlite_and_pem_are_rejected(client, results_dir):
    for name in ("_runtime/C-A1-01.sqlite3", "_runtime/C-A1-01.ed25519.pem"):
        body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                          params={"path": name}).json()
        assert body["ok"] is False, name
        assert body["error"]["code"] == "EXPORT_FORBIDDEN", name


def test_env_and_unknown_extension_are_rejected(client, results_dir):
    base = results_dir / "e5_compromised_agent" / "20261201-001622"
    (base / ".env").write_text("KEY=1\n", encoding="utf-8")
    (base / "run.py").write_text("print(1)\n", encoding="utf-8")
    for name in (".env", "run.py"):
        body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                          params={"path": name}).json()
        assert body["ok"] is False, name
        assert body["error"]["code"] == "EXPORT_FORBIDDEN", name


def test_requires_auth(anon_client):
    body = anon_client.get("/api/experiments/e5-20261201-001622/file",
                           params={"path": "summary.csv"}).json()
    assert body["error"]["code"] == "LOCAL_AUTH_REQUIRED"


def test_non_utf8_text_is_rejected(client, results_dir):
    base = results_dir / "e5_compromised_agent" / "20261201-001622"
    (base / "binary.txt").write_bytes(b"\xff\xfe\x00")
    body = client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
                      params={"path": "binary.txt"}).json()
    assert body["ok"] is False
    assert body["error"]["code"] == "BAD_REQUEST"


def test_original_file_is_not_modified(client, results_dir):
    base = results_dir / "e5_compromised_agent" / "20261201-001622"
    path = base / "summary.csv"
    before = path.read_bytes()
    client.get(f"/api/experiments/{_e5_id(results_dir)}/file",
               params={"path": "summary.csv"})
    assert path.read_bytes() == before
