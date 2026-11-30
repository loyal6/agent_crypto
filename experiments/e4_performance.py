"""E4 性能开销：令牌签发/验签、日志规模、网关端到端延迟。耗时单位均为微秒(µs)。
用法：python experiments/e4_performance.py"""
import csv
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from audit import AuditLog
from auth_service import AuthService
from common import sha256
from gateway import Gateway
from merkle import inclusion_proof, leaf_hash, merkle_root, verify_inclusion
from tools import Sandbox

OUT = pathlib.Path(__file__).resolve().parent.parent / "results"
CONS = {"read_file": {"path_prefix": "/docs/"}}


def bench(fn, n):
    """执行 n 次，返回平均每次耗时（µs）。"""
    t0 = time.perf_counter()
    for _ in range(n):
        fn()
    return (time.perf_counter() - t0) / n * 1e6


def save(name, rows):
    with open(OUT / name, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)
    for r in rows:
        print(r)


def token_bench(n=1000):
    rows = []
    for scheme in ("ed25519", "hmac"):
        auth = AuthService(scheme)
        v = auth.verifier()
        token = auth.issue("s1", ["read_file"], CONS)
        rows.append({"scheme": scheme,
                     "issue_us": round(bench(
                         lambda: auth.issue("s1", ["read_file"], CONS), n), 1),
                     "verify_us": round(bench(lambda: v.verify(token), n), 1)})
    save("e4_tokens.csv", rows)


def audit_bench(sizes=(100, 1000, 10000)):
    rows = []
    for n in sizes:
        log = AuditLog(batch=8)
        t0 = time.perf_counter()
        for i in range(n):
            log.append({"session": "s1", "tool": "read_file", "decision": "allow",
                        "args_digest": str(i)})
        append_us = (time.perf_counter() - t0) / n * 1e6
        leaves = [leaf_hash(sha256(str(i).encode())) for i in range(n)]  # 单棵 n 叶子树
        root = merkle_root(leaves)
        proof = inclusion_proof(leaves, n // 2)
        rows.append({
            "n": n, "append_us_per_entry": round(append_us, 1),
            "build_root_us": round(bench(lambda: merkle_root(leaves), 5), 1),
            "prove_us": round(bench(lambda: inclusion_proof(leaves, n // 2), 5), 1),
            "verify_us": round(bench(
                lambda: verify_inclusion(leaves[n // 2], proof, root), 200), 1),
            "proof_len": len(proof)})
    save("e4_audit.csv", rows)


def gateway_bench(n=1000):
    auth, sb = AuthService("ed25519"), Sandbox(injected=False)
    token = auth.issue("s1", ["read_file"], CONS, max_uses={"read_file": 10 ** 9})
    args = {"path": "/docs/report.txt"}
    gw = Gateway(auth.verifier(), sb.registry(), AuditLog(batch=8))
    direct_us = bench(lambda: sb.read_file(**args), n)
    # Gateway without an audit sink is now fail-closed, so only benchmark the
    # valid secure path instead of timing rejected requests as a gateway mode.
    audited_us = bench(lambda: gw.call(token, "s1", "read_file", args), n)
    rows = [{"mode": "direct", "per_call_us": round(direct_us, 1),
             "overhead_vs_direct_us": 0.0},
            {"mode": "gateway+audit", "per_call_us": round(audited_us, 1),
             "overhead_vs_direct_us": round(audited_us - direct_us, 1)}]
    save("e4_gateway.csv", rows)


if __name__ == "__main__":
    token_bench()
    audit_bench()
    gateway_bench()
