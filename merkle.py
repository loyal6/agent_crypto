"""Merkle 树（RFC 6962 风格）：叶子与内部节点用不同前缀，防止二者混淆。"""
from common import sha256


def leaf_hash(data: bytes) -> bytes:
    return sha256(b"\x00" + data)


def node_hash(left: bytes, right: bytes) -> bytes:
    return sha256(b"\x01" + left + right)


def _split(n: int) -> int:
    """小于 n 的最大 2 的幂。"""
    return 1 << ((n - 1).bit_length() - 1)


def merkle_root(leaves: list) -> bytes:
    n = len(leaves)
    if n == 1:
        return leaves[0]
    k = _split(n)
    return node_hash(merkle_root(leaves[:k]), merkle_root(leaves[k:]))


def inclusion_proof(leaves: list, index: int) -> list:
    """返回自底向上的路径：[("L" 或 "R", 兄弟节点哈希), ...]。"""
    n = len(leaves)
    if n == 1:
        return []
    k = _split(n)
    if index < k:
        return inclusion_proof(leaves[:k], index) + [("R", merkle_root(leaves[k:]))]
    return inclusion_proof(leaves[k:], index - k) + [("L", merkle_root(leaves[:k]))]


def verify_inclusion(leaf: bytes, proof: list, root: bytes) -> bool:
    h = leaf
    for side, sibling in proof:
        h = node_hash(h, sibling) if side == "R" else node_hash(sibling, h)
    return h == root


def merkle_tree(leaves: list) -> dict:
    """Return the same RFC 6962 tree as a nested structure for visualization.

    ``hash`` is hex; leaves carry ``leaf=True``. The root of the returned tree
    always equals ``merkle_root(leaves)``; this function adds no new hashing.
    """
    if not leaves:
        raise ValueError("merkle_tree requires at least one leaf")
    if len(leaves) == 1:
        return {"hash": leaves[0].hex(), "leaf": True}
    k = _split(len(leaves))
    left = merkle_tree(leaves[:k])
    right = merkle_tree(leaves[k:])
    return {"hash": node_hash(bytes.fromhex(left["hash"]),
                              bytes.fromhex(right["hash"])).hex(),
            "left": left, "right": right}
