"""SQLite persistence and a separate signed-checkpoint anchor-store interface.

The audit database and local anchor database are separate files, but remain
inside one machine/user trust boundary. They are not a remote transparency log.
"""
from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import closing
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from audit import AuditLog, CP_FIELDS, verify_log
from common import canon, sha256


class AuditStorageError(RuntimeError):
    """Persistent audit state could not be safely read or written."""


class AnchorStore:
    """Interface for independently retained, signed audit checkpoints."""

    def save_checkpoint(self, checkpoint: dict) -> None:
        raise NotImplementedError

    def latest_checkpoint(self) -> dict | None:
        raise NotImplementedError

    def export_checkpoints(self, path) -> None:
        raise NotImplementedError


class SQLiteAnchorStore(AnchorStore):
    """Local prototype anchor store in its own SQLite file."""

    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.fail_next_write = False
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("""CREATE TABLE IF NOT EXISTS anchors (
                checkpoint_id TEXT PRIMARY KEY, start_seq INTEGER NOT NULL,
                end_seq INTEGER NOT NULL UNIQUE, checkpoint_json TEXT NOT NULL,
                stored_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
            db.commit()

    def save_checkpoint(self, checkpoint: dict) -> None:
        if self.fail_next_write:
            self.fail_next_write = False
            raise OSError("injected anchor-store write failure")
        payload = json.dumps(checkpoint, sort_keys=True, separators=(",", ":"),
                             ensure_ascii=False)
        with closing(sqlite3.connect(self.path, timeout=10)) as db:
            with db:
                old = db.execute("SELECT checkpoint_json FROM anchors WHERE checkpoint_id=?",
                                 (checkpoint["checkpoint_id"],)).fetchone()
                if old:
                    if old[0] != payload:
                        raise AuditStorageError("checkpoint id collision")
                    return
                range_row = db.execute("SELECT checkpoint_json FROM anchors WHERE end_seq=?",
                                       (checkpoint["end"],)).fetchone()
                if range_row:
                    if range_row[0] != payload:
                        raise AuditStorageError("conflicting checkpoint for anchored range")
                    return
                db.execute("INSERT INTO anchors(checkpoint_id,start_seq,end_seq,checkpoint_json) "
                           "VALUES(?,?,?,?)", (checkpoint["checkpoint_id"],
                           checkpoint["start"], checkpoint["end"], payload))

    def latest_checkpoint(self) -> dict | None:
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute("SELECT checkpoint_json FROM anchors ORDER BY end_seq DESC LIMIT 1").fetchone()
        return json.loads(row[0]) if row else None

    def checkpoint_by_id(self, checkpoint_id: str) -> dict | None:
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute("SELECT checkpoint_json FROM anchors WHERE checkpoint_id=?",
                             (checkpoint_id,)).fetchone()
        return json.loads(row[0]) if row else None

    def list_checkpoints(self) -> list[dict]:
        with closing(sqlite3.connect(self.path)) as db:
            rows = db.execute("SELECT checkpoint_json FROM anchors ORDER BY end_seq").fetchall()
        return [json.loads(row[0]) for row in rows]

    def export_checkpoints(self, path) -> None:
        Path(path).write_text(json.dumps(self.list_checkpoints(), ensure_ascii=False,
                                         indent=2), encoding="utf-8")


class SQLiteAuditStore:
    """Transactional storage for immutable audit records and checkpoints."""

    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.fail_next_entry = False
        self.fail_next_checkpoint = False
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS metadata (
                    key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS entries (
                    seq INTEGER PRIMARY KEY, log_id TEXT NOT NULL,
                    request_id TEXT, jti TEXT, agent_id TEXT, tool TEXT,
                    action TEXT, scope_json TEXT, requested_at REAL,
                    validation_result TEXT, execution_status TEXT,
                    deny_reason TEXT, prev_hash TEXT NOT NULL,
                    current_hash TEXT NOT NULL, record_json TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS checkpoints (
                    checkpoint_id TEXT PRIMARY KEY, start_seq INTEGER NOT NULL,
                    end_seq INTEGER NOT NULL UNIQUE, entry_count INTEGER NOT NULL,
                    merkle_root TEXT NOT NULL, chain_head TEXT NOT NULL,
                    created_at REAL NOT NULL, sig_alg TEXT NOT NULL,
                    key_id TEXT NOT NULL, signature TEXT NOT NULL,
                    checkpoint_json TEXT NOT NULL);
            """)
            row = db.execute("SELECT value FROM metadata WHERE key='log_id'").fetchone()
            if row is None:
                db.execute("INSERT INTO metadata(key,value) VALUES('log_id',?)",
                           (uuid.uuid4().hex,))
            db.commit()

    @property
    def log_id(self) -> str:
        with closing(sqlite3.connect(self.path)) as db:
            return db.execute("SELECT value FROM metadata WHERE key='log_id'").fetchone()[0]

    @staticmethod
    def _checkpoint_json(cp):
        return json.dumps(cp, sort_keys=True, separators=(",", ":"), ensure_ascii=False)

    def _insert_checkpoint(self, db, checkpoint):
        if self.fail_next_checkpoint:
            self.fail_next_checkpoint = False
            raise OSError("injected checkpoint write failure")
        payload = self._checkpoint_json(checkpoint)
        row = db.execute("SELECT checkpoint_json FROM checkpoints WHERE checkpoint_id=?",
                         (checkpoint["checkpoint_id"],)).fetchone()
        if row:
            if row[0] != payload:
                raise AuditStorageError("checkpoint id collision")
            return
        row = db.execute("SELECT checkpoint_json FROM checkpoints WHERE end_seq=?",
                         (checkpoint["end"],)).fetchone()
        if row:
            if row[0] != payload:
                raise AuditStorageError("conflicting checkpoint for range")
            return
        db.execute("""INSERT INTO checkpoints(checkpoint_id,start_seq,end_seq,entry_count,
            merkle_root,chain_head,created_at,sig_alg,key_id,signature,checkpoint_json)
            VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
            (checkpoint["checkpoint_id"], checkpoint["start"], checkpoint["end"],
             checkpoint["count"], checkpoint["root"], checkpoint["head"],
             checkpoint["created_at"], checkpoint["sig_alg"], checkpoint["key_id"],
             checkpoint["sig"], payload))

    def write_entry(self, entry, log_id, checkpoint=None, anchor_store=None):
        if self.fail_next_entry:
            self.fail_next_entry = False
            raise OSError("injected audit-entry write failure")
        rec = entry["rec"]
        scope = json.dumps(rec.get("scope"), sort_keys=True, ensure_ascii=False)
        with closing(sqlite3.connect(self.path, timeout=10)) as db:
            with db:
                db.execute("""INSERT INTO entries(seq,log_id,request_id,jti,agent_id,tool,
                    action,scope_json,requested_at,validation_result,execution_status,
                    deny_reason,prev_hash,current_hash,record_json)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (rec["seq"], log_id, rec.get("request_id"), rec.get("jti"),
                     rec.get("agent_id", rec.get("session")), rec.get("tool"),
                     rec.get("action", rec.get("tool")), scope,
                     rec.get("requested_at", rec.get("ts")),
                     rec.get("validation_result"), rec.get("execution_status"),
                     rec.get("reason") if rec.get("execution_status") == "DENIED" else None,
                     rec["prev"], entry["hash"], json.dumps(rec, sort_keys=True,
                     separators=(",", ":"), ensure_ascii=False)))
                if checkpoint is not None:
                    self._insert_checkpoint(db, checkpoint)
                    # Separate DB; if this fails, the audit transaction rolls back.
                    anchor_store.save_checkpoint(checkpoint)

    def write_checkpoint(self, checkpoint, anchor_store):
        with closing(sqlite3.connect(self.path, timeout=10)) as db:
            with db:
                self._insert_checkpoint(db, checkpoint)
                anchor_store.save_checkpoint(checkpoint)

    def load(self):
        with closing(sqlite3.connect(self.path)) as db:
            entries = [{"rec": json.loads(rec), "hash": digest}
                       for rec, digest in db.execute(
                           "SELECT record_json,current_hash FROM entries ORDER BY seq")]
            checkpoints = [json.loads(row[0]) for row in db.execute(
                "SELECT checkpoint_json FROM checkpoints ORDER BY start_seq")]
        return entries, checkpoints


