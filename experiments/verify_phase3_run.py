"""Independently reopen every C-group SQLite audit from one saved run."""
import json
import pathlib
import subprocess
import sys


def verify_run(run_dir):
    run_dir = pathlib.Path(run_dir)
    runtime = run_dir / "_runtime"
    databases = sorted(path for path in runtime.glob("C-*.sqlite3")
                       if ".anchors." not in path.name)
    if not databases:
        raise RuntimeError(f"no persistent C-group databases found in {runtime}")
    script = pathlib.Path(__file__).with_name("verify_persisted_audit.py")
    rows = []
    for database in databases:
        process = subprocess.run([sys.executable, str(script), str(database)],
                                 check=False, capture_output=True, text=True,
                                 timeout=30)
        try:
            item = json.loads(process.stdout.strip().splitlines()[-1])
        except (IndexError, json.JSONDecodeError):
            item = {"database": database.name, "status": "ERROR",
                    "stderr": process.stderr[-1000:],
                    "exit_code": process.returncode}
        item["subprocess_exit_code"] = process.returncode
        rows.append(item)
    output = {"verification": "PASS" if all(
        row.get("status") == "VERIFIED" and row.get("integrity_ok") is True and
        row.get("subprocess_exit_code") == 0 for row in rows) else "FAIL",
        "verified_processes": len(rows), "rows": rows}
    (run_dir / "restart_verification.json").write_text(
        json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    return output


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: verify_phase3_run.py RUN_DIR")
    result = verify_run(sys.argv[1])
    print(json.dumps({"verification": result["verification"],
                      "verified_processes": result["verified_processes"]},
                     ensure_ascii=False))
    raise SystemExit(0 if result["verification"] == "PASS" else 1)
