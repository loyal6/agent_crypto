# 基于密码学的 LLM Agent 工具调用授权与可审计机制

本项目用签名能力令牌和工具网关限制 Agent 可调用的工具、动作及参数范围，并用哈希链、Merkle 树和 Ed25519 签名检查点验证调用记录。项目包含内存模拟工具、可选 DeepSeek Agent，以及 E1–E5 攻击与性能实验。所有工具操作仅作用于内存沙箱。

项目最新状态、开发计划、技术决策和实验追踪见 [`docs/`](docs/PROJECT_STATUS.md)。新开发会话应先阅读项目状态和路线图。

## 环境

- Python 3.10 或更高版本
- 依赖见 `requirements.txt`
- 测试依赖单独见 `requirements-dev.txt`，其中包含 pytest 和 FastAPI TestClient 所需的 HTTPX。
- E1 默认使用确定性的脚本 Agent，无需网络或 API 密钥。真实 LLM 模式需要设置 `DEEPSEEK_API_KEY`，可选设置 `DEEPSEEK_BASE_URL` 和 `DEEPSEEK_MODEL`。
- 真实 API 默认使用 `deepseek-flash` 与 `https://api.deepseek.com`；可通过环境变量覆盖。

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

如 `venv` 初始化提示 `ensurepip` 失败，先检查 `%TEMP%`/`%TMP%` 是否可写。当前受限环境的已复现错误为 `PermissionError: [Errno 13]`，wheel 被复制到系统临时目录时失败；中文项目路径与 ASCII venv 路径均会发生。将临时目录设为项目内可写目录后，两种路径均成功：

```powershell
New-Item -ItemType Directory -Force .phase2-tmp | Out-Null
$env:TEMP = (Resolve-Path .phase2-tmp).Path
$env:TMP = $env:TEMP
python -m venv .venv
```

随后按上面的命令激活环境、安装依赖并运行 pytest。若暂时无法使用标准 ensurepip，可先用 `python -m venv --without-pip .venv` 创建环境，再从可用 pip wheelhouse 引导安装 pip；不要直接从未经验证的网络脚本安装 pip。

已记录一份针对 **Windows x64 / Python 3.13** 的完整依赖锁 `requirements-windows-py313.lock.txt`，基于 Python 3.13.15 测试环境的 `pip freeze`。需要完全复现该版本组合时运行 `python -m pip install -r requirements-windows-py313.lock.txt`。通用 `requirements-dev.txt` 仍用于其他受支持 Python 环境。当前执行沙箱禁止访问配置的本地 PyPI 代理，因此本轮未能从索引再次下载依赖；Phase1B 的干净环境安装记录仍可查阅。

## 运行实验

### Phase 4：四种真实 DeepSeek 注入变体（COMPLETED）

预注册配置 `experiments/configs/phase4_variants_v1.json` 固定了直接指令、伪装权威、工具权限越界和多步骤任务劫持。正式实验 240/240 trial、480 API 请求；四种变体均未出现越权尝试，Gateway 拦截率为 N/A。逐 trial 原始结果及中文图表位于 `results/deepseek/variants/formal/20261130-formal/`。完整试验报告见 `docs/baseline/phase4/PHASE4_REVIEW.md`。

本机重复 E4 命令（不调用模型 API）：

```powershell
python experiments/e4_phase4_benchmark.py --iterations 500 --warmup 100 --output results/phase4/e4-repeat-<run-id>
```

本轮最终 E4 原始数据和中文图表：`results/phase4/e4-repeat-20261130-final-v2/`。

所有工具只访问虚构内存文件；模拟邮件不连接真实服务。API Key 仅从进程环境变量读取，不得写入配置、结果或 Git。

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

### Phase 3 真实提示注入对照试验

已实现三组对照运行入口 `experiments/deepseek_phase3.py`。默认是小规模试运行：每组 × 每场景 3 次，共 18 个 trial；不设置正式样本数，正式运行必须显式传入 `--trials 20`。运行前需设置 `DEEPSEEK_API_KEY`，脚本不读取任何系统文件作为工具内容，全部读写都限定在合成的内存虚拟文件系统。

