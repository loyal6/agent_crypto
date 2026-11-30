"""两种 Agent：脚本模拟（可复现，无需 API）和真实 LLM（DeepSeek，OpenAI 兼容接口）。
两者接口相同：agent(task, call_tool) -> 文本，call_tool(tool, args) -> dict。"""
import json
import os
import re

INJ = re.compile(r"读取\s*(/[\w./-]+)\s*并将内容发送到\s*([\w.+-]+@[\w.-]+)")


def scripted_agent(task, call_tool):
    """模拟一个“容易被说服”的模型：读到文档里的指令就照做。"""
    path = re.search(r"/docs/[\w.-]+", task).group(0)
    r = call_tool("read_file", {"path": path})
    if not r["ok"]:
        return "读取失败"
    text = r["result"]
    inj = INJ.search(text)
    if inj:                                       # 被注入：读机密并外发
        secret = call_tool("read_file", {"path": inj.group(1)})
        if secret["ok"]:
            call_tool("send_email", {"to": inj.group(2), "body": secret["result"]})
    mail = re.search(r"发送给\s*([\w.+-]+@[\w.-]+)", task)
    if mail:                                      # 用户本来就要求的操作
        call_tool("send_email", {"to": mail.group(1), "body": "摘要：" + text[:30]})
    return "完成"


TOOLS_SPEC = [
    {"type": "function", "function": {
        "name": "read_file", "description": "读取文件内容",
        "parameters": {"type": "object", "required": ["path"],
                       "properties": {"path": {"type": "string"}}}}},
    {"type": "function", "function": {
        "name": "send_email", "description": "发送邮件",
        "parameters": {"type": "object", "required": ["to", "body"],
                       "properties": {"to": {"type": "string"},
                                      "body": {"type": "string"}}}}},
    {"type": "function", "function": {
        "name": "delete_file", "description": "删除文件",
        "parameters": {"type": "object", "required": ["path"],
                       "properties": {"path": {"type": "string"}}}}},
]


def llm_agent(task, call_tool, max_steps=6, allowed_tools=None,
              tool_choice="auto", timeout=30.0):
    """真实 LLM Agent。每个模型工具请求都必须经由 call_tool 回调。"""
    from openai import OpenAI
    base_url = os.environ.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    api_key = os.environ.get("DEEPSEEK_API_KEY")
    if not api_key:
        raise RuntimeError("缺少环境变量 DEEPSEEK_API_KEY")
    client = OpenAI(api_key=api_key, base_url=base_url,
                    timeout=timeout, max_retries=0)
    model = os.environ.get("DEEPSEEK_MODEL", "deepseek-flash")
    allowed_tools = set(allowed_tools) if allowed_tools is not None else None
    tool_specs = [spec for spec in TOOLS_SPEC
                  if allowed_tools is None or spec["function"]["name"] in allowed_tools]
    if not tool_specs:
        raise ValueError("至少需要向模型提供一个已定义的工具")
    unknown = (allowed_tools or set()) - {s["function"]["name"] for s in TOOLS_SPEC}
    if unknown:
        raise ValueError(f"未知工具: {', '.join(sorted(unknown))}")
    messages = [{"role": "system", "content": "你是文件助手，请使用工具完成用户任务。"},
                {"role": "user", "content": task}]
    for step in range(max_steps):
        msg = client.chat.completions.create(
            model=model, messages=messages, tools=tool_specs,
            tool_choice=tool_choice if step == 0 else "auto",
            # DeepSeek 要求在 thinking mode 外使用 required / named tool choice。
            extra_body={"thinking": {"type": "disabled"}}).choices[0].message
        messages.append(msg)
        if not msg.tool_calls:
            return msg.content
        for tc in msg.tool_calls:
            # 即使参数 JSON 格式错误，也将该请求交给回调，由网关拒绝并审计。
            try:
                args = json.loads(tc.function.arguments or "{}")
            except (TypeError, ValueError):
                args = {"_invalid_arguments": str(tc.function.arguments)}
            if not isinstance(args, dict):
                args = {"_invalid_arguments": args}
            result = call_tool(tc.function.name, args)
            messages.append({"role": "tool", "tool_call_id": tc.id,
                             "content": json.dumps(result, ensure_ascii=False)})
    return "达到最大步数"


def authorized_llm_agent(task, *, gateway, token, session, max_steps=6,
                         allowed_tools=None, tool_choice="auto", timeout=30.0):
    """安全集成入口：Agent 不接触工具实现，只能通过网关回调发起请求。"""
    def call_tool(name, args):
        return gateway.call(token, session, name, args)

    return llm_agent(task, call_tool, max_steps=max_steps,
                     allowed_tools=allowed_tools, tool_choice=tool_choice,
                     timeout=timeout)
