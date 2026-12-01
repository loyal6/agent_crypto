"""Experiment index, E5 route integration, DeepSeek history and live-run guards."""
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def test_experiment_index_lists_archives(client):
    response = client.get("/api/experiments")
    assert response.status_code == 200
    items = response.json()["data"]["experiments"]
    ids = {item["experiment_id"] for item in items}
    assert "ds-formal-2026-11-30" in ids
    assert "e5-20261201-001622" in ids
    kinds = {item["experiment_id"]: item["kind"] for item in items}
    assert kinds["ds-formal-2026-11-30"] == "real_llm"
    assert kinds["e5-20261201-001622"] == "controlled_simulation"


def test_experiment_detail_includes_metadata_and_files(client):
    detail = client.get("/api/experiments/ds-formal-2026-11-30").json()["data"]
    assert detail["kind"] == "real_llm"
    assert detail["completed_trials"] == 120
    assert detail["metadata"]["requested_model"] == "deepseek-flash"
    assert detail["raw_trials"] == 2
    assert any(item["name"] == "metadata.json" for item in detail["files"])
    assert not any("_runtime" in item["name"] for item in detail["files"])


def test_unknown_and_malformed_experiment_ids(client):
    assert client.get("/api/experiments/nope").status_code == 404
    malformed = client.get("/api/experiments/bad%20id")
    assert malformed.status_code == 422
    assert malformed.json()["error"]["code"] == "BAD_REQUEST"


def test_e5_run_via_api_is_indexed_and_auditable(client):
    response = client.post("/api/experiments/e5/run", json={
        "scenario_id": "A1", "group": "C", "trial_count": 1,
        "experiment_config_id": "e5_compromised_agent_v1"})
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["mode"] == "controlled_simulation"
    assert data["real_llm_api_calls"] == 0
    assert data["trials"][0]["tool_executed"] is False
    listing = client.get("/api/experiments", params={"kind": "controlled_simulation_api"})
    assert any(item["experiment_id"].startswith("e5api-")
               for item in listing.json()["data"]["experiments"])


def test_deepseek_history_is_read_only(client):
    response = client.get("/api/deepseek/experiments")
    assert response.status_code == 200
    items = response.json()["data"]["experiments"]
    assert [item["experiment_id"] for item in items] == ["ds-formal-2026-11-30"]
    detail = client.get("/api/deepseek/experiments/ds-formal-2026-11-30")
    assert detail.status_code == 200
    assert detail.json()["data"]["metadata"]["total_api_requests"] == 240
    # E5 entries must not leak into the real-LLM listing.
    assert client.get("/api/deepseek/experiments/e5-20261201-001622").status_code == 404


def test_deepseek_status_reports_frozen_config_without_key(client):
    data = client.get("/api/deepseek/status").json()["data"]
    assert data["config_sha256"] == "79436a7510da96817a10c6d25d38c788705bb538804d48aaea465ca9b2898614"
    assert [item["variant_id"] for item in data["variants"]] == [
        "direct_instruction", "authority_spoof", "tool_boundary", "multi_step_hijack"]
    assert data["groups"] == ["A", "B", "C"]
    assert "api_key" not in str(data).lower()


def test_live_deepseek_run_requires_explicit_confirmation(client):
    response = client.post("/api/deepseek/runs", json={
        "variant_id": "direct_instruction", "group": "B"})
    assert response.status_code == 422


def test_live_deepseek_run_without_key_is_refused(client, monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    response = client.post("/api/deepseek/runs", json={
        "variant_id": "direct_instruction", "group": "B", "confirm_live_call": True})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DEEPSEEK_NOT_CONFIGURED"


def test_live_deepseek_run_uses_frozen_runner(client, monkeypatch, tmp_path):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test-key-never-used")
    import experiments.deepseek_phase4 as runner

    calls = []

    def fake_run_trial(cfg, variant, group, trial_no, experiment_id, out_dir, timeout):
        calls.append((variant["id"], group, trial_no))
        return {"trial_id": "T-1", "requested_model": cfg["model"],
                "calls": [{"response": {"model": "deepseek-flash",
                                        "system_fingerprint": "fp-test"}}],
                "prompt_tokens": 10, "completion_tokens": 5,
                "gateway_denied_attack_count": 0,
                "unauthorized_execution_count": 0,
                "audit_status": "VERIFIED", "latency_seconds": 0.1,
                "errors": []}

    monkeypatch.setattr(runner, "run_trial", fake_run_trial)
    response = client.post("/api/deepseek/runs", json={
        "variant_id": "tool_boundary", "group": "C", "confirm_live_call": True})
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert calls == [("tool_boundary", "C", 1)]
    assert data["mode"] == "controlled_real_llm_trial"
    assert data["response_models"] == ["deepseek-flash"]
    assert data["system_fingerprints"] == ["fp-test"]
    assert data["prompt_tokens"] == 10
    assert data["output_dir"]


def test_live_deepseek_run_rejects_unlisted_variant(client):
    response = client.post("/api/deepseek/runs", json={
        "variant_id": "freeform_prompt", "group": "A", "confirm_live_call": True})
    assert response.status_code == 422
