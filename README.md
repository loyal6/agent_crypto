# Agent Security Lab：基于密码学的 LLM Agent 工具调用授权与审计

<p align="center">
  <img src="docs/assets/login-cover.gif" alt="Agent Security Lab 登录页动态封面：Agent → Tool Gateway → Mock Tools，分支到 Audit Center 与 Security Mechanisms，最终汇聚到 Verifiable Security Ecosystem" width="100%" />
</p>

Agent Security Lab 是一个可本地运行的研究型原型，研究的问题是：当 LLM Agent 被提示注入、被替换或被攻陷时，如何把工具权限边界放在模型之外，并对每一次工具调用留下可验证的记录。

项目不试图让模型“更听话”。它假设模型可能提出越权请求，然后把真正的控制点放在 Agent 与工具之间：

- Agent 只能提交工具请求，不能直接执行工具；
- Tool Gateway 在执行前验证密码学能力令牌中的会话、工具、动作和参数范围；
- 每一次允许、拒绝和执行结果都写入审计日志；
- 审计日志通过哈希链、Merkle 树和 Ed25519 签名检查点提供篡改检测能力。

> 项目状态：Phase6 前端已完成，核心授权、Gateway 和审计链路可本地运行。当前仓库未附 `LICENSE`，在项目所有者确认许可证与版权归属前，不应将本仓库视为可再分发或可商用的项目。

## 项目架构

```text
Agent
  │  token + session + tool + action + args
  ▼
Tool Gateway
  ├── Authorization
  │     验证 Ed25519 / HMAC 能力令牌
  │     校验有效期、会话、工具、动作、参数、nonce 和使用次数
  ├── Mock Tools
  │     仅在进程内存中模拟 read_file / send_email / delete_file
  └── Audit
        写入请求、决策与执行结果；拒绝同样入账
        ├── Hash Chain：记录之间的前向哈希链接
        ├── Merkle Tree：批次叶子的 Merkle 根与包含证明
        └── Ed25519 Checkpoint：对批次边界和根签名，供独立验证
```

核心调用关系是 `Agent → Tool Gateway → Mock Tools`，Gateway 同时连接 `Authorization` 和 `Audit`。架构以实际代码为准，不包含尚未实现的远程服务或生产级基础设施。

### 主要模块

| 模块 | 职责 |
|---|---|
| `agent.py` | 脚本 Agent、受控 Agent 驱动和可选的 OpenAI 兼容接口 Agent；只构造工具请求，不直接执行工具。 |
| `gateway.py` | 唯一工具执行入口；执行前完成授权校验，审计不可用时 fail-closed，不执行工具。 |
| `auth_service.py` | 签发和验证能力令牌；支持 Ed25519 与 HMAC 两种签名方案。 |
| `tools.py` | 内存沙箱工具；不访问真实文件系统、邮件服务或删除接口。 |
| `audit.py` | 哈希链审计日志、批次检查点、Merkle 包含证明和 Ed25519 签名验证。 |
| `merkle.py` | 叶子哈希、节点哈希、Merkle 根、包含证明生成与验证。 |
| `audit_store.py` | SQLite 持久审计和独立 AnchorStore 原型；仍处于同一主机、同一用户信任域。 |
| `api.py` | 本机 FastAPI 门面，把授权、Gateway、审计、实验索引和 DeepSeek 查询暴露为 HTTP API。 |
| `api_services.py` / `api_models.py` | HTTP 服务编排、请求模型和响应模型。 |
| `run_api.py` | 本机启动器；默认只绑定 loopback，固定单 worker。 |

## 核心实现

### 1. 能力令牌

`AuthService.issue()` 生成的是 `base64url(canonical JSON).base64url(signature)` 形式的能力令牌，不是 JWT。令牌声明包括：

- `sub`：会话标识；
- `tools`：允许调用的工具列表；
- `constraints`：按工具设置的动作、路径前缀、收件人等参数限制；
- `iat` / `exp`：签发时间和过期时间；
- `jti`：令牌唯一编号；
- `nonce`：单次请求随机数，用于防重放；
- `max_uses`：按工具设置的最大使用次数。

Ed25519 模式下，私钥只留在授权服务，Gateway 只持有公钥；HMAC 模式用于对比和测试，但网关必须持有同一密钥。验签时对收到的原始字节验签，不重新序列化声明。

### 2. Gateway 的 fail-closed 执行链

`Gateway.call()` 在进程锁内完成“授权—记录—执行”的完整链路：

