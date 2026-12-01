"""审计日志：哈希链 + Merkle 树 + 签名检查点，以及完整性验证和包含证明。"""
import time
import threading
import uuid
import hashlib
from cryptography.hazmat.primitives import serialization

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from common import canon, sha256
from merkle import inclusion_proof, leaf_hash, merkle_root, verify_inclusion

ZERO = b"\x00" * 32
CP_FIELDS = ("checkpoint_id", "start", "end", "count", "root", "head",
             "created_at", "sig_alg", "key_id")


def _public_key_id(public_key):
    raw = public_key.public_bytes(serialization.Encoding.Raw,
                                  serialization.PublicFormat.Raw)
    return hashlib.sha256(raw).hexdigest()


class AuditLog:
    def __init__(self, batch: int = 8, clock=time.time):
        if not isinstance(batch, int) or isinstance(batch, bool) or batch < 1:
            raise ValueError("batch must be a positive integer")
        self._sk = Ed25519PrivateKey.generate()      # 审计签名密钥（与授权密钥分开）
        self.public_key = self._sk.public_key()
        self.entries, self.checkpoints = [], []
        self.batch, self.clock, self._cp_end = batch, clock, 0
        self._lock = threading.RLock()
        self.log_id = uuid.uuid4().hex
        self.key_id = hashlib.sha256(self.public_key.public_bytes(
            serialization.Encoding.Raw, serialization.PublicFormat.Raw)).hexdigest()

    def _persist_entry(self, entry, checkpoint=None):
        """Persistence hook; in-memory AuditLog intentionally remains a no-op."""

    def _persist_checkpoint(self, checkpoint):
        """Persistence hook for an explicit checkpoint call."""

    def _make_checkpoint(self):
        start, end = self._cp_end, len(self.entries)
        if end == start:
            return None
        body = {"checkpoint_id": uuid.uuid4().hex,
                "start": start, "end": end, "count": end - start,
                "root": merkle_root(self._leaves(start, end)).hex(),
                "head": self.entries[end - 1]["hash"],
                "created_at": round(self.clock(), 3),
                "sig_alg": "Ed25519", "key_id": self.key_id}
        cp = dict(body, sig=self._sk.sign(canon(body)).hex())
        self.checkpoints.append(cp)
        self._cp_end = end
        return cp

    # ---- 哈希链：h_i = SHA256(h_{i-1} || 记录_i) ----
    def append(self, rec: dict) -> None:
        with self._lock:
            prev = bytes.fromhex(self.entries[-1]["hash"]) if self.entries else ZERO
            rec = dict(rec, seq=len(self.entries), ts=round(self.clock(), 3),
                       prev=prev.hex())
            entry = {"rec": rec, "hash": sha256(prev + canon(rec)).hex()}
            old_cp_end = self._cp_end
            self.entries.append(entry)
            checkpoint = None
            if len(self.entries) - self._cp_end >= self.batch:
                checkpoint = self._make_checkpoint()
            try:
                self._persist_entry(entry, checkpoint)
            except Exception:
                self.entries.pop()
                if checkpoint is not None:
                    self.checkpoints.pop()
                    self._cp_end = old_cp_end
                raise

    # ---- 检查点：对一批记录建 Merkle 树，并对根签名 ----
    def checkpoint(self):
        with self._lock:
            old_cp_end = self._cp_end
            cp = self._make_checkpoint()
            if cp is None:
                return None
            try:
                self._persist_checkpoint(cp)
            except Exception:
                self.checkpoints.pop()
                self._cp_end = old_cp_end
                raise
            return cp

    def _leaves(self, start, end, entries=None):
        entries = self.entries if entries is None else entries
        return [leaf_hash(bytes.fromhex(e["hash"])) for e in entries[start:end]]

    def leaves(self, start: int, end: int) -> list:
        """Public read-only view of the leaf hashes for an entry range."""
        return self._leaves(start, end)

    # ---- 包含证明 ----
    def prove(self, i: int) -> dict:
        with self._lock:
            cp = next(c for c in self.checkpoints if c["start"] <= i < c["end"])
            leaves = self._leaves(cp["start"], cp["end"])
            path = inclusion_proof(leaves, i - cp["start"])
            return {"entry_hash": self.entries[i]["hash"],
                    "proof": [(side, h.hex()) for side, h in path],
                    "checkpoint": dict(cp)}


def verify_proof(public_key, p: dict) -> bool:
    """第三方只需要公钥、证明和那条记录的哈希，就能确认记录在日志里。"""
    try:
        cp = p["checkpoint"]
        if (not isinstance(cp["start"], int) or isinstance(cp["start"], bool)
                or not isinstance(cp["end"], int) or isinstance(cp["end"], bool)
                or not isinstance(cp["count"], int) or isinstance(cp["count"], bool)
                or cp["end"] <= cp["start"]
                or cp["count"] != cp["end"] - cp["start"]
                or cp["sig_alg"] != "Ed25519"
                or cp["key_id"] != _public_key_id(public_key)):
            return False
        public_key.verify(bytes.fromhex(cp["sig"]), canon({k: cp[k] for k in CP_FIELDS}))
        path = []
        for side, h in p["proof"]:
            if side not in ("L", "R"):
                return False
            path.append((side, bytes.fromhex(h)))
        leaf = leaf_hash(bytes.fromhex(p["entry_hash"]))
        return verify_inclusion(leaf, path, bytes.fromhex(cp["root"]))
    except (InvalidSignature, KeyError, TypeError, ValueError):
        return False


