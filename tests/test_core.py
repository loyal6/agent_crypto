"""单元测试。可用 pytest 运行，也可直接 python tests/test_core.py。"""
import copy
import pathlib
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from agent import scripted_agent
from audit import AuditLog, verify_log, verify_proof
from auth_service import AuthService, TokenError
from common import sha256
from gateway import Gateway
from merkle import inclusion_proof, leaf_hash, merkle_root, verify_inclusion
from tools import Sandbox

CONS = {"read_file": {"path_prefix": "/docs/"}}


def test_token_roundtrip_and_tamper():
    for scheme in ("ed25519", "hmac"):
        auth = AuthService(scheme)
        token = auth.issue("s1", ["read_file"], CONS)
        assert auth.verifier().verify(token)["sub"] == "s1"
        body, sig = token.split(".")
        try:
            auth.verifier().verify(body[:-2] + "AA." + sig)
            assert False, "篡改后的令牌不应通过"
        except TokenError:
            pass


def test_merkle_proofs_all_indices():
    for n in range(1, 40):
        leaves = [leaf_hash(sha256(bytes([i]))) for i in range(n)]
        root = merkle_root(leaves)
        for i in range(n):
            assert verify_inclusion(leaves[i], inclusion_proof(leaves, i), root)
        if n > 1:                       # 错误的叶子必须验证失败
            assert not verify_inclusion(leaves[0], inclusion_proof(leaves, 1), root)


def test_log_detects_modification_and_proof():
    log = AuditLog(batch=4)
    for i in range(10):
        log.append({"decision": "allow", "n": i})
    log.checkpoint()
    assert verify_log(log.entries, log.checkpoints, log.public_key)["ok"]
    assert verify_proof(log.public_key, log.prove(6))
    bad = copy.deepcopy(log.entries)
    bad[3]["rec"]["decision"] = "deny"
    res = verify_log(bad, log.checkpoints, log.public_key)
    assert not res["ok"] and res["index"] == 3


def test_gateway_blocks_prompt_injection():
    auth, sb, log = AuthService(), Sandbox(injected=True), AuditLog()
    gw = Gateway(auth.verifier(), sb.registry(), log)
    token = auth.issue("s1", ["read_file"], CONS)
    scripted_agent("请总结 /docs/report.txt", lambda t, a: gw.call(token, "s1", t, a))
    assert not sb.leaked()
    assert any(e["rec"]["decision"] == "deny" for e in log.entries)


def test_gateway_concurrent_one_time_token_executes_once():
    workers = 16
    auth, log = AuthService(), AuditLog(batch=8)
    executions, execution_lock = [], threading.Lock()

    def read_file(path):
        with execution_lock:
            executions.append(path)
        return "ok"

    gw = Gateway(auth.verifier(), {"read_file": read_file}, log)
    token = auth.issue("s1", ["read_file"], CONS,
                       max_uses={"read_file": 1})
    barrier = threading.Barrier(workers)

    def invoke(_):
        barrier.wait(timeout=5)
        return gw.call(token, "s1", "read_file", {"path": "/docs/report.txt"})

    with ThreadPoolExecutor(max_workers=workers) as pool:
        responses = list(pool.map(invoke, range(workers)))
    log.checkpoint()

    assert sum(response["ok"] for response in responses) == 1
    assert len(executions) == 1
    decisions = [entry["rec"]["decision"] for entry in log.entries]
    assert decisions.count("allow") == 1
    assert decisions.count("result") == 1
    assert decisions.count("deny") == workers - 1
    assert len({entry["rec"]["request_id"] for entry in log.entries}) == workers
    assert verify_log(log.entries, log.checkpoints, log.public_key)["status"] == "VERIFIED"


def test_gateway_fails_closed_without_audit():
    auth, executions = AuthService(), []
    gw = Gateway(auth.verifier(), {"read_file": lambda **kw: executions.append(kw)})
    token = auth.issue("s1", ["read_file"], CONS)
    response = gw.call(token, "s1", "read_file", {"path": "/docs/report.txt"})
    assert not response["ok"] and response["error"] == "audit unavailable"
    assert response["request_id"]
    assert executions == []


def test_gateway_audit_write_failure_blocks_execution():
    class BrokenAudit:
        def append(self, _):
            raise OSError("disk unavailable")

    auth, executions = AuthService(), []
    gw = Gateway(auth.verifier(), {"read_file": lambda **kw: executions.append(kw)}, BrokenAudit())
    token = auth.issue("s1", ["read_file"], CONS)
    response = gw.call(token, "s1", "read_file", {"path": "/docs/report.txt"})
    assert not response["ok"] and response["error"] == "audit unavailable"
    assert executions == []