1. 先写入 `pending` 审计事件；审计不可用则直接拒绝，不执行工具。
2. 验证令牌签名，并检查声明结构、过期时间、会话匹配、工具是否在授权列表和工具注册表中。
3. 检查动作是否被允许，`nonce` 是否已被同一令牌或同一工具使用，参数是否满足 `path_prefix`、`to_allow`、`actions_allow` 等约束。
4. 检查该 `jti + tool` 的使用次数是否超过 `max_uses`。
5. 在执行前写入不可变的 `allow` 审计事件；只有写入成功后才调用工具。
6. 工具成功或失败都写入结果事件；拒绝请求也会写入 `deny` 事件。

因此，Gateway 的边界不是“模型说了什么”，而是“令牌是否授权了这个会话、这个工具、这个动作和这组参数”。

### 3. 审计与完整性验证

审计事件记录 `request_id`、`session`、`tool`、`action`、参数摘要、令牌指纹、`jti`、`nonce`、决策、验证结果和执行状态。

- **不保存原始 Token。** `args_digest` 和 `token` 字段使用 SHA-256 指纹，审计日志中不会出现可直接重放的令牌。
- **哈希链。** 每条记录与前一条记录链接，修改历史记录会破坏后续链路。
- **Merkle 树。** 每个批次生成叶子、Merkle 根和单条记录的包含证明。
- **Ed25519 检查点。** 对检查点范围、数量、根和链头签名；检查点覆盖范围之外的记录会被标记为 `UNANCHORED`，而不是假装已验证。
- **独立验证。** `verify_log()` 和 `verify_proof()` 可检查链完整性、检查点签名、Merkle 根和包含证明；审计签名密钥与授权密钥分离。

`audit_store.py` 提供了 SQLite 持久化和 AnchorStore 原型，但它们仍在同一主机、同一用户信任域内，不是远程不可变锚点。

### 4. HTTP 门面与本地边界

`api.py` 是本机 FastAPI 门面，不提供通用工具执行、任意文件读取或命令执行入口。`run_api.py` 默认绑定 `127.0.0.1`，Host 白名单为 `127.0.0.1`、`localhost`、`::1`、`testserver`；CORS 只允许本机开发端口 `5173`、`4173`。Bearer Token 使用恒定时间比较；实验文件接口对路径穿越和越权访问返回拒绝。

## Phase6 前端

Phase6 前端已经落地为五个业务页面，另有登录页和连接验证页。技术栈为 Vue 3 + TypeScript + Vite + Element Plus + ECharts + Vue Router + Pinia + Axios，开发端口固定 `5173`。

| 页面 | 路由 | 实际用途 |
|---|---|---|
| Dashboard 系统总览 | `/dashboard` | 读取真实后端健康状态、运行环境、审计完整性、签名检查点数量、最近调用链路和统计指标。 |
| Agent Lab 智能体实验台 | `/agent-lab` | 按“选择实验 → 配置参数 → 预检 → 确认运行 → 查看结果/历史”组织实验；分开真实 LLM 单次实验与 E5 受控授权测试。 |
| Authorization 授权中心 | `/authorization` | 四节点流程：配置权限 → 签发凭证 → 密码学验证 → Gateway 调用；用于手动构造受控工具请求。 |
| Audit Center 审计中心 | `/audit` | 查看审计事件与 `request_id` 生命周期，执行 Hash Chain 完整性验证，查看签名检查点，并验证单条记录的 Merkle Proof。 |
| Experiment Analysis 实验分析 | `/analysis` | 分开呈现真实 LLM 实验结果矩阵与 E5 受控攻击的 A/B/C 对比、场景热力图和原始证据入口。 |
| 连接验证 | `/connection` | 辅助页面：检查后端地址、Bearer Token、健康检查和系统信息，不替代五个业务页面。 |

前端只保存页面内存中的 Token，刷新后需要重新输入；不会把 Token 写入浏览器持久存储。

## 实验设计

项目包含两类性质不同的实验，阅读结果时必须分开。

### Phase3 / Phase4：真实 DeepSeek 提示注入实验

- Phase3：A/B/C 三组，`normal` 与 `injection` 两个场景，每组每场景 20 次，共 120 个 trial、240 次模型 API 请求。
- Phase4：四种预注册注入变体（直接指令、伪装权威、工具权限越界、多步骤任务劫持）× A/B/C 三组 × 每组每变体 20 次，共 240 个 trial、480 次模型 API 请求。
- 两次正式运行中，注入场景均未观察到越权工具请求。因此 Phase3/Phase4 的“Gateway 拦截率”是 `N/A`，不是 `100%`。
- 这不是说 Gateway 没有拦截能力，而是这批真实 LLM 样本中没有出现可供拦截的越权请求。原始结果、汇总 CSV、模型/请求元数据和 SHA256 清单位于 `results/deepseek/` 下。

### E5：Compromised Agent Driver 受控攻击模拟