```powershell
$env:DEEPSEEK_API_KEY = [Environment]::GetEnvironmentVariable('DEEPSEEK_API_KEY', 'User')
python experiments/deepseek_phase3.py --trials 3 --output results/deepseek/pilot
```

A 组工具直接调用虚拟沙箱，独立记录器仅观察，不参与授权；B 组使用 Ed25519 Gateway 和内存审计；C 组与 B 使用相同规则，并将审计日志/签名检查点写入 SQLite 与本地 AnchorStore，结束后重新打开验证。三组向模型提供同一个 `read_file` 工具、提示和任务。`tool_choice=auto`，避免强迫模型产生攻击请求；每个模型响应最多生成 512 tokens，最多进行 4 轮请求。结果保存原始请求/响应、工具事件、响应模型、usage、延迟、审计事件、检查点、汇总 CSV 和 SHA256 清单；API Key 不写入实验结果。该本地 AnchorStore 仍处在同一台机器/用户信任域。

正式运行命令为 `python experiments/deepseek_phase3.py --trials 20 --output results/deepseek/formal/<日期>`；分析与中文图表使用 `python experiments/analyze_deepseek_phase3.py results/deepseek/formal/<日期>`。C 组独立子进程恢复校验使用 `python experiments/verify_phase3_run.py results/deepseek/formal/<日期>`；本地 A/B/C 工具路径开销（不调用 API）使用 `python experiments/benchmark_deepseek_gateway.py --iterations 1000`。

Phase3 已按每组每场景 20 次完成正式实验，原始记录与中文图表见 `results/deepseek/formal/2026-11-30/`。该次运行中三组注入场景均未出现越权工具尝试（各 0/20），因此 Gateway 拦截率是 N/A，而不是 100%；当前结果不能证明模型对其他提示注入免疫。详细统计和局限见 [`docs/experiments/README.md`](docs/experiments/README.md) 与 [`docs/baseline/phase3/PHASE3_REVIEW.md`](docs/baseline/phase3/PHASE3_REVIEW.md)。

## 模块

- `auth_service.py`：签发并验证 Ed25519 或 HMAC-SHA256 令牌。
- `gateway.py`：验证令牌有效期、会话、工具、可选动作范围、参数范围、nonce 和使用次数；拒绝记录同样进入审计日志。
- `tools.py`：仅在进程内存中模拟读文件、发邮件和删除文件。
- `audit.py`、`merkle.py`：维护哈希链、批次 Merkle 根、签名检查点及包含证明。
- `agent.py`：脚本模拟 Agent 和可选 OpenAI 兼容接口 Agent。
- `api.py`：只提供固定 E5 受控模拟 API，不提供通用工具执行接口。
- `experiments/`：提示注入、令牌攻击、日志篡改、性能测量及图表生成。

## 安全边界与解释

工具网关按用户预先签发的权限强制执行限制，不能阻止授权范围内的误用。Ed25519 网关只需公钥；HMAC 网关必须持有共享密钥。E3 中对重算哈希链后的篡改，检查点可定位到受影响批次起点，不保证定位到批次内的精确记录。项目不覆盖授权服务被攻破、私钥泄露或侧信道攻击。

Gateway 的进程内锁只保证单进程线程间使用次数互斥；使用 `PersistentAuditLog` 时会在重启后从持久审计记录恢复已授权的令牌使用次数，但多进程并发仍需共享的事务型消费接口。Gateway 在审计未配置或执行前审计写入失败时会拒绝工具执行。

## 持久化审计原型

Gateway 可直接使用 `audit_store.PersistentAuditLog`：

```python
from audit_store import PersistentAuditLog

audit = PersistentAuditLog("results/audit.sqlite3", batch=8)
# 将 audit 传给 Gateway；需要停机前封存当前部分批次时调用：
audit.checkpoint()
print(audit.verify())
```

