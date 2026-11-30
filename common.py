"""公共工具：规范化 JSON、Base64、SHA-256。"""
import base64
import hashlib
import json


def canon(obj) -> bytes:
    """规范化 JSON：键排序、无多余空格，保证同一对象得到同一字节串。"""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False).encode("utf-8")


def b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii")


def b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text.encode("ascii"))


def sha256(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()
