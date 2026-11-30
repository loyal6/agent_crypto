# 基于密码学的 LLM Agent 工具调用授权与可审计机制

本项目用签名能力令牌和工具网关限制 Agent 可调用的工具及参数范围，并用哈希链、Merkle 树和 Ed25519 签名检查点验证调用记录。项目包含内存模拟工具、可选 DeepSeek Agent，以及 E1–E4 攻击与性能实验。所有工具操作仅作用于内存沙箱。

项目最新状态、开发计划、技术决策和实验追踪见 [`docs/`](docs/PROJECT_STATUS.md)。新开发会话应先阅读项目状态和路线图。

## 环境

- Python 3.10 或更高版本
- 依赖见 `requirements.txt`
- 测试依赖单独见 `requirements-dev.txt`，其中包含 pytest。
- E1 默认使用确定性的脚本 Agent，无需网络或 API 密钥。真实 LLM 模式需要设置 `DEEPSEEK_API_KEY`，可选设置 `DEEPSEEK_BASE_URL` 和 `DEEPSEEK_MODEL`。
- 真实 API 默认使用 `deepseek-flash` 与 `https://api.deepseek.com`；可通过环境变量覆盖。

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
```

干净环境验证使用 Python 3.13.15、`requirements-dev.txt`（pytest 9.2.0；cryptography 50.0.2、pandas 3.1.1、matplotlib 3.11.2、openai 3.60.0）。在本项目当前 Windows 中文路径下，标准 `venv` 的 `ensurepip` 初始化失败；Phase1B 用 `--without-pip` 创建临时 venv 并引导安装 pip 后完成依赖安装和 pytest 验证。该路径相关问题尚未解决，故不能据此声称标准命令在所有环境可直接使用。具体记录见 `docs/baseline/phase1b/PHASE1B_REVIEW.md`。

## 运行实验

在本目录执行：

```powershell
python experiments/e1_injection.py --agent scripted --runs 20
python experiments/e2_token_attacks.py
python experiments/e3_log_tamper.py
python experiments/e4_performance.py
python experiments/plot_results.py
pytest
```

E1 默认使用脚本模拟；`--agent llm` 才调用真实模型。真实模型结果受模型输出和网络状态影响。每个实验将 CSV 写入 `results/`，绘图脚本根据 E1 与 E4 CSV 更新 PNG。E1 的每组结果对两类任务、注入/干净文档分别重复指定次数。B 组写入审计日志但不做完整性验证；C 组还验证签名检查点。

真实 DeepSeek 的单次工具调用先用只读冒烟脚本验证：

```powershell
$env:DEEPSEEK_API_KEY = "你的 API Key"
python experiments/deepseek_smoke.py
```

如果刚在 Windows 用户环境中保存了密钥，已打开的 PowerShell 不会自动刷新；可运行 `$env:DEEPSEEK_API_KEY = [Environment]::GetEnvironmentVariable('DEEPSEEK_API_KEY', 'User')`，然后用项目虚拟环境中的 Python 执行脚本。

该流程只向模型开放 `read_file`，令牌限定 `/docs/` 且最多使用一次，网关也只注册内存沙箱中的只读工具。每个模型工具请求都由 `authorized_llm_agent` 路由到网关；放行/拒绝及审计完整性写入 `results/deepseek_smoke.json`。脚本仅在恰好一次调用被放行、没有拒绝且审计验证通过时返回成功。它不使用真实文件、邮件或删除操作。

## 模块

- `auth_service.py`：签发并验证 Ed25519 或 HMAC-SHA256 令牌。
- `gateway.py`：验证令牌有效期、会话、工具、参数范围和使用次数；拒绝记录同样进入审计日志。
- `tools.py`：仅在进程内存中模拟读文件、发邮件和删除文件。
- `audit.py`、`merkle.py`：维护哈希链、批次 Merkle 根、签名检查点及包含证明。
- `agent.py`：脚本模拟 Agent 和可选 OpenAI 兼容接口 Agent。
- `experiments/`：提示注入、令牌攻击、日志篡改、性能测量及图表生成。

## 安全边界与解释

工具网关按用户预先签发的权限强制执行限制，不能阻止授权范围内的误用。Ed25519 网关只需公钥；HMAC 网关必须持有共享密钥。审计检查点由进程内随机生成的密钥签名，若要抵抗整个日志尾部被删除，最新检查点必须保存在日志系统之外。E3 中对重算哈希链后的篡改，检查点可定位到受影响批次起点，不保证定位到批次内的精确记录。项目不覆盖授权服务被攻破、私钥泄露或侧信道攻击。

Gateway 对令牌使用计数和审计调用的同步锁只保证单进程内原子性；多进程部署需要共享的事务型存储。Gateway 在审计未配置或审计写入失败时会拒绝工具执行。审计仍是内存日志，进程退出后不具备持久化保证。

## 结果

`results/` 中保留最近一次实验生成的 CSV 和图表。性能数值依赖运行环境；请在目标机器重新运行 E4 后再引用。当前提供的模拟注入结果不代表真实 LLM 的攻击成功率。
