"""Warm/repeated local E4 microbenchmarks; no network or model API calls."""
import argparse
import csv
import hashlib
import json
import math
import pathlib
import platform
import statistics
import subprocess
import sys
import time
import uuid
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from audit import AuditLog, verify_log  # noqa: E402
from audit_store import PersistentAuditLog, SQLiteAnchorStore  # noqa: E402
from auth_service import AuthService  # noqa: E402
from gateway import Gateway  # noqa: E402


def percentile95(values):
    return sorted(values)[max(0, math.ceil(.95 * len(values)) - 1)]


def run(output, iterations, warmup):
    output = pathlib.Path(output)
    if not output.is_absolute():
        output = ROOT / output
    output.mkdir(parents=True, exist_ok=False)
    runtime = output / "_runtime"
    runtime.mkdir()
    rows, summary = [], []

    def measure(name, label, fn, count=iterations, preheat=warmup):
        for _ in range(preheat):
            fn()
        samples = []
        for i in range(count):
            start = time.perf_counter_ns()
            fn()
            elapsed = time.perf_counter_ns() - start
            samples.append(elapsed)
            rows.append({"condition": name, "iteration": i + 1,
                         "latency_ns": elapsed, "latency_us": elapsed / 1000})
        summary.append({"condition": name, "condition_zh": label, "iterations": count,
            "warmup": preheat, "mean_us": statistics.mean(samples) / 1000,
            "median_us": statistics.median(samples) / 1000,
            "p95_us": percentile95(samples) / 1000,
            "stdev_us": statistics.stdev(samples) / 1000 if len(samples) > 1 else 0,
            "min_us": min(samples) / 1000, "max_us": max(samples) / 1000})

    virtual_files = {"/docs/guide.md": "虚构内存文档内容"}
    measure("direct_tool", "无防护直连工具", lambda: virtual_files["/docs/guide.md"])

    for scheme, label in (("ed25519", "Ed25519 令牌验证"), ("hmac", "HMAC 令牌验证")):
        auth = AuthService(scheme)
        session = f"phase4-e4-{scheme}-{uuid.uuid4().hex}"
        token = auth.issue(session, ["read_file"], {"read_file": {"path_prefix": "/docs/"}},
                           max_uses={"read_file": iterations + warmup + 100})
        verifier = auth.verifier()
        measure(f"{scheme}_verify", label, lambda v=verifier, t=token: v.verify(t))

    for persistent, label, key in ((False, "Gateway 加内存审计", "memory_audit"),
                                   (True, "Gateway 加 SQLite 持久审计", "persistent_audit")):
        auth = AuthService("ed25519")
        session = f"phase4-e4-{key}-{uuid.uuid4().hex}"
        token = auth.issue(session, ["read_file"], {"read_file": {"path_prefix": "/docs/"}},
                           max_uses={"read_file": iterations + warmup + 100})
        if persistent:
            db = runtime / "persistent.sqlite3"
            audit = PersistentAuditLog(db, batch=iterations + warmup + 100,
                anchor_store=SQLiteAnchorStore(str(db) + ".anchors.sqlite3"),
                signing_key_path=str(db) + ".ed25519.pem")
        else:
            audit = AuditLog(batch=iterations + warmup + 100)
        gateway = Gateway(auth.verifier(), {"read_file": lambda path: virtual_files[path]}, audit)
        def call(g=gateway, t=token, s=session):
            result = g.call(t, s, "read_file", {"path": "/docs/guide.md"})
            if not result.get("ok"):
                raise RuntimeError(result)
        measure(key, label, call)
        audit.checkpoint()
        status = audit.verify().get("status") if persistent else verify_log(
            audit.entries, audit.checkpoints, audit.public_key).get("status")
        if status != "VERIFIED":
            raise RuntimeError(f"{key} integrity check failed: {status}")
        summary[-1]["integrity_status"] = status

    def checkpoint_once():
        log = AuditLog(batch=10_000)
        for i in range(128):
            log.append({"request_id": str(i), "tool": "read_file", "decision": "allow"})
        start = time.perf_counter_ns()
        log.checkpoint()
        status = verify_log(log.entries, log.checkpoints, log.public_key).get("status")
        elapsed = time.perf_counter_ns() - start
        if status != "VERIFIED":
            raise RuntimeError(f"Merkle checkpoint validation failed: {status}")
        return elapsed
    for _ in range(5):
        checkpoint_once()
    checkpoint_samples = []
    for i in range(50):
        ns = checkpoint_once()
        checkpoint_samples.append(ns)
        rows.append({"condition": "merkle_checkpoint_128", "iteration": i + 1,
                     "latency_ns": ns, "latency_us": ns / 1000})
    summary.append({"condition": "merkle_checkpoint_128", "condition_zh": "128 条日志 Merkle 检查点及验证",
        "iterations": 50, "warmup": 5, "mean_us": statistics.mean(checkpoint_samples) / 1000,
        "median_us": statistics.median(checkpoint_samples) / 1000,
        "p95_us": percentile95(checkpoint_samples) / 1000,
        "stdev_us": statistics.stdev(checkpoint_samples) / 1000,
        "min_us": min(checkpoint_samples) / 1000, "max_us": max(checkpoint_samples) / 1000,
        "integrity_status": "VERIFIED"})

    with (output / "raw_latency.csv").open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader(); writer.writerows(rows)
    (output / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    metadata = {"timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "git_commit": subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT,
            check=True, capture_output=True, text=True).stdout.strip(),
        "git_worktree_dirty": bool(subprocess.run(["git", "status", "--porcelain"], cwd=ROOT,
            check=True, capture_output=True, text=True).stdout.strip()),
        "benchmark_source_sha256": hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
        "python": sys.version, "platform": platform.platform(), "processor": platform.processor(),
        "cpu_count": __import__("os").cpu_count(), "api_calls": 0,
        "iterations_per_path": iterations, "warmup_per_path": warmup,
        "checkpoint_iterations": 50, "checkpoint_warmup": 5, "checkpoint_log_records": 128,
        "timing_unit": "microseconds", "design": "Single-process local microbenchmark; not end-to-end API latency.",
        "limitations": "One machine/run; runtime contention and thermal state may affect values."}
    (output / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")

    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.rcParams["font.family"] = ["Microsoft YaHei", "SimHei", "sans-serif"]
    plt.rcParams["axes.unicode_minus"] = False
    fig, ax = plt.subplots(figsize=(10, 5.5))
    labels = [x["condition_zh"] for x in summary]
    means = [x["mean_us"] for x in summary]
    p95s = [x["p95_us"] for x in summary]
    x = list(range(len(summary))); width = .38
    b1 = ax.bar([i-width/2 for i in x], means, width, label="均值", color="#2563eb")
    b2 = ax.bar([i+width/2 for i in x], p95s, width, label="第95百分位", color="#0f766e")
    ax.set_yscale("log"); ax.set_ylabel("耗时（微秒，对数坐标）")
    ax.set_title("Phase 4 E4 本机安全机制开销（重复测量）")
    ax.set_xticks(x, labels, rotation=20, ha="right"); ax.grid(axis="y", alpha=.2)
    ax.bar_label(b1, fmt="%.3g", padding=2, fontsize=8); ax.bar_label(b2, fmt="%.3g", padding=2, fontsize=8)
    ax.legend(); fig.tight_layout(); fig.savefig(output / "fig_e4_phase4_中文.png", dpi=180); plt.close(fig)
    sums = {p.relative_to(output).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(output.rglob("*")) if p.is_file() and p.name != "SHA256SUMS.json" and "_runtime" not in p.parts}
    (output / "SHA256SUMS.json").write_text(json.dumps(sums, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"output": str(output), "summary": summary, "api_calls": 0}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--iterations", type=int, default=500)
    parser.add_argument("--warmup", type=int, default=100)
    parser.add_argument("--output", default="results/phase4/e4-repeat")
    a = parser.parse_args()
    if a.iterations < 20 or a.warmup < 1:
        parser.error("iterations >= 20 and warmup >= 1 required")
    run(a.output, a.iterations, a.warmup)