def verify_log(entries, checkpoints, public_key, anchor=None) -> dict:
    """Verify chain integrity and checkpoint coverage.

    `ok` is retained for compatibility; only status VERIFIED sets it to true.
    A valid chain beyond the latest signed checkpoint is UNANCHORED.
    """
    total = len(entries) if isinstance(entries, (list, tuple)) else 0

    def result(status, index, reason, covered_end=0):
        return {"ok": status == "VERIFIED", "status": status,
                "index": index, "reason": reason,
                "covered_end": covered_end, "total": total}

    if not isinstance(entries, (list, tuple)) or not isinstance(checkpoints, (list, tuple)):
        return result("TAMPERED", 0, "entries/checkpoints must be sequences")

    prev = ZERO
    for i, e in enumerate(entries):                  # 1. 校验哈希链
        if not isinstance(e, dict) or not isinstance(e.get("rec"), dict):
            return result("TAMPERED", i, "malformed log entry")
        rec = e["rec"]
        if rec.get("seq") != i:
            return result("MISSING", i, "seq mismatch (删除/插入/乱序)")
        if rec.get("prev") != prev.hex():
            return result("TAMPERED", i, "prev mismatch")
        try:
            h = sha256(prev + canon(rec))
            saved_hash = e["hash"]
        except (KeyError, TypeError, ValueError):
            return result("TAMPERED", i, "malformed record/hash")
        if h.hex() != saved_hash:
            return result("TAMPERED", i, "record hash mismatch (内容被改)")
        prev = h

    if anchor is not None:
        if not isinstance(anchor, dict):
            return result("INVALID_CHECKPOINT", 0, "malformed external anchor")
        n = anchor.get("end")
        head = anchor.get("head")
        if isinstance(n, bool) or not isinstance(n, int) or n < 0 or not isinstance(head, str):
            return result("INVALID_CHECKPOINT", 0, "malformed external anchor")
        if n > total:
            return result("MISSING", total, "anchor range exceeds available entries")
        if n and entries[n - 1]["hash"] != head:
            return result("TAMPERED", n - 1, "anchor head mismatch")
        if n == 0 and head != ZERO.hex():
            return result("INVALID_CHECKPOINT", 0, "empty anchor head mismatch")

    covered_end = 0
    for cp in checkpoints:                           # 2. 校验每个检查点
        if not isinstance(cp, dict):
            return result("INVALID_CHECKPOINT", covered_end, "malformed checkpoint", covered_end)
        try:
            start, end, count = cp["start"], cp["end"], cp["count"]
            if (cp["sig_alg"] != "Ed25519"
                    or cp["key_id"] != _public_key_id(public_key)):
                raise ValueError("unsupported signature algorithm")
            sig = bytes.fromhex(cp["sig"])
            public_key.verify(sig, canon({k: cp[k] for k in CP_FIELDS}))
        except (InvalidSignature, KeyError, TypeError, ValueError):
            return result("INVALID_CHECKPOINT", cp.get("start", covered_end),
                          "checkpoint signature or fields invalid", covered_end)
        if (any(isinstance(x, bool) or not isinstance(x, int) for x in (start, end, count))
                or start < 0 or end <= start or count != end - start):
            return result("INVALID_CHECKPOINT", covered_end,
                          "checkpoint range/count invalid", covered_end)
        if end > total:
            return result("MISSING", total, "checkpoint entries missing", covered_end)
        if start > covered_end:
            return result("UNANCHORED", covered_end, "checkpoint coverage gap", covered_end)
        if start < covered_end:
            return result("INVALID_CHECKPOINT", start, "checkpoint overlap/order invalid", covered_end)
        try:
            leaves = [leaf_hash(bytes.fromhex(e["hash"])) for e in entries[start:end]]
            calculated_root = merkle_root(leaves).hex()
        except (KeyError, TypeError, ValueError):
            return result("TAMPERED", start, "checkpoint entries malformed", covered_end)
        if calculated_root != cp["root"]:
            return result("TAMPERED", start, "checkpoint root mismatch", covered_end)
        if entries[end - 1]["hash"] != cp["head"]:
            return result("TAMPERED", end - 1, "checkpoint head mismatch", covered_end)
        covered_end = end

    if covered_end < total:
        if total == 0 and not checkpoints:
            return result("VERIFIED", None, "empty log", 0)
        return result("UNANCHORED", covered_end, "entries not covered by a signed checkpoint", covered_end)
    if anchor is not None and anchor.get("end") < total:
        return result("UNANCHORED", anchor["end"], "entries extend beyond external anchor", covered_end)
    if not entries and anchor is not None and anchor["end"] != 0:
        return result("MISSING", 0, "anchored entries are missing", covered_end)
    return result("VERIFIED", None, "all entries covered and verified", covered_end)
