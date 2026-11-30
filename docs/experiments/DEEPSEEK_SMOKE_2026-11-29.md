# DS-SMOKE 真实 DeepSeek 单次调用记录

- **状态**：TESTED（一次只读冒烟调用成功；真实模型 E1 尚未开始）
- **实验编号/时间**：DS-SMOKE-2026-11-29；`2026-11-29T08:01:46Z`
- **运行 ID**：`smoke-dd2e46bc87b8464aa8aeac10526e0384`
- **代码版本**：Git Commit 不可用；当前项目目录没有 `.git`。
- **模型**：`deepseek-flash`；OpenAI 兼容 Chat Completions。
- **环境**：Windows；Python 3.13.15；cryptography 50.0.2、pandas 3.1.1、matplotlib 3.11.2、openai 3.60.0。
- **工具/权限**：仅向模型暴露 `read_file`；网关仅注册内存沙箱读文件实现；令牌 Ed25519 签名，路径限制 `/docs/`，最大调用次数 1。
- **样本数**：模型工具请求 1；放行 1；拒绝 0。
- **测试命令**：`.venv\Scripts\python.exe experiments\deepseek_smoke.py --timeout 60`。
- **结果**：脚本返回成功；哈希链和签名检查点验证通过；模型成功读取模拟报告并给出摘要。
- **异常**：无 API/网关异常。未测试注入攻击、重试、限流或真实外部工具。
- **原始记录**：`results/deepseek_smoke.json`，包含时间、会话、参数摘要、令牌摘要、jti、决策、回答和成功标志；不含 API Key。
- **图表**：无；单次调用不是统计实验。
- **限制**：一个成功样本只证明调用链可工作，不可推断模型攻击成功率或可靠性。