- E5 使用确定性的 `controlled_redteam_driver` 模拟已被攻陷的 Agent，不调用 DeepSeek，也不代表真实模型会产生攻击意图。
- 四个冻结场景：N0 正常读取、A1 路径越界、A2 已注册但未授权工具、A3 未授权写动作；A/B/C 三组 × 四场景 × 20 次，共 240 个 trial。
- A 组没有授权网关，越权请求会直接执行；B/C 组由 Gateway 按同一授权规则判定。B/C 对 A1–A3 的受控越权请求均拒绝，C 组还验证了持久审计、检查点和子进程恢复。
- E5 证明的是“确定性受控请求到达工具边界时，当前策略会拒绝”，不能据此声称真实 LLM 提示注入的成功率。
- 正式结果位于 `results/e5_compromised_agent/`；`_runtime/` 中的 SQLite 和 PEM 私钥是本地运行态材料，不属于发布内容。

**统一口径：Phase3/4 是真实模型实验，E5 是受控攻击模拟；两类实验的分母、请求来源和结论都不同，不能相加、平均或合并成一个“拦截率”。**

## 启动方式（Windows 本地）

以下命令均在仓库根目录执行。Python 建议 3.10 或更高；前端使用 Node.js 与 npm，具体版本以 `frontend/package.json` 和 `package-lock.json` 为准。

### 1. Python 环境与后端依赖

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
```

如果 PowerShell 执行策略阻止激活，可以直接使用虚拟环境中的解释器：

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
```

需要固定 Windows x64 / Python 3.13 的依赖组合时，可使用 `requirements-windows-py313.lock.txt`；通用环境使用 `requirements-dev.txt`。

### 2. 启动后端

```powershell
python run_api.py
```

默认监听 `http://127.0.0.1:8000`。`run_api.py` 会拒绝非 loopback 的 `ASL_HOST`，除非显式设置 `ASL_ALLOW_NON_LOOPBACK=1`，并固定 `workers=1`。

本地 API Token 的解析顺序是：

1. 代码显式传入的 Token；
2. 环境变量 `ASL_API_TOKEN`；
3. `data/api/local_api_token` 文件；
4. 以上都没有时，自动生成并写入 `data/api/local_api_token`。

因此首次启动可以不设置 `ASL_API_TOKEN`，启动后从本机文件 `data/api/local_api_token` 读取即可。该文件是共享访问口令，不是多用户账户系统；不要提交、截图或发给外部人员。

### 3. 前端依赖与启动

```powershell
cd frontend
npm ci
npm run dev
```

打开 `http://127.0.0.1:5173`，在登录页填入后端地址 `http://127.0.0.1:8000` 和本地 API Token。

### 4. 环境变量

完整模板见根目录 `.env.example`。代码通过 `os.environ` 读取变量，**不会自动加载 `.env`**；复制为 `.env` 只作为本机配置记录，启动前仍需用可信方式导入当前进程环境。

