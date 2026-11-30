"""授权服务：签发令牌；以及供网关使用的验证器。支持 Ed25519 和 HMAC 两种方案。"""
import hashlib
import hmac
import json
import os
import time
import uuid

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from common import b64d, b64e, canon


class TokenError(Exception):
    """令牌校验失败，message 即拒绝原因。"""


class AuthService:
    def __init__(self, scheme: str = "ed25519"):
        assert scheme in ("ed25519", "hmac")
        self.scheme = scheme
        if scheme == "ed25519":
            self._sk = Ed25519PrivateKey.generate()      # 私钥只留在授权服务
            self._pub = self._sk.public_key()
        else:
            self._key = os.urandom(32)                   # HMAC：网关也要持有此密钥

    def issue(self, sub, tools, constraints=None, ttl=300, max_uses=None, now=None,
              nonce=None):
        """签发令牌。max_uses 按工具设置，例如 {"send_email": 1}。"""
        now = time.time() if now is None else now
        claims = {
            "sub": sub,                       # 会话标识
            "tools": list(tools),             # 允许的工具
            "constraints": constraints or {},  # 参数限制
            "iat": now,
            "exp": now + ttl,                 # 过期时间
            "jti": uuid.uuid4().hex,          # 令牌唯一编号
            "nonce": nonce or uuid.uuid4().hex, # 单次请求随机数
            "max_uses": max_uses or {},       # 各工具最大使用次数
        }
        body = canon(claims)
        if self.scheme == "ed25519":
            sig = self._sk.sign(body)
        else:
            sig = hmac.new(self._key, body, hashlib.sha256).digest()
        return b64e(body) + "." + b64e(sig)

    def verifier(self) -> "Verifier":
        if self.scheme == "ed25519":
            return Verifier("ed25519", self._pub)
        return Verifier("hmac", self._key)


class Verifier:
    def __init__(self, scheme, key):
        self.scheme, self.key = scheme, key

    def verify(self, token: str) -> dict:
        """验签并返回声明。注意：对收到的原始字节验签，不重新序列化。"""
        try:
            body_b64, sig_b64 = token.split(".")
            body, sig = b64d(body_b64), b64d(sig_b64)
        except Exception:
            raise TokenError("malformed token")
        if self.scheme == "ed25519":
            try:
                self.key.verify(sig, body)
            except InvalidSignature:
                raise TokenError("bad signature")
        else:
            expected = hmac.new(self.key, body, hashlib.sha256).digest()
            if not hmac.compare_digest(sig, expected):   # 恒定时间比较
                raise TokenError("bad signature")
        try:
            return json.loads(body)
        except ValueError:
            raise TokenError("malformed token")
