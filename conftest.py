"""Shared pytest fixtures for the local API tests."""
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api import create_app  # noqa: E402

LOCAL_TOKEN = "test-local-token"


def _seed_results(results_dir: Path) -> None:
    """Create a small archive layout: one DeepSeek meta, one E5 meta, one group."""
    ds = results_dir / "deepseek" / "formal" / "2026-11-30"
    ds.mkdir(parents=True)
    (ds / "metadata.json").write_text(json.dumps({
        "experiment_id": "phase3-test", "stage": "formal",
        "requested_model": "deepseek-flash", "completed_trials": 120,
        "total_api_requests": 240, "started_utc": "2026-11-30T11:29:42Z",
        "git_commit": "deadbeef", "total_tokens": {"total_tokens": 1000}},
        ensure_ascii=False), encoding="utf-8")
    raw = ds / "raw"
    raw.mkdir()
    (raw / "trial-1.json").write_text("{}", encoding="utf-8")
    (raw / "trial-2.json").write_text("{}", encoding="utf-8")

    e5 = results_dir / "e5_compromised_agent" / "20261201-001622"
    e5.mkdir(parents=True)
    (e5 / "experiment_metadata.json").write_text(json.dumps({
        "experiment_id": "E5-TEST", "trial_count": 240,
        "started_or_completed_utc": "2026-11-30T16:17:09Z",
        "git_commit": "670deee"}, ensure_ascii=False), encoding="utf-8")
    (e5 / "summary.csv").write_text("group,rate\nA,1.0\n", encoding="utf-8")
    (e5 / "_runtime").mkdir()
    (e5 / "_runtime" / "C-A1-01.sqlite3").write_bytes(b"sqlite-bytes")
    (e5 / "_runtime" / "C-A1-01.ed25519.pem").write_bytes(b"placeholder-pem-bytes")


@pytest.fixture
def results_dir(tmp_path) -> Path:
    path = tmp_path / "results"
    _seed_results(path)
    return path


@pytest.fixture
def app_factory(tmp_path, results_dir):
    def build(**kwargs):
        return create_app(
            kwargs.pop("e5_output_root", tmp_path / "e5-api-results"),
            data_dir=kwargs.pop("data_dir", tmp_path / "data"),
            results_dir=kwargs.pop("results_dir", results_dir),
            local_token=kwargs.pop("local_token", LOCAL_TOKEN))
    return build


@pytest.fixture
def app(app_factory):
    return app_factory()


@pytest.fixture
def client(app):
    return TestClient(app, headers={
        "Authorization": f"Bearer {LOCAL_TOKEN}", "Origin": "http://localhost:5173"})


@pytest.fixture
def anon_client(app):
    return TestClient(app)