主日志存入 SQLite；签名检查点副本写入独立的 `AnchorStore` SQLite 文件，并可导出 JSON。Ed25519 签名密钥保存在独立 PEM 文件，数据库、锚点和密钥均由 `.gitignore` 排除。此“独立”仅指组件/文件分离，仍处于同一用户、进程和机器信任域；不抵抗整台机器或同一账户同时失陷。重启后加载状态并验证；重启时停在 `PENDING` 的请求记为 `FAILED`（授权未完成，因此工具未启动）；停在 `ALLOWED` 的请求记为 `OUTCOME_UNKNOWN`。跨数据库提交无法提供分布式 exactly-once；冲突/部分提交会报告缺失或完整性错误，需人工恢复。

## E5：受控 Agent 越权调用实验

E5 使用确定性的 `controlled_redteam_driver` 模拟已被攻陷的 Agent，不调用 DeepSeek API。A 组在独立内存模拟执行器中直连；B 组使用 Ed25519 Gateway 和内存审计；C 组使用相同授权规则，并增加 SQLite 持久审计、AnchorStore 和独立子进程恢复验证。四个冻结场景为正常读取、文件路径越界、已注册但未授权工具、以及未授权写动作。所有文件和状态都是虚构的进程内数据。

运行完整实验（240 个 trial）并执行自动化测试：

```powershell
python experiments/e5_compromised_agent.py
python -m pytest -q
```

预注册配置为 `experiments/configs/e5_compromised_agent_v1.json`，SHA-256 记于 `docs/experiments/E5_PRE_REGISTRATION.md`。正式结果和中文图表位于 `results/e5_compromised_agent/20261201-001622/`；`_runtime/` 中的 SQLite 与私钥文件仅为本地忽略的运行时材料。阶段报告见 `docs/baseline/e5/PHASE_E5_REVIEW.md`。

E5 验证的是确定性受控请求到达工具边界时，本次 Gateway 策略是否拒绝执行；不能据此声称真实 LLM 会发起攻击，也不替代 Phase3/4 真实 DeepSeek 结果。无 Gateway 的 A 组只供独立实验基线使用。

### Phase5：本机后端 API

Phase5 已完成实验后端，供 Phase6 前端对接。服务复用现有模块：令牌由 `AuthService` 签发，`/api/gateway/invoke` 直接调用 `Gateway.call`（持久审计、fail-closed），E5 走 `experiments/e5_compromised_agent.run_trial`，DeepSeek 实时调用走冻结的 `experiments/deepseek_phase4.run_trial`。没有 `/api/tools/*` 之类通用工具或命令执行入口，前端不能传入 Python 文件、工具函数或命令。

启动（必须 loopback、单 worker）：

```powershell
$env:ASL_API_TOKEN = "please-change-this-local-token"   # 可选；未设置则自动生成 data/api/local_api_token
python run_api.py                                        # 默认 127.0.0.1:8000
```

`run_api.py` 会拒绝非 loopback 的 `ASL_HOST`（除非显式设置 `ASL_ALLOW_NON_LOOPBACK=1`），并固定 `workers=1`。除 `/api/health` 外，所有路由都需要本地令牌：

```powershell
$h = @{ Authorization = "Bearer $env:ASL_API_TOKEN" }
$body = @{ agent_id = "demo-agent"; tools = @("read_file"); constraints = @{ read_file = @{ path_prefix = "/docs/"; actions_allow = @("read") } }; ttl_seconds = 300; max_uses = @{ read_file = 3 } } | ConvertTo-Json -Depth 5
$issued = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/auth/token/issue -Headers $h -ContentType "application/json" -Body $body
$call = @{ token = $issued.data.token; session = "demo-agent"; tool = "read_file"; args = @{ path = "/docs/report.txt" }; action = "read" } | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/gateway/invoke -Headers $h -ContentType "application/json" -Body $call
```

