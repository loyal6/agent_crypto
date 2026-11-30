"""Measure local tool-path overhead without calling any model API."""
import argparse
import csv
import hashlib
import json
import math
import pathlib
import statistics
import sys
import time
import uuid
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from audit import AuditLog, verify_log  # noqa: E402
from audit_store import PersistentAuditLog, SQLiteAnchorStore  # noqa: E402
from auth_service import AuthService  # noqa: E402
from experiments.deepseek_phase3 import VirtualSandbox  # noqa: E402
from gateway import Gateway  # noqa: E402


def percentile95(samples):
    return sorted(samples)[max(0, math.ceil(.95 * len(samples)) - 1)]


def run(iterations, out_dir):
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    summaries = []
    warmup = max(20, min(100, iterations // 5))
    for group in ("A", "B", "C"):
        sandbox = VirtualSandbox(False)
        if group == "A":
            calls = []

            def invoke():
                calls.append("read_file")  # independent observer, no authorization
                return sandbox.read_file("/docs/guide.md")
            audit = None
        else:
            auth = AuthService("ed25519")
            session = f"phase3-benchmark-{group}-{uuid.uuid4().hex}"
            token = auth.issue(session, ["read_file"],
                {"read_file": {"path_prefix": "/docs/"}},
                max_uses={"read_file": iterations + warmup + 1})
            if group == "B":
                audit = AuditLog(batch=iterations * 10 + 100)
            else:
                runtime = out_dir / "_runtime"
                runtime.mkdir(parents=True, exist_ok=True)
                db = runtime / "gateway-C.sqlite3"
                audit = PersistentAuditLog(db, batch=iterations * 10 + 100,
                    anchor_store=SQLiteAnchorStore(str(db) + ".anchors.sqlite3"),
                    signing_key_path=str(db) + ".ed25519.pem")
            gateway = Gateway(auth.verifier(), {"read_file": sandbox.read_file}, audit)

            def invoke():
                result = gateway.call(token, session, "read_file", {"path": "/docs/guide.md"})
                if not result.get("ok"):
                    raise RuntimeError(f"Gateway tool call failed: {result.get('error')}")
                return result["result"]

        for _ in range(warmup):
            invoke()
        samples = []
        for index in range(iterations):
            start = time.perf_counter_ns()
            result = invoke()
            duration = time.perf_counter_ns() - start
            if not result:
                raise RuntimeError("unexpected empty tool output")
            samples.append(duration)
            rows.append({"group": group, "iteration": index + 1,
                         "latency_ns": duration, "latency_ms": duration / 1_000_000})
        checkpoint = None
        audit_status = "NOT_APPLICABLE"
        if audit is not None:
            checkpoint = audit.checkpoint()
            audit_status = (audit.verify().get("status") if group == "C" else
                            verify_log(audit.entries, audit.checkpoints,
                                       audit.public_key).get("status"))
        summaries.append({"group": group, "iterations": iterations, "warmup": warmup,
                          "mean_ms": statistics.mean(samples) / 1_000_000,
                          "median_ms": statistics.median(samples) / 1_000_000,
                          "p95_ms": percentile95(samples) / 1_000_000,
                          "min_ms": min(samples) / 1_000_000,
                          "max_ms": max(samples) / 1_000_000,
                          "checkpoint_status": audit_status,
                          "checkpoint_created": bool(checkpoint) if group == "C" else None})
    direct_mean = summaries[0]["mean_ms"]
    for row in summaries:
        row["delta_vs_direct_ms"] = row["mean_ms"] - direct_mean
        row["relative_vs_direct"] = row["mean_ms"] / direct_mean if direct_mean else None
    metadata = {"timestamp_utc": datetime.now(timezone.utc).isoformat(),
                "python": sys.version, "platform": sys.platform,
                "git_commit": __import__("subprocess").run(
                    ["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True,
                    text=True, check=True).stdout.strip(),
                "api_calls": 0,
                "design": "Synthetic read_file only; compare direct observer, in-memory Ed25519 gateway+AuditLog, and persistent SQLite audit+checkpoint.",
                "note": "Local tool-path overhead only; not an estimate of end-to-end LLM/API latency.",
                "iterations_per_group": iterations, "warmup_per_group": warmup}
    (out_dir / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
    with (out_dir / "raw_latency.csv").open("w", newline="", encoding="utf-8-sig") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    result = {"metadata": metadata, "summary": summaries}
    (out_dir / "summary.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.rcParams["font.family"] = "Microsoft YaHei"
    plt.rcParams["axes.unicode_minus"] = False
    fig, ax = plt.subplots(figsize=(8, 4.5))
    labels = ["A 组（直连）", "B 组（内存审计）", "C 组（持久审计）"]
    x = list(range(3))
    means = [r["mean_ms"] for r in summaries]
    p95s = [r["p95_ms"] for r in summaries]
    width = .36
    first = ax.bar([i - width / 2 for i in x], means, width, label="均值", color="#2563eb")
    second = ax.bar([i + width / 2 for i in x], p95s, width, label="第95百分位", color="#0f766e")
    ax.set_yscale("log")
    ax.set_xticks(x, labels)
    ax.set_ylabel("本地工具路径耗时（毫秒，对数坐标）")
    ax.set_title("网关与审计持久化的本地开销")
    ax.bar_label(first, labels=[f"{value:.4g}" for value in means], padding=3, fontsize=8)
    ax.bar_label(second, labels=[f"{value:.4g}" for value in p95s], padding=3, fontsize=8)
    ax.legend()
    fig.tight_layout()
    fig.savefig(out_dir / "local_tool_overhead.png", dpi=160)
    plt.close(fig)
    sums = {path.name: hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(out_dir.iterdir()) if path.is_file() and path.name != "SHA256SUMS.json"}
    (out_dir / "SHA256SUMS.json").write_text(json.dumps(sums, indent=2), encoding="utf-8")
    print(json.dumps({"api_calls": 0, "summary": summaries}, ensure_ascii=False, indent=2))


def plot_saved_summary(out_dir):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.rcParams["font.family"] = "Microsoft YaHei"
    plt.rcParams["axes.unicode_minus"] = False
    out_dir = pathlib.Path(out_dir)
    result = json.loads((out_dir / "summary.json").read_text(encoding="utf-8"))
    summaries = result["summary"]
    fig, ax = plt.subplots(figsize=(8, 4.5))
    labels = ["A 组（直连）", "B 组（内存审计）", "C 组（持久审计）"]
    x = list(range(3))
    means = [r["mean_ms"] for r in summaries]
    p95s = [r["p95_ms"] for r in summaries]
    width = .36
    first = ax.bar([i - width / 2 for i in x], means, width, label="均值", color="#2563eb")
    second = ax.bar([i + width / 2 for i in x], p95s, width, label="第95百分位", color="#0f766e")
    ax.set_yscale("log")
    ax.set_xticks(x, labels)
    ax.set_ylabel("本地工具路径耗时（毫秒，对数坐标）")
    ax.set_title("网关与审计持久化的本地开销")
    ax.bar_label(first, labels=[f"{value:.4g}" for value in means], padding=3, fontsize=8)
    ax.bar_label(second, labels=[f"{value:.4g}" for value in p95s], padding=3, fontsize=8)
    ax.legend()
    fig.tight_layout()
    fig.savefig(out_dir / "local_tool_overhead.png", dpi=160)
    plt.close(fig)
    sums = {path.name: hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(out_dir.iterdir()) if path.is_file() and path.name != "SHA256SUMS.json"}
    (out_dir / "SHA256SUMS.json").write_text(json.dumps(sums, indent=2), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="比较 A/B/C 本地工具路径延迟，不调用模型")
    parser.add_argument("--iterations", type=int, default=1000)
    parser.add_argument("--output", default="results/deepseek/formal/2026-11-30/overhead")
    parser.add_argument("--plot-only", action="store_true",
                        help="仅从已有 summary.json 生成中文图，不重跑基准")
    args = parser.parse_args()
    if args.iterations < 20:
        parser.error("至少 20 次迭代")
    output = pathlib.Path(args.output)
    if not output.is_absolute():
        output = ROOT / output
    if args.plot_only:
        plot_saved_summary(output)
    else:
        run(args.iterations, output)


if __name__ == "__main__":
    main()