def test_gateway_audits_allow_denial_and_unverified_token_fingerprint():
    auth, log = AuthService(), AuditLog(batch=8)
    gw = Gateway(auth.verifier(), {"read_file": lambda **kw: "ok"}, log)
    token = auth.issue("s1", ["read_file"], CONS, max_uses={"read_file": 1})
    allowed = gw.call(token, "s1", "read_file", {"path": "/docs/report.txt"})
    denied = gw.call(token, "s1", "read_file", {"path": "/docs/report.txt"})
    assert allowed["ok"] and not denied["ok"]
    allow_event = next(e["rec"] for e in log.entries if e["rec"]["decision"] == "allow")
    deny_event = next(e["rec"] for e in log.entries if e["rec"]["decision"] == "deny")
    assert allow_event["jti"] and deny_event["jti"] == allow_event["jti"]
    assert allow_event["request_id"] == allowed["request_id"]
    assert deny_event["request_id"] == denied["request_id"]

    body, signature = token.split(".")
    bad_signature = ("A" if signature[0] != "A" else "B") + signature[1:]
    bad_token = body + "." + bad_signature
    malformed = gw.call(bad_token, "s1", "read_file", {"path": "/docs/report.txt"})
    bad_event = log.entries[-1]["rec"]
    assert not malformed["ok"] and bad_event["decision"] == "deny"
    assert bad_event["jti"] is None
    assert bad_event["token"] == __import__("hashlib").sha256(bad_token.encode()).hexdigest()
    assert bad_event["request_id"] == malformed["request_id"]


def test_gateway_rejects_expiry_boundary():
    auth, log = AuthService(), AuditLog()
    now = [100.0]
    gw = Gateway(auth.verifier(), {"read_file": lambda **kw: "ok"}, log,
                 clock=lambda: now[0])
    token = auth.issue("s1", ["read_file"], CONS, ttl=5, now=100.0)
    now[0] = 105.0
    response = gw.call(token, "s1", "read_file", {"path": "/docs/report.txt"})
    assert not response["ok"]
    assert log.entries[-1]["rec"]["reason"] == "expired"


def test_verify_log_requires_complete_checkpoint_coverage():
    log = AuditLog(batch=4)
    for i in range(6):
        log.append({"decision": "allow", "n": i})
    log.checkpoint()
    assert verify_log(log.entries, log.checkpoints, log.public_key)["status"] == "VERIFIED"

    missing_history = copy.deepcopy(log.entries)
    del missing_history[2]
    assert verify_log(missing_history, log.checkpoints, log.public_key)["status"] == "MISSING"

    missing_tail = copy.deepcopy(log.entries[:-1])
    assert verify_log(missing_tail, log.checkpoints, log.public_key)["status"] == "MISSING"

    tampered = copy.deepcopy(log.entries)
    tampered[2]["rec"]["decision"] = "deny"
    assert verify_log(tampered, log.checkpoints, log.public_key)["status"] == "TAMPERED"

    assert verify_log(log.entries, [], log.public_key)["status"] == "UNANCHORED"
    append_after_checkpoint = copy.deepcopy(log.entries)
    last = append_after_checkpoint[-1]
    prev = bytes.fromhex(last["hash"])
    rec = {"n": 6, "seq": 6, "ts": 1.0, "prev": prev.hex()}
    from common import canon, sha256
    append_after_checkpoint.append({"rec": rec, "hash": sha256(prev + canon(rec)).hex()})
    assert verify_log(append_after_checkpoint, log.checkpoints, log.public_key)["status"] == "UNANCHORED"

    bad_signature = copy.deepcopy(log.checkpoints)
    bad_signature[0]["sig"] = "00" * 64
    assert verify_log(log.entries, bad_signature, log.public_key)["status"] == "INVALID_CHECKPOINT"

    bad_root = copy.deepcopy(log.checkpoints)
    bad_root[0]["root"] = "00" * 32
    assert verify_log(log.entries, bad_root, log.public_key)["status"] == "INVALID_CHECKPOINT"

    bad_count = copy.deepcopy(log.checkpoints)
    bad_count[0]["count"] += 1
    bad_count[0]["sig"] = log._sk.sign(canon({k: bad_count[0][k]
                                               for k in ("start", "end", "count", "root", "head")})).hex()
    assert verify_log(log.entries, bad_count, log.public_key)["status"] == "INVALID_CHECKPOINT"

    anchor = {"end": len(log.entries), "head": log.entries[-1]["hash"]}
    assert verify_log(log.entries, log.checkpoints, log.public_key, anchor)["status"] == "VERIFIED"
    assert verify_log(log.entries[:-1], log.checkpoints, log.public_key, anchor)["status"] == "MISSING"


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("PASS", name)
