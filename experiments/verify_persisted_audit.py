"""Reopen one Phase 3 persistent audit database in a fresh Python process."""
import argparse
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from audit_store import PersistentAuditLog, SQLiteAnchorStore  # noqa: E402


def verify_database(db_path):
    db_path = pathlib.Path(db_path)
    audit = PersistentAuditLog(
        db_path, batch=8,
        anchor_store=SQLiteAnchorStore(str(db_path) + ".anchors.sqlite3"),
        signing_key_path=str(db_path) + ".ed25519.pem")
    result = audit.verify()
    anchors = audit.anchor_store.list_checkpoints()
    return {
        "database": db_path.name,
        "status": result.get("status"),
        "integrity_ok": result.get("ok"),
        "entry_count": len(audit.entries),
        "checkpoint_count": len(audit.checkpoints),
        "anchor_count": len(anchors),
        "covered_end": result.get("covered_end"),
        "total": result.get("total"),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("database", help="C group SQLite database")
    args = parser.parse_args()
    try:
        result = verify_database(args.database)
        print(json.dumps(result, ensure_ascii=False))
        return 0 if result["integrity_ok"] and result["status"] == "VERIFIED" else 1
    except Exception as exc:
        print(json.dumps({"status": "ERROR", "error_type": type(exc).__name__,
                          "error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