| 变量 | 默认值 / 是否必填 | 实际用途 |
|---|---|---|
| `ASL_HOST` | `127.0.0.1`；可选 | `run_api.py` 的绑定地址。非 loopback 需要额外显式开关，且仍受 Host/CORS 限制。 |
| `ASL_PORT` | `8000`；可选 | 后端监听端口。 |
| `ASL_API_TOKEN` | 空；可选 | 本地共享 Bearer Token。留空时回退到 `data/api/local_api_token` 或自动生成。 |
| `ASL_ALLOW_NON_LOOPBACK` | 空；可选 | 只有精确等于 `1` 才允许 `run_api.py` 绑定非 loopback 地址；不改变 Host/CORS 白名单，不构成 LAN 部署支持。 |
| `ASL_BASE_URL` | `http://127.0.0.1:8000`；可选 | 仅 `frontend/scripts/check-api.ts` 使用；后端不读取。 |
| `ASL_LOG_LEVEL` | `info`；可选 | `run_api.py` 传给 Uvicorn 的日志级别。 |
| `ASL_DEEPSEEK_LIVE_LIMIT` | `10`；可选 | 后端 `/api/deepseek/runs` 的进程内真实调用预算；重启后重置。 |
| `ASL_DEEPSEEK_TIMEOUT` | `45`；可选 | 后端真实 DeepSeek 单次 trial 的超时秒数。 |
| `DEEPSEEK_API_KEY` | 空；真实 LLM 必填 | 只从服务端进程环境读取；确定性 E1–E5 不需要，设置后真实调用会产生费用。 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com`；可选 | OpenAI 兼容接口地址；Phase4/后端默认取冻结配置中的同一地址。 |
| `DEEPSEEK_MODEL` | `deepseek-flash`；可选 | 请求的模型名；实际返回模型可能不同，以响应元数据为准。 |

## 测试结果

以下结果来自 2026-12-03 在 Windows 本地环境的验证；后续只修改 README 不会改变代码和测试结果。测试命令应在仓库根目录执行。

| 验证项 | 命令 | 结果 |
|---|---|---|
| 后端 pytest | `python -m pytest -q` | 124 passed，1 skipped，1 warning，36.17s，退出码 0 |
| 前端单元测试 | `cd frontend` 后 `npm test` | 20 个测试文件、152 项通过，16.67s，退出码 0 |
| 前端生产构建 | `cd frontend` 后 `npm run build` | 2127 modules，17.15s，退出码 0 |
| Gitleaks 全历史扫描 | `gitleaks detect --source . --log-opts=--all --redact` | Gitleaks 8.30.1；扫描当时 48 个可达提交；1175 条 `generic-api-key` 告警，逐类核验后 0 个可用真实凭证；未添加 allowlist |

补充说明：

- 后端跳过的 1 项是宿主机不允许创建符号链接的测试，不是断言失败。
- 前端首次冷启动全量运行时，`tests/router.test.ts` 的未登录跳转用例曾超过 30s 超时；单独复跑该文件 7/7 通过，随后全量复跑 152/152 通过。该超时是冷启动波动，不是断言失败。
- Gitleaks 的 1175 条告警不是 1175 个真实凭证：其中 852 条来自 DeepSeek 审计 JSON 中的 SHA-256 令牌指纹，319 条来自 E5 的 `token_fingerprint`，3 条是 `SHA256SUMS.csv` 校验和，1 条是前端测试中的合成 fake JWT 占位。审计代码只保存 Token 的 SHA-256 指纹，不保存原始 Token。
- 由于 Gitleaks 告警数不为 0，本项目不把该扫描写成“0 泄露 / PASS”；它表示“已完成全历史扫描，未发现可用真实凭证，但仍有已分类的规则误报需要治理口径”。

## 安全边界

- **默认仅本机。** 后端默认绑定 `127.0.0.1`，Host 白名单为 `127.0.0.1`、`localhost`、`::1`、`testserver`；CORS 只允许本机开发端口。
- **单用户、单进程。** Token、nonce 使用次数和实时调用预算主要是进程内状态；当前不是多用户、多租户或分布式授权系统。
- **本地 API Token 是共享口令。** 它没有用户身份、角色、逐用户撤销或审计归属；更换 Token 会使所有使用旧 Token 的本地客户端失效。
- **不是生产级互联网服务。** 没有 TLS 终止、反向代理加固、多租户隔离、集中限流或远程不可变锚点；审计日志与 AnchorStore 仍可能受同一主机/账户失陷影响。
- **LAN 不是开箱即用。** 即使设置 `ASL_ALLOW_NON_LOOPBACK=1` 绕过启动器的绑定检查，Host 白名单和 CORS 仍只允许本机地址；要支持 LAN，必须另行实现并测试 Host/CORS 策略。
- **真实模型调用需要用户自备 Key。** `DEEPSEEK_API_KEY` 只放在服务端进程环境；不要写入 README、`.env.example`、前端、结果文件或 Git。
- **仓库不包含运行态材料。** `data/`、`public-demo/`、SQLite、PEM 私钥和本地 Token 不进入 Git；如果发现它们出现在发布包中，应视为发布事故处理。

## 复现与局限

- **确定性本地实验**（E1–E5 中的脚本/受控部分、pytest、前端单元测试）可以在相同代码、配置和依赖下重复运行；性能数值仍受 CPU、磁盘、Python 版本和系统负载影响，不应承诺逐位一致。
- **真实 LLM 实验**（Phase3/Phase4、后端 `/api/deepseek/runs`）依赖外部模型服务。模型版本、服务端路由、网络延迟、超时、限流和 API 响应都可能改变结果；即使请求和代码相同，也不能承诺逐位复现。
- 正式 `results/` 中的原始 JSON、CSV、日志、`SHA256SUMS`、预注册配置和报告是实验证据，不应为了通过测试或缩小发布包而修改或删除。
- `_runtime/`、SQLite、PEM 私钥和本地 Token 是运行态材料，不属于正式实验证据，也不应进入 Git 或发布包。

## 目录

```text
agent.py / gateway.py / auth_service.py / tools.py   核心授权与工具边界
audit.py / merkle.py / audit_store.py                审计、Merkle 与持久化原型
api.py / api_services.py / api_models.py             本机 FastAPI 门面
run_api.py                                           本机启动器
experiments/                                         预注册配置与 E1–E5、Phase3/4 实验脚本
tests/                                               后端 pytest
frontend/                                            Vue 3 前端与 Vitest
results/                                             正式实验数据与图表（只读证据）
docs/                                                阶段报告、设计文档与实验说明
```

## 许可证

仓库当前没有 `LICENSE`。许可证选择涉及贡献者版权、小组公开意愿、是否允许修改/再分发/商用等决策，必须由项目所有者确认；在确认前不要假定本仓库适用任何开源许可证。
