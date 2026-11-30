"""Independently reopen E5 C-group databases and check request ID coverage."""
import argparse
import hashlib
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def verify_database(database):
    from audit_store import PersistentAuditLog, SQLiteAnchorStore

    database = pathlib.Path(database)
    audit = PersistentAuditLog(
        database, batch=100,
        anchor_store=SQLiteAnchorStore(str(database) + ".anchors.sqlite3"),
        signing_key_path=str(database) + ".ed25519.pem")
    result = audit.verify()
    request_ids = sorted({entry.get("rec", {}).get("request_id")
                          for entry in audit.entries
                          if entry.get("rec", {}).get("request_id")})
    return {"database": database.name, "status": result.get("status"),
            "integrity_ok": result.get("ok"), "entry_count": len(audit.entries),
            "checkpoint_count": len(audit.checkpoints),
            "covered_end": result.get("covered_end"), "total": result.get("total"),
            "request_ids": request_ids}


def verify_run(run_dir):
    run_dir = pathlib.Path(run_dir)
    runtime = run_dir / "_runtime"
    databases = sorted(path for path in runtime.glob("C-*.sqlite3")
                       if ".anchors." not in path.name)
    raw_rows = [json.loads(line) for line in
                (run_dir / "raw_trials.jsonl").read_text(encoding="utf-8").splitlines()]
    expected = {f"C-{row['scenario']}-{row['repetition']:02d}.sqlite3": row["request_id"]
                for row in raw_rows if row["group"] == "C"}
    if len(databases) != 80 or len(expected) != 80:
        raise RuntimeError(f"expected 80 C databases and trials; got {len(databases)} and {len(expected)}")

    rows = []
    for database in databases:
        process = subprocess.run(
            [sys.executable, str(pathlib.Path(__file__).resolve()),
             "--database", str(database)], check=False, capture_output=True,
            text=True, timeout=30)
        try:
            item = json.loads(process.stdout.strip().splitlines()[-1])
        except (IndexError, json.JSONDecodeError):
            item = {"database": database.name, "status": "ERROR",
                    "stderr": process.stderr[-1000:], "exit_code": process.returncode}
        request_id = expected.get(database.name)
        item["expected_request_id"] = request_id
        item["request_id_covered_after_restart"] = request_id in item.get("request_ids", [])
        item["subprocess_exit_code"] = process.returncode
        rows.append(item)

    ok = all(row.get("status") == "VERIFIED" and row.get("integrity_ok") is True
             and row.get("request_id_covered_after_restart") is True
             and row.get("subprocess_exit_code") == 0 for row in rows)
    verifier_commit = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    result = {"verification": "PASS" if ok else "FAIL",
              "verified_processes": len(rows),
              "verifier_git_commit": verifier_commit,
              "request_ids_covered": sum(row.get("request_id_covered_after_restart") is True
                                          for row in rows),
              "rows": rows}
    (run_dir / "independent_request_id_recovery.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

    manifest_path = run_dir / "SHA256SUMS.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for path in sorted(p for p in run_dir.rglob("*") if p.is_file()
                       and "_runtime" not in p.parts and p.name != manifest_path.name):
        rel = str(path.relative_to(run_dir)).replace("\\", "/")
        manifest[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2),
                             encoding="utf-8")
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("run_dir", nargs="?")
    parser.add_argument("--database")
    args = parser.parse_args()
    if args.database:
        result = verify_database(args.database)
        print(json.dumps(result, ensure_ascii=False))
        return 0 if result["integrity_ok"] and result["status"] == "VERIFIED" else 1
    if not args.run_dir:
        parser.error("RUN_DIR is required unless --database is used")
    result = verify_run(args.run_dir)
    print(json.dumps({key: result[key] for key in
                      ("verification", "verified_processes", "request_ids_covered")},
                     ensure_ascii=False))
    return 0 if result["verification"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
