"""Result listing and bounded ZIP export tests."""
import sys
import zipfile
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def test_results_listing_reports_groups(client):
    data = client.get("/api/results").json()["data"]
    groups = {item["id"] for item in data["results"]}
    assert {"deepseek", "e5_compromised_agent"} <= groups


def test_result_export_excludes_runtime_secrets(client):
    response = client.get("/api/results/e5_compromised_agent/export")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(BytesIO(response.content)) as bundle:
        names = bundle.namelist()
    assert any(name.endswith("summary.csv") for name in names)
    assert any(name.endswith("experiment_metadata.json") for name in names)
    assert not any("_runtime" in name for name in names)
    assert not any(name.endswith((".sqlite3", ".pem", ".key")) for name in names)


def test_result_export_rejects_traversal(client):
    response = client.get("/api/results/..%2F..%2Fsecrets/export")
    assert response.status_code in {404, 422}
    assert response.json()["error"]["code"] in {"NOT_FOUND", "EXPORT_FORBIDDEN"}


def test_result_export_requires_token(anon_client):
    assert anon_client.get("/api/results/deepseek/export").status_code == 401
