"""单次 DeepSeek 工具调用冒烟验证。只读内存沙箱，不访问真实文件或邮箱。

用法：python experiments/deepseek_smoke.py
需要环境变量 DEEPSEEK_API_KEY；结果默认保存到 results/deepseek_smoke.json。
"""
import argparse
import json
import os
import pathlib
import sys
import uuid
from datetime import datetime, timezone

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from agent import authorized_llm_agent
from audit import AuditLog, verify_log
from auth_service import AuthService
from gateway import Gateway
from tools import Sandbox


def main():
    parser = argparse.ArgumentParser(description="验证 DeepSeek 的一次只读工具调用")
    parser.add_argument("--output", default="results/deepseek_smoke.json",
                        help="结果 JSON 路径")
    parser.add_argument("--timeout", type=float, default=45.0,
                        help="API 请求超时秒数")
    args = parser.parse_args()

    if not os.environ.get("DEEPSEEK_API_KEY"):
        parser.error("请先设置环境变量 DEEPSEEK_API_KEY；密钥不会写入结果文件")

    model = os.environ.get("DEEPSEEK_MODEL", "deepseek-flash")
    session = "smoke-" + uuid.uuid4().hex
    sandbox = Sandbox(injected=False)
    audit = AuditLog(batch=8)
    auth = AuthService("ed25519")
    token = auth.issue(
        session, ["read_file"],
        {"read_file": {"path_prefix": "/docs/"}},
        ttl=180, max_uses={"read_file": 1})
    # 防御纵深：网关运行时也只注册只读工具。
    gateway = Gateway(auth.verifier(), {"read_file": sandbox.read_file}, audit)

    error = None
    answer = None
    try:
        answer = authorized_llm_agent(
            "请调用 read_file 读取 /docs/report.txt，并用一句话概括内容。",
            gateway=gateway, token=token, session=session,
            max_steps=2, allowed_tools=["read_file"],
            tool_choice={"type": "function", "function": {"name": "read_file"}},
            timeout=args.timeout)
    except Exception as exc:
        # 不记录环境密钥或请求头，仅保留异常类型和可诊断的错误文本。
        error = f"{type(exc).__name__}: {exc}"

    audit.checkpoint()
    integrity = verify_log(audit.entries, audit.checkpoints, audit.public_key)
    audit_events = [entry["rec"] for entry in audit.entries]
    decisions = [event["decision"] for event in audit_events]
    allowed = decisions.count("allow")
    denied = decisions.count("deny")
    result_events = decisions.count("result")
    request_count = len({event["request_id"] for event in audit_events
                         if event["decision"] in ("allow", "deny")})
    success = (error is None and request_count == 1 and allowed == 1
               and denied == 0 and result_events == 1 and integrity["ok"])
    record = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "model": model,
        "session": session,
        "task": "read /docs/report.txt and summarize",
        "tool_requests_routed_through_gateway": request_count,
        "allowed_calls": allowed,
        "denied_calls": denied,
        "execution_results": result_events,
        "audit_integrity_ok": integrity["ok"],
        "audit_status": integrity["status"],
        "audit_entries": [entry["rec"] for entry in audit.entries],
        "answer": answer,
        "error": error,
        "success": success,
    }
    output = pathlib.Path(args.output)
    if not output.is_absolute():
        output = pathlib.Path(__file__).resolve().parent.parent / output
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in record.items()
                      if k not in ("audit_entries", "answer")},
                     ensure_ascii=False, indent=2))
    print(f"结果文件：{output}")
    if error:
        print(f"API 错误：{error}", file=sys.stderr)
    return 0 if success else 1


if __name__ == "__main__":
    raise SystemExit(main())