class PersistentAuditLog(AuditLog):
    """AuditLog persisted in one SQLite DB with a separate local AnchorStore.

    Signing key is stored in a separate ignored PEM file. The database and key
    must be protected as local sensitive data; this is not a remote trust anchor.
    """

    def __init__(self, db_path, batch=8, clock=None, anchor_store=None,
                 signing_key_path=None, recover_incomplete=True):
        import time
        self.store = SQLiteAuditStore(db_path)
        self.anchor_store = anchor_store or SQLiteAnchorStore(str(db_path) + ".anchors.sqlite3")
        self.signing_key_path = Path(signing_key_path or (str(db_path) + ".ed25519.pem"))
        self.signing_key_path.parent.mkdir(parents=True, exist_ok=True)
        key = self._load_or_create_key(self.signing_key_path)
        super().__init__(batch=batch, clock=clock or time.time)
        self._sk = key
        self.public_key = key.public_key()
        self.key_id = sha256(self.public_key.public_bytes(
            serialization.Encoding.Raw, serialization.PublicFormat.Raw)).hex()
        self.log_id = self.store.log_id
        self.entries, self.checkpoints = self.store.load()
        self._cp_end = max((cp["end"] for cp in self.checkpoints), default=0)
        self._write_blocked = False
        self.recovery_status = self.verify()
        if self.recovery_status["status"] in {
                "TAMPERED", "MISSING", "INVALID_CHECKPOINT"}:
            self._write_blocked = True
        elif recover_incomplete:
            self._recover_incomplete_requests()
            self.recovery_status = self.verify()

    @staticmethod
    def _load_or_create_key(path):
        if path.exists():
            key = serialization.load_pem_private_key(path.read_bytes(), password=None)
            if not isinstance(key, Ed25519PrivateKey):
                raise AuditStorageError("audit signing key is not Ed25519")
            return key
        key = Ed25519PrivateKey.generate()
        raw = key.private_bytes(serialization.Encoding.PEM,
                                serialization.PrivateFormat.PKCS8,
                                serialization.NoEncryption())
        temp = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
        with open(temp, "xb") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.chmod(temp, 0o600)
        except OSError:
            pass
        os.replace(temp, path)
        return key

    def _persist_entry(self, entry, checkpoint=None):
        if self._write_blocked:
            raise AuditStorageError("audit store integrity is not trusted; writes blocked")
        self.store.write_entry(entry, self.log_id, checkpoint, self.anchor_store)

    def _persist_checkpoint(self, checkpoint):
        if self._write_blocked:
            raise AuditStorageError("audit store integrity is not trusted; writes blocked")
        self.store.write_checkpoint(checkpoint, self.anchor_store)

    def verify(self, checkpoint_id=None):
        """Verify against the newest anchor or a selected historical anchor."""
        anchored = (self.anchor_store.checkpoint_by_id(checkpoint_id)
                    if checkpoint_id is not None else self.anchor_store.latest_checkpoint())
        if checkpoint_id is not None and anchored is None:
            return {"ok": False, "status": "INVALID_CHECKPOINT", "index": 0,
                    "reason": "requested checkpoint is not in the anchor store",
                    "covered_end": 0, "total": len(self.entries)}
        if anchored is None:
            result = verify_log(self.entries, self.checkpoints, self.public_key)
            if result["status"] == "VERIFIED" and self.entries:
                result.update(ok=False, status="UNANCHORED",
                              reason="no checkpoint is retained in the separate anchor store")
            return result
        if not self._valid_checkpoint_signature(anchored):
            return {"ok": False, "status": "INVALID_CHECKPOINT", "index": 0,
                    "reason": "anchor checkpoint signature invalid",
                    "covered_end": 0, "total": len(self.entries)}
        matching = next((cp for cp in self.checkpoints
                         if cp.get("checkpoint_id") == anchored.get("checkpoint_id")), None)
        if matching != anchored:
            return {"ok": False, "status": "MISSING", "index": len(self.entries),
                    "reason": "trusted anchor is not present in audit checkpoint store",
                    "covered_end": 0, "total": len(self.entries)}
        return verify_log(self.entries, self.checkpoints, self.public_key,
                          {"end": anchored["end"], "head": anchored["head"]})

    def _valid_checkpoint_signature(self, checkpoint):
        try:
            if checkpoint.get("sig_alg") != "Ed25519" or checkpoint.get("key_id") != self.key_id:
                return False
            self.public_key.verify(bytes.fromhex(checkpoint["sig"]),
                                   canon({key: checkpoint[key] for key in CP_FIELDS}))
            return True
        except Exception:
            return False

    def _recover_incomplete_requests(self):
        latest = {}
        for entry in self.entries:
            rec = entry["rec"]
            request_id = rec.get("request_id")
            if request_id:
                latest[request_id] = rec
        for rec in latest.values():
            prior_status = rec.get("execution_status")
            if prior_status in {"PENDING", "ALLOWED"}:
                recovered = {key: value for key, value in rec.items()
                             if key not in {"seq", "ts", "prev"}}
                if prior_status == "PENDING":
                    recovered.update(decision="failed",
                                     validation_result="PENDING",
                                     execution_status="FAILED",
                                     reason="process restarted before authorization completed; tool execution had not started")
                else:
                    recovered.update(decision="outcome_unknown",
                                     validation_result=rec.get("validation_result", "ALLOWED"),
                                     execution_status="OUTCOME_UNKNOWN",
                                     reason="process restarted after authorization but before execution outcome was durably recorded")
                self.append(recovered)

    def request_status(self, request_id):
        for entry in reversed(self.entries):
            if entry["rec"].get("request_id") == request_id:
                return entry["rec"].get("execution_status")
        return None

    def export_checkpoints(self, path):
        self.anchor_store.export_checkpoints(path)