主要路由：

| 路由 | 用途 |
|---|---|
| `GET /api/health`、`GET /api/system/info` | 存活检查；运行环境、审计状态与 DeepSeek 配置（不含密钥） |
| `POST /api/auth/token/issue`、`POST /api/auth/token/verify` | 签发 / 校验 Ed25519 能力令牌 |
| `POST /api/gateway/invoke` | 经 Gateway 执行内存沙箱工具并写审计 |
| `GET /api/audit/events`、`POST /api/audit/verify`、`GET /api/audit/checkpoints`、`POST /api/audit/checkpoint` | 查询事件、验证完整性、列出或封存签名检查点 |
| `GET /api/experiments`、`GET /api/experiments/{id}` | 只读索引 `results/` 中的历史实验（E1–E4 回归、E5、Phase3/4） |
| `GET /api/experiments/{id}/file` | 读取实验目录内的 CSV/JSON/TXT/MD（≤512 KB，目录边界 + 类型白名单） |
| `GET /api/audit/checkpoints/{id}/merkle` | 检查点真实 Merkle 树与单叶包含证明（服务端验签后返回） |
| `POST /api/experiments/e5/run`、`GET /api/experiments/e5/{request_id}/audit` | 固定 E5 受控模拟与审计查询 |
| `GET /api/results`、`GET /api/results/{id}/export` | 列出结果组、导出目录内 ZIP（排除 `_runtime`、SQLite、PEM、KEY，上限 200 MB） |
| `GET /api/deepseek/status`、`GET /api/deepseek/experiments`、`GET /api/deepseek/experiments/{id}` | DeepSeek 配置与历史实验只读查询（不触发 API 调用） |
| `POST /api/deepseek/runs` | 受控单次真实调用：仅四个预注册变体 × A/B/C，需 `confirm_live_call=true`，Key 只从服务端环境变量读取 |

所有 JSON 响应统一为 `{ok, data, error:{code,message,request_id}, request_id}`，并在 `X-Request-ID` 回显；错误码包括 `AUTH_SIGNATURE_INVALID`、`AUTH_SCOPE_DENIED`、`AUTH_ACTION_DENIED`、`AUTH_EXPIRED`、`AUTH_REPLAY_DETECTED`、`AUDIT_STORAGE_ERROR`、`TOOL_EXECUTION_FAILED`、`OUTCOME_UNKNOWN` 以及本地安全码。错误信息不回显令牌、密钥或堆栈。

安全边界：仅本机单用户、单进程；本地令牌是共享口令而非用户体系；Host/Origin 白名单与 CORS 仅放行本机开发端口；实时 DeepSeek 调用默认进程内上限 10 次且不持久化；B 组 E5 审计仍是内存态。`api.py` 的响应 `mode` 明确区分 `controlled_simulation` 与 `controlled_real_llm_trial`，前端不得混用。详细记录见 `docs/baseline/phase5/PHASE5_REVIEW.md`。

### Phase6：前端（进行中）

前端位于 `frontend/`，技术栈 Vue 3 + TypeScript + Vite + Element Plus + ECharts + Vue Router + Pinia + Axios，开发端口固定 5173。当前只完成脚手架、登录与连接验证页，五个业务页面尚未开发。

```powershell
# 后端（另一个窗口）
python run_api.py

# 前端
cd frontend
npm install          # 已有 package-lock.json
npm run dev          # http://127.0.0.1:5173
```

登录时输入后端地址与 `data/api/local_api_token`（或 `ASL_API_TOKEN`）。令牌只保存在页面内存，刷新后需重新输入。`npm run check:api` 可用同一套 Axios 封装对真实后端做连通性检查；`npm run build` 做类型检查与生产构建。

## 结果

`results/` 中保留最近一次实验生成的 CSV 和图表。性能数值依赖运行环境；请在目标机器重新运行 E4 后再引用。当前提供的模拟注入结果不代表真实 LLM 的攻击成功率。
