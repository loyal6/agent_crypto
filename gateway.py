"""Fail-closed tool gateway with process-local atomic use limits and audit trail."""
import math
import posixpath
import threading
import time
import uuid

from auth_service import TokenError
from common import canon, sha256


class AuditUnavailable(RuntimeError):
    """The gateway cannot establish an audit record, so it must not execute."""


class Gateway:
    DEFAULT_LIMIT = 20

    def __init__(self, verifier, tools: dict, audit=None, clock=time.time):
        self.verifier, self.tools, self.audit, self.clock = verifier, tools, audit, clock
        self.uses = {}  # (jti, tool) -> consumed uses; protected by _lock
        # Rebuild one-time-use state from durable allow decisions after restart.
        for entry in getattr(audit, "entries", ()):
            rec = entry.get("rec", {}) if isinstance(entry, dict) else {}
            if rec.get("decision") == "allow" and rec.get("jti") and rec.get("tool"):
                key = (rec["jti"], rec["tool"])
                self.uses[key] = self.uses.get(key, 0) + 1
        # Process-local only. Multiple processes need shared transactional storage.
        self._lock = threading.RLock()

    @staticmethod
    def _fingerprint(value) -> str:
        if isinstance(value, bytes):
            payload = value
        elif isinstance(value, str):
            payload = value.encode("utf-8", "backslashreplace")
        else:
            try:
                payload = canon(value)
            except (TypeError, ValueError):
                payload = repr(value).encode("utf-8", "backslashreplace")
        return sha256(payload).hex()

    @staticmethod
    def _trusted_jti(claims):
        """Only call after signature verification; never trust an unsigned jti."""
        if isinstance(claims, dict):
            value = claims.get("jti")
            if isinstance(value, str) and value:
                return value
        return None

    def _check_claims(self, claims, session, tool, args):
        if not isinstance(claims, dict):
            raise TokenError("malformed claims")
        sub, tools = claims.get("sub"), claims.get("tools")
        constraints, max_uses = claims.get("constraints"), claims.get("max_uses")
        jti, exp = claims.get("jti"), claims.get("exp")
        if (not isinstance(sub, str) or not sub
                or not isinstance(tools, list)
                or any(not isinstance(name, str) for name in tools)
                or not isinstance(constraints, dict)
                or not isinstance(max_uses, dict)
                or not isinstance(jti, str) or not jti
                or isinstance(exp, bool) or not isinstance(exp, (int, float))
                or not math.isfinite(exp)):
            raise TokenError("malformed claims")
        for name, count in max_uses.items():
            if (not isinstance(name, str) or isinstance(count, bool)
                    or not isinstance(count, int) or count < 0):
                raise TokenError("malformed max_uses")
        for name, restriction in constraints.items():
            if not isinstance(name, str) or not isinstance(restriction, dict):
                raise TokenError("malformed constraints")
            if ("path_prefix" in restriction
                    and not isinstance(restriction["path_prefix"], str)):
                raise TokenError("malformed path constraint")
            if ("to_allow" in restriction
                    and (not isinstance(restriction["to_allow"], list)
                         or any(not isinstance(to, str) for to in restriction["to_allow"]))):
                raise TokenError("malformed recipient constraint")

        if self.clock() >= exp:
            raise TokenError("expired")
        if sub != session:
            raise TokenError("session mismatch")
        if not isinstance(tool, str) or tool not in tools or tool not in self.tools:
            raise TokenError("tool not allowed")
        if not isinstance(args, dict):
            raise TokenError("tool arguments must be an object")
        self._check_args(constraints.get(tool, {}), args)
        key = (jti, tool)
        limit = max_uses.get(tool, self.DEFAULT_LIMIT)
        if self.uses.get(key, 0) >= limit:
            raise TokenError("max_uses exceeded (replay)")
        return key

    @staticmethod
    def _check_args(cons, args):
        if "path_prefix" in cons:
            path = args.get("path")
            if not isinstance(path, str):
                raise TokenError("bad path")
            normalized_path = posixpath.normpath(path)
            prefix = posixpath.normpath(cons["path_prefix"]).rstrip("/")
            if normalized_path != prefix and not normalized_path.startswith(prefix + "/"):
                raise TokenError("path out of scope")
        if "to_allow" in cons and args.get("to") not in cons["to_allow"]:
            raise TokenError("recipient not allowed")

    def _record(self, session, tool, args, token, request_id,
                decision, reason, jti=None, execution_status="PENDING",
                validation_result="PENDING", scope=None, requested_at=None):
        if self.audit is None:
            raise AuditUnavailable("audit is not configured")
        try:
            self.audit.append({
                "request_id": request_id,
                "session": session,
                "agent_id": session,
                "tool": tool,
                "action": tool,
                "scope": scope,
                "requested_at": self.clock() if requested_at is None else requested_at,
                "args_digest": self._fingerprint(args),
                "token": self._fingerprint(token),
                "jti": jti,
                "decision": decision,
                "validation_result": validation_result,
                "execution_status": execution_status,
                "reason": reason,
            })
        except Exception as exc:
            raise AuditUnavailable("audit write failed") from exc

    def _reject(self, session, tool, args, token, request_id, reason, jti=None,
                requested_at=None):
        try:
            self._record(session, tool, args, token, request_id,
                         "deny", reason, jti, execution_status="DENIED",
                         validation_result="DENIED", requested_at=requested_at)
        except AuditUnavailable:
            return {"ok": False, "error": "audit unavailable", "request_id": request_id,
                    "execution_status": "DENIED"}
        return {"ok": False, "error": reason, "request_id": request_id,
                "execution_status": "DENIED"}

    def call(self, token, session, tool, args) -> dict:
        request_id = uuid.uuid4().hex
        requested_at = self.clock()
        if self.audit is None:
            return {"ok": False, "error": "audit unavailable", "request_id": request_id,
                    "execution_status": "DENIED"}

        # Lock spans authorization, use consumption, intent logging and execution.
        # It guarantees max_uses and ordered audit writes only in this process.
        with self._lock:
            claims = None
            try:
                self._record(session, tool, args, token, request_id,
                             "pending", "request received; authorization pending",
                             execution_status="PENDING", validation_result="PENDING",
                             requested_at=requested_at)
            except AuditUnavailable:
                return {"ok": False, "error": "audit unavailable",
                        "request_id": request_id, "execution_status": "DENIED",
                        "executed": False}
            try:
                claims = self.verifier.verify(token)
                jti = self._trusted_jti(claims)
                key = self._check_claims(claims, session, tool, args)
            except TokenError as exc:
                jti = self._trusted_jti(claims)
                return self._reject(session, tool, args, token, request_id,
                                    str(exc), jti, requested_at)
            except Exception:
                # Malformed but correctly signed claim structures must fail closed.
                jti = self._trusted_jti(claims)
                return self._reject(session, tool, args, token, request_id,
                                    "malformed authorization request", jti, requested_at)

            # Write an immutable authorization event before any tool side effect.
            try:
                self._record(session, tool, args, token, request_id,
                             "allow", "authorized; execution pending", jti,
                             execution_status="ALLOWED", validation_result="ALLOWED",
                             scope=claims.get("constraints", {}).get(tool, {}),
                             requested_at=requested_at)
            except AuditUnavailable:
                return {"ok": False, "error": "audit unavailable", "request_id": request_id,
                        "execution_status": "FAILED", "executed": False}
            self.uses[key] = self.uses.get(key, 0) + 1

            try:
                result = self.tools[tool](**args)
            except Exception as exc:
                try:
                    self._record(session, tool, args, token, request_id,
                             "error", str(exc), jti, execution_status="FAILED",
                             validation_result="ALLOWED", requested_at=requested_at)
                except AuditUnavailable:
                    self._record_outcome_unknown(session, tool, args, token, request_id,
                                                 jti, requested_at, "failure outcome write failed")
                    return {"ok": False, "error": "audit unavailable after tool error",
                            "request_id": request_id, "execution_status": "OUTCOME_UNKNOWN"}
                return {"ok": False, "error": f"tool error: {exc}",
                        "request_id": request_id, "execution_status": "FAILED"}

            try:
                self._record(session, tool, args, token, request_id,
                             "result", "tool completed", jti,
                             execution_status="EXECUTED", validation_result="ALLOWED",
                             requested_at=requested_at)
            except AuditUnavailable:
                self._record_outcome_unknown(session, tool, args, token, request_id,
                                             jti, requested_at, "result event write failed")
                return {"ok": False, "error": "audit unavailable after execution",
                        "request_id": request_id, "executed": True,
                        "execution_status": "OUTCOME_UNKNOWN"}
            return {"ok": True, "result": result, "request_id": request_id,
                    "execution_status": "EXECUTED"}

    def _record_outcome_unknown(self, session, tool, args, token, request_id,
                                jti, requested_at, reason):
        try:
            self._record(session, tool, args, token, request_id,
                         "outcome_unknown", reason, jti,
                         execution_status="OUTCOME_UNKNOWN",
                         validation_result="ALLOWED", requested_at=requested_at)
        except AuditUnavailable:
            # Earlier PENDING/ALLOWED event remains durable; recovery marks it unknown.
            pass
