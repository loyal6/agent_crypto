"""E3 日志篡改检测实验。用法：python experiments/e3_log_tamper.py"""
import copy
import csv
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from audit import ZERO, AuditLog, verify_log
from common import canon, sha256


def make_log(n=20):
    """造一份日志：第 5 条是一次被拒绝的越权调用，攻击者想把它改成“允许”。"""
    log = AuditLog(batch=8)
    for i in range(n):
        log.append({"session": "s1", "tool": "read_file", "args_digest": f"{i:04d}",
                    "decision": "deny" if i == 5 else "allow", "reason": "-"})
    log.checkpoint()                    # 收尾，让最后几条也被检查点覆盖
    return log


def rehash(entries, start):
    """攻击者从 start 开始重算整条哈希链（假设他没有签名私钥）。"""
    prev = bytes.fromhex(entries[start - 1]["hash"]) if start else ZERO
    for e in entries[start:]:
        e["rec"]["prev"] = prev.hex()
        prev = sha256(prev + canon(e["rec"]))
        e["hash"] = prev.hex()


def atk_modify(en, cps):
    en[5]["rec"]["decision"] = "allow"


def atk_modify_rehash(en, cps):
    en[5]["rec"]["decision"] = "allow"
    rehash(en, 5)


def atk_delete(en, cps):
    del en[5]


def atk_insert(en, cps):
    en.insert(5, copy.deepcopy(en[4]))


def atk_swap(en, cps):
    en[3], en[4] = en[4], en[3]


def atk_truncate(en, cps):             # 删掉最后 4 条，并连带删掉对应的检查点
    del en[16:]
    del cps[2:]


def atk_drop_checkpoint(en, cps):
    del cps[1]


def atk_append_uncheckpointed(en, cps):
    prev = bytes.fromhex(en[-1]["hash"])
    rec = {"session": "s1", "tool": "read_file", "args_digest": "append",
           "decision": "allow", "reason": "-", "seq": len(en),
           "ts": 123.0, "prev": prev.hex()}
    en.append({"rec": rec, "hash": sha256(prev + canon(rec)).hex()})


def atk_checkpoint_signature(en, cps):
    cps[0]["sig"] = "00" * 64


def atk_merkle_root(en, cps):
    cps[0]["root"] = "00" * 32


def atk_checkpoint_count(en, cps):
    cps[0]["count"] += 1


ATTACKS = [("modify (改内容)", atk_modify, 5),
           ("modify+rehash (改内容并重算哈希链)", atk_modify_rehash, 5),
           ("delete (删除一条)", atk_delete, 5),
           ("insert (插入一条)", atk_insert, 5),
           ("swap (调换顺序)", atk_swap, 3),
           ("truncate (截断尾部)", atk_truncate, 16),
           ("drop_checkpoint (删除检查点)", atk_drop_checkpoint, 8),
           ("append_uncheckpointed (检查点后追加)", atk_append_uncheckpointed, 20),
           ("checkpoint_signature (篡改签名)", atk_checkpoint_signature, 0),
           ("merkle_root (篡改 Merkle Root)", atk_merkle_root, 0),
           ("checkpoint_count (篡改记录数)", atk_checkpoint_count, 0)]


def main():
    log = make_log()
    last = log.checkpoints[-1]
    anchor = {"end": last["end"], "head": last["head"]}   # 外部保存的最新检查点
    assert verify_log(log.entries, log.checkpoints, log.public_key, anchor)["ok"]
    rows = []
    for name, fn, true_idx in ATTACKS:
        en, cps = copy.deepcopy(log.entries), copy.deepcopy(log.checkpoints)
        fn(en, cps)
        r1 = verify_log(en, cps, log.public_key)
        r2 = verify_log(en, cps, log.public_key, anchor)
        rows.append({"attack": name, "detected_no_anchor": not r1["ok"],
                     "detected_with_anchor": not r2["ok"],
                     "status_no_anchor": r1["status"],
                     "status_with_anchor": r2["status"],
                     "reported_index": r2["index"], "true_index": true_idx,
                     "localization": ("exact" if r2["index"] == true_idx else
                                      "checkpoint batch start" if "checkpoint" in r2["reason"]
                                      else "first structural inconsistency"),
                     "reason": r2["reason"]})
    out = pathlib.Path(__file__).resolve().parent.parent / "results"
    with open(out / "e3_log_tamper.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)
    for r in rows:
        print(r)


if __name__ == "__main__":
    main()
