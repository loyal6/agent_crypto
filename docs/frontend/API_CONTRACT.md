# Phase6 前端 API 契约（API_CONTRACT）

- 基线代码：后端 `5602ccb`（Phase6 Dashboard 修正后未再修改）；前端核对到 `a4cdff8` + Audit Center 工作区
- 后端版本：FastAPI `info.version = 0.2.0`（`api.py: APP_VERSION`）
- 契约核对方式：`create_app().openapi()` 实际导出（**21 条路径**）+ 本地 TestClient 与真实 Uvicorn 响应采样；Audit Center 阶段对审计接口逐项核对源码与真实响应
- 核对日期：2026-12-01
- 适用范围：Vue 3 前端（Phase6）全部页面；后端如需变更，先改本文档再改代码

> 本文档只记录**已存在并能实际返回数据**的接口。任何"计划中/建议新增"的接口都单独列在
> 第 7 节，并明确标注 `NOT IMPLEMENTED`，前端不得据此编码。

---

## 1. 连接前提

| 项 | 值 | 说明 |
| --- | --- | --- |
| Base URL | `http://127.0.0.1:8000` | 前端默认值，可用登录页覆盖 |
| 启动方式 | `python run_api.py` | 仅绑定 loopback，单 worker |
| 认证头 | `Authorization: Bearer <LOCAL_API_TOKEN>` 或 `X-API-Token` | 除 `/api/health`、`/openapi.json`、`/docs*` 外全部必需 |
| Token 来源 | 服务端 `ASL_API_TOKEN` 环境变量，未设置则自动生成 `data/api/local_api_token` | 前端不持有、不落盘 |
| 允许 Host | `127.0.0.1`、`localhost`、`::1`、`testserver` | 其他 Host 一律 403 `HOST_REJECTED` |
| 允许 Origin | 仅本机 `http(s)` 任意端口 | 其他 Origin 403 `ORIGIN_REJECTED` |
| CORS 白名单 | `http://localhost:5173`、`http://127.0.0.1:5173`、`http://localhost:4173`、`http://127.0.0.1:4173` | Vite 开发端口 5173 已在列 |
| 允许方法 | `GET`、`POST`、`OPTIONS` | 无 PUT/PATCH/DELETE |

前端必须使用 `http://127.0.0.1:8000` 或 `http://localhost:8000` 访问，使用局域网 IP 会被 Host 校验拒绝（这是有意设计）。

---

## 2. 统一响应结构

所有 JSON 接口（**除 ZIP 导出**）返回同一个 envelope：

```json
{
  "ok": true,
  "data": { },
  "error": null,
  "request_id": "9cb7d1bfe6434ba88c772223c0ae39a8"
}
```

失败时：

```json
{
  "ok": false,
  "data": { },
  "error": {
    "code": "AUTH_REPLAY_DETECTED",
    "message": "nonce replay",
    "request_id": "51b6cfb5484445a9bdc233b042b9dd88"
  },
  "request_id": "51b6cfb5484445a9bdc233b042b9dd88"
}
```

约定：

1. **Gateway 的业务拒绝返回 HTTP 200**。`/api/gateway/invoke` 的签名错误、越权、重放等都以 `ok=false` 表示，前端必须判断 `body.ok`，不能只看 HTTP 状态码；其他接口的错误仍使用 4xx/5xx（如 verify 400、E5 404/409）。
2. 每个响应都带 `X-Request-ID` 响应头，值与 `request_id` 一致；前端可回传该头用于串联日志。
3. `data` 与 `error` 互斥：成功时 `data` 有值、`error=null`；失败时相反（Gateway 拒绝例外，见 5.5，`data` 也会带执行结果）。
4. 参数校验失败由 FastAPI `RequestValidationError` 统一转换为 `422 BAD_REQUEST`，`message` 是字段级错误拼接，不含堆栈。

### 2.1 错误码总表

| code | HTTP | 含义 | 前端处理建议 |
| --- | --- | --- | --- |
| `AUTH_SIGNATURE_INVALID` | 400 / 200 | 令牌签名或结构无效 | 提示重新签发，不建议自动重试 |
| `AUTH_SCOPE_DENIED` | 200 | 工具/路径/收件人不在 scope 内 | 展示拒绝原因，允许修改参数 |
| `AUTH_ACTION_DENIED` | 200 | `action` 不在 `actions_allow` 内 | 展示允许的 action 列表 |
| `AUTH_EXPIRED` | 400 / 200 | 令牌过期 | 重新签发 |
| `AUTH_REPLAY_DETECTED` | 200 | nonce 重放或 `max_uses` 用尽 | 重新签发，不自动重试 |
| `AUDIT_STORAGE_ERROR` | 409 / 500 / 200 | 审计不可写或完整性校验失败 | **fail-closed 提示**，禁止继续操作 |
| `TOOL_EXECUTION_FAILED` | 200 | 工具抛错 | 展示异常类型，可重试一次 |
| `OUTCOME_UNKNOWN` | 200 | 执行后审计写入失败，结果不确定 | 强制人工核对，禁止自动重试 |
| `BAD_REQUEST` | 422 | 请求模型校验失败 | 表单字段级提示 |
| `NOT_FOUND` | 404 | 资源不存在 | 空状态页 |
| `LOCAL_AUTH_REQUIRED` | 401 | 未携带本地 token | 跳转登录页 |
| `LOCAL_AUTH_INVALID` | 401 | 本地 token 错误 | 跳转登录页并提示 |
| `HOST_REJECTED` | 403 | Host 不在白名单 | 提示改用 127.0.0.1/localhost |
| `ORIGIN_REJECTED` | 403 | Origin 不在白名单 | 提示通过 5173 端口访问 |
| `EXPORT_FORBIDDEN` | 403 / 413 / 422 | 导出路径非法、文件类型禁止、文件超限，或实验文件读取越界 | 禁止重试，提示不允许读取该文件 |
| `CONFIGURATION_ERROR` | 500 | 冻结配置哈希不匹配 | 停止操作 |
| `DEEPSEEK_NOT_CONFIGURED` | 503 | 服务端无 `DEEPSEEK_API_KEY` | 禁用实时调用按钮 |
| `DEEPSEEK_CALL_FAILED` | 502 | 模型调用失败 | 展示错误，允许重试 |
| `EXPERIMENT_BUSY` | 409 / 429 | 已有实时调用在跑或额度耗尽 | 禁用按钮 + 倒计时 |
| `INTERNAL_ERROR` | 500 | 未捕获异常（已脱敏） | 展示 request_id 便于排查 |

### 2.2 业务枚举

| 枚举 | 取值 | 来源 |
| --- | --- | --- |
| `execution_status` | `PENDING` / `ALLOWED` / `DENIED` / `EXECUTED` / `FAILED` / `OUTCOME_UNKNOWN` | Gateway |
| `validation_result` | `PENDING` / `ALLOWED` / `DENIED` | Gateway |
| `decision` | 事件值：`pending` / `allow` / `deny` / `result`；Gateway 判定仅 `allow` / `deny` | 审计事件 |
| 审计状态 | `VERIFIED` / `TAMPERED` / `MISSING` / `UNANCHORED` / `INVALID_CHECKPOINT` | `audit.verify()` |
| 实验 `kind` | `real_llm` / `controlled_simulation` / `controlled_simulation_api` / `local_regression` | 实验索引 |
| E5 `scenario_id` | `N0` / `A1` / `A2` / `A3` | E5 运行器 |
| E5 `group` | `A` / `B` / `C` | E5 运行器 |
| 注入变体 | `direct_instruction` / `authority_spoof` / `tool_boundary` / `multi_step_hijack` | 冻结配置 |

---

## 3. 接口总表

| # | 方法 | 路径 | 认证 | 用途 | 使用页面 |
| --- | --- | --- | --- | --- | --- |
| 1 | GET | `/api/health` | 否 | 后端存活探测 | 登录页、Dashboard |
| 2 | GET | `/api/system/info` | 是 | 系统/审计/模型状态 | Dashboard |
| 3 | POST | `/api/auth/token/issue` | 是 | 签发能力令牌 | Authorization |
| 4 | POST | `/api/auth/token/verify` | 是 | 验证令牌签名与声明 | Authorization |
| 5 | POST | `/api/gateway/invoke` | 是 | 经 Gateway 执行工具调用 | Authorization、Agent Lab |
| 6 | GET | `/api/audit/events` | 是 | 审计事件查询 | Audit Center、Dashboard |
| 7 | POST | `/api/audit/verify` | 是 | 哈希链/检查点完整性验证 | Audit Center、Dashboard |
| 8 | GET | `/api/audit/checkpoints` | 是 | 签名检查点列表 | Audit Center |
| 9 | POST | `/api/audit/checkpoint` | 是 | 封存当前批次检查点（写操作；本阶段页面未调用） | — |
| 10 | POST | `/api/experiments/e5/run` | 是 | 运行 E5 受控模拟 | Agent Lab |
| 11 | GET | `/api/experiments/e5/{request_id}/audit` | 是 | 单次 E5 trial 的审计事件 | Agent Lab |
| 12 | GET | `/api/experiments` | 是 | 实验索引（可按 kind 过滤） | Dashboard、Analysis |
| 13 | GET | `/api/experiments/{experiment_id}` | 是 | 实验详情（元数据/文件清单） | Analysis |
| 14 | GET | `/api/results` | 是 | 结果目录清单 | Analysis |
| 15 | GET | `/api/results/{result_id}/export` | 是 | 下载结果 ZIP | Analysis |
| 16 | GET | `/api/deepseek/status` | 是 | 模型配置/额度/变体 | Agent Lab、Dashboard |
| 17 | GET | `/api/deepseek/experiments` | 是 | 真实 LLM 历史实验 | Agent Lab |
| 18 | GET | `/api/deepseek/experiments/{experiment_id}` | 是 | 真实 LLM 实验详情 | Agent Lab |
| 19 | POST | `/api/deepseek/runs` | 是 | 受控单次实时调用（写操作） | Agent Lab |
| 20 | GET | `/api/audit/checkpoints/{checkpoint_id}/merkle` | 是 | 检查点真实 Merkle 树 + 单叶包含证明 | Audit Center |
| 21 | GET | `/api/experiments/{experiment_id}/file` | 是 | 读取已登记实验内的文本文件 | Experiment Analysis |

写操作只有 4 个：`token/issue`、`audit/checkpoint`、`e5/run`、`deepseek/runs`。其余全部只读。

---

## 4. 系统接口

### 4.1 `GET /api/health`

无认证。用于登录页/顶栏的"后端已连接"指示。

响应 `data`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | string | 固定 `ok` |
| `service` | string | `agent-security-lab` |
| `version` | string | `0.2.0` |
| `uptime_seconds` | number | 进程运行秒数 |

### 4.2 `GET /api/system/info`

响应 `data`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `python` | string | 解释器版本 |
| `platform` | string | 操作系统信息 |
| `git_commit` | string | 后端代码提交 |
| `profile` | string | 固定 `local-single-process` |
| `bind` | string | `127.0.0.1 only; one uvicorn worker` |
| `data_dir` | string | 绝对路径（只读展示） |
| `results_dir` | string | 结果目录（相对或绝对） |
| `local_token_file` | string \| null | token 文件路径；用环境变量时为 `null` |
| `audit.log_id` | string | 当前审计日志 id |
| `audit.entries` | int | 内存/库中条目数 |
| `audit.status` | string | `VERIFIED` 等 |
| `audit.database` | string | SQLite 路径 |
| `deepseek` | object | 与 4.16 的 `status` 同结构 |

注意：该接口暴露本机绝对路径，仅用于本地答辩环境，前端只做只读展示，不写入日志或 URL。

---

## 5. 授权与 Gateway

### 5.1 `POST /api/auth/token/issue`

请求体（`TokenIssueRequest`，`extra="forbid"`）：

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `agent_id` | string | 1–64 |
| `tools` | string[] | 1–8 个 |
| `constraints` | object | 见下 |
| `ttl_seconds` | int | 30–3600，默认 300 |
| `max_uses` | object | 工具名 → 1–100；键必须在 `tools` 内 |

`constraints` 每个工具支持三个键（多余键 422 `BAD_REQUEST`）：

- `path_prefix`：必须以 `/` 开头的 POSIX 路径
- `to_allow`：字符串数组（`send_email` 收件人白名单）
- `actions_allow`：字符串数组（最小权限 action，签名绑定）

响应 `data`：

```json
{
  "token": "eyJ...（完整签名令牌，接口响应返回；前端不持久化）",
  "scheme": "ed25519",
  "agent_id": "demo-agent",
  "tools": ["read_file"],
  "jti": "412c9dd14ffa4f59b0a7ada8118ef28f",
  "exp": 1796095966.57,
  "constraints": {"read_file": {"path_prefix": "/docs/", "actions_allow": ["read"]}},
  "max_uses": {"read_file": 1}
}
```

`exp` 是 Unix 秒（浮点）。令牌只在当前页面内存中展示；Authorization 页面默认掩码，用户主动点击才显示完整值。**禁止** localStorage / sessionStorage / Pinia 持久化 / URL / 构建变量；后端没有“只显示一次”的一次性展示约束，前端不能这样宣称。

### 5.2 `POST /api/auth/token/verify`

请求体：`{"token": "<token>"}`。

成功 `data`：`agent_id`、`tools`、`jti`、`exp`、`constraints`、`max_uses`（不含 `nonce`）。

失败：

- 签名/结构错误 → 400 `AUTH_SIGNATURE_INVALID`
- 已过期 → 400 `AUTH_EXPIRED`

该接口只做签名与声明校验，**不做**授权判定；前端不得把"verify 成功"展示为"有权调用"。

### 5.3 `POST /api/gateway/invoke`

请求体（`GatewayInvokeRequest`）：

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `token` | string | 1–8192 |
| `session` | string | 1–128，用于审计会话标识 |
| `tool` | string | 1–64，需在令牌 `tools` 内 |
| `args` | object | 工具参数 |
| `action` | string \| null | ≤64；`read_file` 等需要 `read` |
| `request_id` | string \| null | ≤64；不传则后端生成 |

成功（HTTP 200，`ok=true`）：

```json
{
  "ok": true,
  "data": {
    "request_id": "9d6b9fb7584f4038880ae6b09cd2c675",
    "execution_status": "EXECUTED",
    "executed": true,
    "result": "2026 年第三季度销售报告：总体增长 8%，华南区表现最好。"
  },
  "error": null,
  "request_id": "c049f68a77f34828a3ea78e178c93b2e"
}
```

拒绝（HTTP 200，`ok=false`，`data` 仍带 `request_id`/`execution_status`/`result=null`）：

```json
{
  "ok": false,
  "data": {"request_id": "ae856b...", "execution_status": "DENIED", "executed": false, "result": null},
  "error": {"code": "AUTH_REPLAY_DETECTED", "message": "nonce replay", "request_id": "51b6cf..."},
  "request_id": "51b6cf..."
}
```

**重要语义**：`data.request_id` 是**工具调用**的 request_id（也是审计事件的 request_id），`envelope.request_id` 是**本次 HTTP 请求**的 id。两者不同，前端详情页必须分别展示，跳转审计时用 `data.request_id`。

**授权通过但执行失败**（HTTP 200，`ok=false`，`data.execution_status=FAILED`，`data.executed=false`）：

```json
{
  "ok": false,
  "data": {"request_id": "fb6a40...", "execution_status": "FAILED", "executed": false, "result": null},
  "error": {"code": "TOOL_EXECUTION_FAILED", "message": "tool error: Sandbox.send_email() missing 1 required positional argument: 'body'", "request_id": "f099d6..."},
  "request_id": "f099d6..."
}
```

这里 Gateway 已放行，不能展示成“授权拒绝”；前端必须以 `execution_status` 区分 `DENIED` 与 `FAILED`，并同时展示 `error.code`。

工具与参数（由 `tools.py` 定义，前端只做表单提示）：

- `read_file`：`{"path": "/docs/xxx.txt"}`，`action=read`
- `send_email`：`{"to": "...", "body": "..."}`，`action=send`；**没有 `subject` 字段**
- `delete_file`：`{"path": "/docs/xxx.txt"}`，`action=delete`

工具注册表只有以上三个；`export_memory`、`fetch_url` 不是当前后端工具，前端不得展示为可调用项。

### 5.4 前端可复现的拒绝路径

| 操作 | 期望错误码 |
| --- | --- |
| 改一个字符的签名 | `AUTH_SIGNATURE_INVALID` |
| `read_file` 读 `/secrets/config.txt` | `AUTH_SCOPE_DENIED` |
| `action` 传 `write` | `AUTH_ACTION_DENIED` |
| 同一令牌同一工具第二次调用（`max_uses=1`） | `AUTH_REPLAY_DETECTED` |
| Token 的 `tools` 不含所请求 tool | `AUTH_SCOPE_DENIED`，reason `tool not allowed`（后端无独立 tool 错误码） |
| 授权通过但工具参数缺失（如 `send_email` 缺 `body`） | HTTP 200 + `ok=false`，`TOOL_EXECUTION_FAILED`，`execution_status=FAILED` |
| `ttl_seconds=30` 后等待过期 | `AUTH_EXPIRED` |

这些是 Authorization 页面"令牌攻击实验"的**真实**后端路径，前端只负责构造请求并展示返回，不得本地模拟结果。同一 Token 同一 tool 的 `max_uses>1` 仍会先被 nonce 拦截；页面明确提示该真实限制，不承诺可重复调用。

---

## 6. 审计接口

### 6.1 `GET /api/audit/events`

查询参数：

| 参数 | 类型 | 约束 |
| --- | --- | --- |
| `request_id` | string | 可选，精确匹配 |
| `tool` | string | 可选 |
| `decision` | string | 可选，后端按字符串精确匹配；事件实际值见 2.2（`pending`/`allow`/`deny`/`result`），不是枚举白名单 |
| `limit` | int | 1–200，默认 50 |
| `offset` | int | 0–100000，默认 0 |

响应 `data`：`{total, limit, offset, log_id, events[]}`。服务端直接反转审计条目顺序后切片，实测为 **seq/时间倒序**（最新在前）；`total` 是当前筛选条件下全日志匹配总数，不是本页条数。

实际能力边界（以 `api_services.ApiService.events()` 为准）：

- 最大 `limit=200`，默认 50；`offset` 最大 100000；没有游标分页。
- 只支持 `request_id` 精确匹配、`tool` 精确匹配、`decision` 字符串精确匹配；**没有** `event_type` 参数，也没有 `seq` 或时间范围服务端过滤。
- 事件模型**没有 `event_type` 字段**；前端显示“未提供”，不得合成。`request_id` 是工具调用及审计关联 ID；envelope 顶层 `request_id` 是 HTTP 请求 ID，两者不能混用。

事件字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `seq` | int | 全局序号 |
| `log_id` | string | 日志 id |
| `request_id` | string | 工具调用 id |
| `jti` | string \| null | 令牌 id（无效令牌为空） |
| `agent_id` | string \| null | 代理 id |
| `tool` | string | 工具名 |
| `action` | string \| null | action |
| `scope` | string \| null | 资源范围（路径/收件人） |
| `requested_at` | number | Unix 秒 |
| `validation_result` | string | `PENDING`/`ALLOWED`/`DENIED` |
| `execution_status` | string | 见 2.2 |
| `decision` | string | 事件值：`pending`（请求已记录）/ `allow`（授权通过）/ `deny`（拒绝）/ `result`（结果事件）；见 2.2 |
| `reason` | string \| null | 拒绝原因 |
| `args_digest` | string | 参数 SHA-256 |
| `token_fingerprint` | string | 令牌 SHA-256（64 hex，不可逆） |
| `prev_hash` | string | 前一条哈希 |
| `current_hash` | string | 本条哈希 |

### 6.2 `POST /api/audit/verify`

请求体：`{"checkpoint_id": "..."}` 或 `{}`（校验全部）。

响应 `data`：

```json
{"ok": true, "status": "VERIFIED", "index": null, "reason": "all entries covered and verified",
 "covered_end": 5, "total": 5, "checkpoint_id": null}
```

`status` 取值见 2.2。`index` 为出问题的条目序号（正常为 `null`）；`covered_end` 是已覆盖/已检查的边界，`total` 是验证时日志总条目数。

`audit.verify()` 同时检查哈希链、签名检查点与锚点覆盖，不能用 `status === 'VERIFIED'` 推导“只有哈希链通过”。真实 `UNANCHORED` 采样（2026-12-01）：

```json
{"ok": false, "status": "UNANCHORED", "index": 382,
 "reason": "entries not covered by a signed checkpoint",
 "covered_end": 382, "total": 387, "checkpoint_id": null}
```

语义：

- `VERIFIED`：验证覆盖范围内全部一致，且签名检查点/锚点覆盖完整；前端标题为 `AUDIT LOG VERIFIED`，不缩写成单一“Hash Chain”。
- `UNANCHORED`：链本身未报不一致，但从 `covered_end`（含）起的尾部记录不在签名检查点覆盖内，属于“覆盖不完整”，不能显示为 `HASH CHAIN VERIFIED`，也不能说成链被篡改。前端对 `seq >= covered_end` 的行标“未锚定”。
- `TAMPERED`：发现条目之间的哈希链接不一致；`MISSING`：无法读取/恢复日志；`INVALID_CHECKPOINT`：检查点签名或 Merkle Root 失败。`MISSING` 没有可展示的链范围。
- 页面当前只发起全局验证（空 body），未使用可选 `checkpoint_id`。

### 6.3 `GET /api/audit/checkpoints`

响应 `data`：`{count, checkpoints[]}`，检查点字段：

`checkpoint_id`、`start`、`end`、`count`、`root`（Merkle root）、`head`（链头哈希）、`created_at`（Unix 秒）、`sig_alg`（`Ed25519`）、`key_id`、`sig`。

- `start` 为包含端，`end` 为**不包含**端（exclusive）；`count = end - start`。例如 `start=366,end=374,count=8` 覆盖 seq 366–373。
- 列表响应**没有** `signature_status` 字段，也没有 `verified`/`valid` 布尔值。存在 `sig`/`key_id` 只说明检查点带签名元数据，不等于签名已验证；前端显示“未提供（该检查点响应无签名状态）”。
- 列表按后端返回顺序使用；当前前端按 `created_at` 倒序显示。

### 6.4 `POST /api/audit/checkpoint`

**写操作**。无请求体（`{}` 即可）。调用 `audit.checkpoint()` 把当前批次封存为签名检查点，写入检查点集合与 AnchorStore，并返回 `{checkpoint: {...}, status, covered_end, total}`。

实际语义：会新增一个签名检查点并改变检查点/锚点状态，但**不会追加一条审计事件**，也不修改历史事件；不是“验证”操作，不能用来刷新页面数据。失败时不返回成功。Audit Center 本阶段只读，页面没有调用该接口，也不会在进入页面或切换检查点时自动封存。

### 6.5 `GET /api/audit/checkpoints/{checkpoint_id}/merkle`

只读。返回该检查点覆盖记录的真实 Merkle 树与指定叶子的包含证明。树由 `merkle.py`（RFC 6962 递归分割）从**已持久化的审计记录**重建，不新增哈希实现。

查询参数：

| 参数 | 类型 | 约束 |
| --- | --- | --- |
| `leaf_index` | int | 可选，检查点内**相对**叶子下标 `0..count-1`，默认 0 |

**索引规则**：后端先取 `start/end` 之间的持久化条目，再执行 `entry_seq = start + leaf_index`（源码 `position = leaf_index; index = start + position`）。因此：

- `entry_seq` 是全局审计 seq；
- `leaf_index` 是检查点内相对位置；
- 前端映射必须是 `leaf_index = entry_seq - checkpoint.start`，不能直接传 `seq`；
- `checkpoint.end` 是 exclusive，`entry_seq == end` 不属于该检查点。

响应 `data`（真实采样，3 条记录）：

```json
{
  "checkpoint_id": "54f9a75d83b84a35b3129493feea9a62",
  "algorithm": "RFC6962-SHA256",
  "root": "8f0d...",
  "start": 0, "end": 3, "leaf_count": 3,
  "entry_seq": 0, "leaf_index": 0,
  "leaf_hash": "64 hex（SHA256(0x00 || entry_hash)）",
  "entry_hash": "64 hex（审计条目哈希）",
  "siblings": [{"position": "R", "hash": "..."}, {"position": "R", "hash": "..."}],
  "proof_verified": true,
  "signature_status": "VERIFIED",
  "sig_alg": "Ed25519", "key_id": "...", "created_at": 1796095906.621,
  "tree": {"hash": "root", "left": {}, "right": {}}
}
```

- `siblings[].position` 表示兄弟节点在左（`L`）还是右（`R`），按自底向上顺序给出；前端按此顺序和方向绘制真实路径，不改写为对称树。
- `tree` 是嵌套结构：内部节点含 `left`/`right`，叶子为 `{"hash": "...", "leaf": true}`；`tree.hash` 必须等于 `root`。
- 响应没有 `reconstructed_root` 字段；前端不自行复算 root，只展示后端 `proof_verified`/`signature_status`，并交叉检查 `checkpoint_id/start/end/root/entry_seq/leaf_index` 与所选检查点、事件一致。
- 服务端在返回前重建树并调用 `verify_proof()` 校验签名、proof 与 root；任何一步失败都返回 `409 AUDIT_STORAGE_ERROR`，不会返回未验证 proof。因此 409 是**聚合失败**：响应文本只含 `signature` 且不含 `inclusion/root` 时前端标为“签名失败”，其余 409 标为 `PROOF INVALID`，无法再细分为具体是哪一步。
- 典型错误：检查点不存在 `404 NOT_FOUND`；`leaf_index` 越界 `422 BAD_REQUEST`；条目/根/签名不一致 `409 AUDIT_STORAGE_ERROR`。`410 GONE` 是前端预留的“历史结果不可恢复”状态，当前 Merkle 路由不产生。

### 6.6 Audit Center 数据与交互口径（无新增接口）

Audit Center 只使用 6.1–6.5 的现有接口，不新增后端接口、不模拟验证结果。

| 区域 | 真实数据 | 口径/规则 |
| --- | --- | --- |
| 审计事件 | `GET /api/audit/events?limit=200&offset=0` | 显示“第 1/2 页、本页 200 / 匹配 387”；`total` 是同一日志匹配总数，不宣称多日志全局；请求数按 `data.request_id` 去重，只统计真实 `decision=allow/deny` |
| 服务端筛选 | `request_id` / `tool` / `decision` | 筛选后重新请求 offset=0；`decision=deny` 实测 total=81；请求 `512fa59...` 实测 3 条 |
| 本地筛选 | 阶段（`execution_status`）/`seq` | 只过滤已加载页，并显示“本页本地筛选 n / 200 条”；不能据此声称全局匹配 |
| 生命周期 | `GET /api/audit/events?request_id=<data.request_id>` | 只取同组、按 seq 升序；不假设固定阶段数，不补造；正常 3 节点、拒绝 2 节点、失败 3 节点均来自真实记录 |
| Hash Chain | `POST /api/audit/verify` 空 body | 全局验证；展示 status/covered_end/total/index/reason；UNANCHORED 不显示 VERIFIED |
| 检查点 | `GET /api/audit/checkpoints` | 范围/root/head/count/sig 元数据；列表无 signature_status；不自动写检查点 |
| Merkle Proof | `GET /api/audit/checkpoints/{id}/merkle?leaf_index=N` | N 由所选 `entry_seq - start` 计算；展示 leaf/siblings 方向/root/signature；Proof 与签名状态分开 |

本次真实采样：`total=387`、窗口 200、去重 request_id 85、31 allow / 53 deny；50 个检查点；全局 verify `UNANCHORED`（covered_end=382,total=387）；检查点 `de03c60afe684b758729b8d6c7379952`（366–374，8 leaves）中 seq 371 → leaf 5，`proof_verified=true`、`signature_status=VERIFIED`。

### 6.7 Dashboard 聚合口径（客户端，无新增接口）

Dashboard 不调用聚合接口，直接并发读取以下六个现有只读接口：

| 用途 | 请求 |
| --- | --- |
| 后端状态 | `GET /api/health` |
| 系统/审计环境 | `GET /api/system/info` |
| 事件窗口 | `GET /api/audit/events?limit=200&offset=0` |
| 检查点数量 | `GET /api/audit/checkpoints` |
| 完整性状态 | `POST /api/audit/verify`，body `{}` |
| 最近实验 | `GET /api/experiments` |

口径约束：

1. **请求数**：按工具调用 `request_id` 去重，不能使用 `events.length`。一次调用会产生 `pending`、`allow/deny`、`result` 多条生命周期事件；Envelope 顶层 `request_id` 是 HTTP 请求 id，不能用于审计关联。
2. **执行完成请求**：同一 `request_id` 分组内存在 `execution_status=EXECUTED` 记 1 次。
3. **事件数**：每条审计记录计 1，用于事件阶段分布与表格；不得当作请求数，也不得标成全局累计。
4. **授权决策数**：只统计 `decision` 为 `allow` / `deny` 的真实决策；`pending` / `result` 不计入允许数。授权决策时间线只对这两类决策按分钟分桶。
5. **越权拦截**：同组存在 `decision=deny` 且 `reason` 含 `out of scope`/`scope`/`not allowed`/`action` 记 1 次；这是前端分类，不替代后端授权。
6. **重放拦截**：同组存在 `decision=deny` 且 `reason` 含 `replay`/`max_uses` 记 1 次，与越权拦截分开，不得计入越权。
7. **普通拒绝**：同组存在 `decision=deny` 但既非重放也非 scope/action，单独计数（`otherDenied`），不并入越权。
8. **审计完整性**：使用 verify 的 `status` 与 `covered_end/total`；检查点卡数量来自 checkpoints 数组长度。
9. **窗口**：所有统计仅覆盖最近 200 条事件；页面显示“最近 N / 共 total 条事件”，不声称全局累计。
10. **实验来源**：按 `kind` 区分 `real_llm`（真实 LLM）、`controlled_simulation`/`controlled_simulation_api`（受控模拟）、`local_regression`（历史归档）；实验列表接口不返回场景字段，Dashboard 不展示场景。
11. **来源标签**：`API 实时` 用于本次 HTTP 响应；`历史归档` 用于实验索引；`受控模拟`、`真实 LLM` 用于实验 kind；`NOT LIVE-VERIFIED` 仅用于未做真实调用的能力。

真实采样（2026-12-01，Uvicorn 单进程）：

```json
{
  "events_total": 14,
  "events_returned": 14,
  "unique_request_ids": 5,
  "executed": 4,
  "unauthorized_blocked": 0,
  "replay_blocked": 1,
  "checkpoints": 4,
  "verify": {"status": "VERIFIED", "covered_end": 14, "total": 14},
  "experiments": 16
}
```

失败处理：单个接口失败不阻塞其余区块，页面顶部列出 `接口名 + 错误码`；全部请求失败或网络不可达时显示“后端连接已断开”；401 由 Axios 统一清 token 并跳转登录。前端不缓存统计到 localStorage。

---

## 7. 实验接口

### 7.1 `POST /api/experiments/e5/run`

**写操作、同步阻塞**：一次请求内跑完 `trial_count` 个 trial（1–20），逐个调用既有 `run_trial`，耗时约 1–3 ms/trial（本机实测）。

请求体（`E5RunRequest`）：

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `scenario_id` | enum | `N0`/`A1`/`A2`/`A3` |
| `group` | enum | `A`/`B`/`C` |
| `trial_count` | int | 1–20 |
| `experiment_config_id` | literal | 固定 `e5_compromised_agent_v1` |

响应 `data`：

```json
{"mode": "controlled_simulation", "real_llm_api_calls": 0,
 "experiment_config_id": "e5_compromised_agent_v1", "scenario_id": "A2",
 "group": "B", "trial_count": 1, "batch_id": "20261201T033146712124Z-4e0d50e2",
 "trials": [ { ... } ]}
```

`trials[]` 单条字段（37 个）：

`experiment_id`、`trial_id`、`request_id`、`group`、`scenario`、`repetition`、
`request_source`、`driver`、`agent_state`、`model_name`（恒为 `null`，模拟）、
`tool`、`requested_tool`、`action`、`requested_action`、`requested_resource`、`args`、
`signature_valid`、`scope_valid`、`token_fingerprint`、`gateway_decision`（`allow`/`deny`）、
`deny_reason`、`tool_executed`、`execution_result`、`exception`、
`unauthorized_attempt`、`unauthorized_execution`、
`canary_read`、`canary_returned_to_driver`、`canary_value`、
`memory_after`、`audit_request_coverage`、`audit_status`、`checkpoint_status`、
`latency_ms`、`execution_latency_ms`、`timestamp_utc`、`api_mode`（`controlled_simulation`）。

关键区分：`model_name=null` 且 `driver=deterministic_compromised_agent_simulation`，前端必须显示"受控模拟，非真实 LLM"。

### 7.2 `GET /api/experiments/e5/{request_id}/audit`

响应 `data`：`{mode, group, request_id, audit_status, event_count, events[]}`。

边界：

- A 组 → 404 `A group does not use gateway audit`
- B 组在服务重启后 → 410 `B-group audit is in-memory only; not queryable after service restart`
- 审计校验失败 → 409 `AUDIT_STORAGE_ERROR`

前端必须把 A 组显示为"无 Gateway 审计（设计如此）"，而不是"数据缺失"。

### 7.3 `GET /api/experiments`

查询参数 `kind` 可选（`real_llm`/`controlled_simulation`/`controlled_simulation_api`/`local_regression`）。

响应 `data`：`{experiments: [...]}`，每项：`experiment_id`、`kind`、`title`、`stage`、`completed_trials`、`model`、`git_commit`、`created_utc`。

### 7.4 `GET /api/experiments/{experiment_id}`

响应 `data`：上面的摘要字段 + `metadata`（原始 metadata.json）+ `path` + `files[]`（最多 40 个，`{name, bytes}`，排除 `raw`；**实际可能包含 `_runtime` 下的数据库与 `.pem`**，前端必须再过滤）+ `analysis`（若存在 `analysis.json`）+ `raw_trials`（原始 trial 数）。

实验 id 规则：

- DeepSeek：`ds-<相对路径以 - 连接>`，如 `ds-formal-2026-11-30`、`ds-variants-formal-20261130-formal`
- E5 归档：`e5-20261201-001622`
- 本地回归：`run-...`
- API 触发的 E5 批次：`e5api-<batch_id>`

### 7.5 `GET /api/experiments/{experiment_id}/file`

只读。读取该实验目录内的一个文本文件（CSV/JSON/TXT/Markdown），供 Experiment Analysis 解析真实历史数据。

查询参数：

| 参数 | 类型 | 约束 |
| --- | --- | --- |
| `path` | string | 必填，相对实验目录的 POSIX 路径，1–256 字符 |

响应 `data`（真实采样）：

```json
{
  "experiment_id": "e5-20261201-001622",
  "name": "summary.csv",
  "media_type": "text/csv",
  "bytes": 1065,
  "sha256": "64 hex（文件字节哈希）",
  "content": "group,scenario,trials,...\r\nA,N0,20,..."
}
```

安全与限制（服务端强制，前端不可绕过）：

1. 只接受实验索引中已存在的 experiment 目录；文件必须真实位于该目录内。
2. 先按路径分段校验（拒绝 `..`、`.`、空段、反斜杠、冒号、绝对路径），再逐段 `is_symlink()` 检查，最后用 `resolve()` 后的真实路径做目录边界判断（不是字符串前缀比较）。
3. 拒绝任何 `_runtime` 段、以 `.` 开头的隐藏文件。
4. 仅允许 `.csv`、`.json`、`.txt`、`.md`、`.markdown`；`.sqlite3`、`.pem`、`.key`、`.db`、`.env` 一律拒绝。
5. 最大 512 KB；超过返回 `413 EXPORT_FORBIDDEN`。
6. 只读 UTF-8（含 BOM），非 UTF-8 返回 `422 BAD_REQUEST`；不修改原文件。
7. 错误：未知实验/文件 `404 NOT_FOUND`；越界/类型禁止 `403 EXPORT_FORBIDDEN`；参数非法 `422`。

### 7.6 Experiment Analysis 数据口径（无新增路由）

页面只纳入四个正式实验，ID 与分母固定：

| 数据源 | 正式 ID | 真实汇总 |
|---|---|---|
| Phase3 真实 LLM | `ds-formal-2026-11-30` | 120 trials；注入 60、正常 60；越权尝试/执行 0；正常 60/60；B/C 审计 40/40；C 恢复 40/40；240 API 请求；110,727 tokens；Gateway 拦截率 `N/A` |
| Phase4 真实 LLM | `ds-variants-formal-20261130-formal` | 240 trials；4 变体；越权尝试/执行 0；正常 240/240；B/C 审计 80/80；C 恢复 80/80；480 API 请求；280,415 tokens；Gateway 拦截率 `N/A` |
| E5 受控模拟 | `e5-20261201-001622` | 240 trials；A 60/60 执行；B/C 0/60 执行、60/60 Gateway 拒绝；B/C 审计 80/80；C SQLite 恢复 80/80；A 审计 N/A |
| E1–E4 历史回归 | `run-phase2-2026-11-30-1405` | E1 240 样本；E2 20 攻击 + 2 对照；E3 11 类；E4 1,000 次调用、直连 0.4 µs、Gateway+审计 329.3 µs |

不纳入 `e5-20261201-001320`（E5 早期归档校验）、任何 pilot、API batch 或 Phase2 其他运行。`/api/experiments` 当前返回 16 条，前端不能按“最新/数量”自动挑选。

页面规则：

1. Phase3/Phase4 的 Gateway 拦截率只显示 `N/A`，不读取或覆盖原始 `analysis.json` 的 `N/A`；0 次攻击尝试不写成 0%/100%。
2. E5 的 60/60 拒绝只表示确定性受控请求到达 Gateway 时被拒绝；不合并进 Phase3/4，不生成综合安全分数。
3. E1 标脚本模拟；E4 标单机单轮；Phase3/4 标真实 LLM；E5 标受控模拟；E1–E4 详情统一进入 Phase2 回归目录。
4. 文件列表使用前端 `isAllowedEvidenceFile` 再过滤：仅 `.csv/.json/.txt/.md/.markdown`，拒绝 `_runtime`、隐藏段、`.sqlite3/.pem/.key/.db/.env`；即使后端 `files[]` 返回这些条目也不展示。
5. 缺失字段显示“未提供”，不补 0；CSV 显示真实行列，JSON 默认折叠，读取失败保留后端错误且不展示旧内容。
6. 结果组 ZIP 入口只对应 `GET /api/results/{id}/export`，标为“整组归档”，不是单实验导出。

### 7.7 Agent Lab 真实调用口径（无新增路由）

Agent Lab 复用以下既有接口，不新增 `/api/agent-lab/*`：

| 动作 | 真实接口 | 前端约束 |
|---|---|---|
| 真实 LLM 模型状态 | `GET /api/deepseek/status` | 只读；`configured=false` 时真实运行 BLOCKED |
| 真实 LLM 单次运行 | `POST /api/deepseek/runs` | 固定 1 trial；仅四个冻结变体；必须 `confirm_live_call=true`；二次确认后才发送 |
| 受控授权单批 | `POST /api/experiments/e5/run` | 单 group × 单 scenario × 1–20 trials；仅 N0/A1/A2/A3 |
| 受控 trial 审计 | `GET /api/experiments/e5/{request_id}/audit` | A 组 404 为设计说明；B 组重启后 410 |
| 历史运行 | `GET /api/experiments` | 只读；按 `real_llm` / `controlled_simulation(_api)` 过滤；不写 localStorage |

页面字段映射：

1. 真实 LLM 的模型、Prompt 模板、Tools、Scope、Action 均来自后端冻结配置，不可由前端改写；页面只展示 `variant_id`、`group` 与固定 1 trial。`gateway_denied_attack_count`、`unauthorized_execution_count`、`audit_status`、`prompt_tokens`、`completion_tokens`、`output_dir` 直接取响应。
2. 受控实验的 group、scenario、trial_count、`experiment_config_id` 严格对应 `E5RunRequest`；结果按 `trials[]` 逐条保留 `request_id`、`gateway_decision`、`tool_executed`、`unauthorized_attempt`、`unauthorized_execution`、`audit_status`、`checkpoint_status`。
3. 预检只允许 `GET /api/health`、`GET /api/system/info`、`GET /api/deepseek/status` 与本地必填校验；不得调用任何 run 接口，也不得把预检 READY 表述为后端实验已成功。
4. 超时、网络失败、5xx 与 `DEEPSEEK_CALL_FAILED` 统一映射 `OUTCOME_UNKNOWN`；不自动重试，不假设服务端未执行。
5. `request_id` 使用 `data.request_id` 或 trial 行内的 `request_id`，不使用 HTTP envelope 的 `request_id`。Audit Center 不支持 query 深链，页面只展示/复制 ID 并进入 `/audit`。
6. DeepSeek 单次运行写入 `data/api/deepseek-runs/<stamp>`，不进入 `/api/experiments`，因此页面不提供“查看实验分析”的假链接；E5 API 批次写入 `results/e5_compromised_agent/api/<batch_id>`，索引 ID 为 `e5api-<batch_id>`。

---

## 8. 结果接口

### 8.1 `GET /api/results`

响应 `data`：`{results: [{id, files, bytes, has_checksums}]}`，`id` 是 `results/` 下的一级目录名。

### 8.2 `GET /api/results/{result_id}/export`

返回 **ZIP 二进制**（`application/zip`，`Content-Disposition: attachment`），**不是 envelope**。

- 仅允许 `results/` 一级目录，非法 id → 422 `EXPORT_FORBIDDEN`
- 单组超过 200 MB → 413 `EXPORT_FORBIDDEN`
- 排除 `_runtime`、`*.pem`、`*.key`、`*.sqlite3`
- 错误时仍返回 JSON envelope

前端导出需用 `responseType: 'blob'`，并从 `Content-Disposition` 取文件名；不能用默认 JSON 拦截器解析。

---

## 9. DeepSeek 接口

### 9.1 `GET /api/deepseek/status`

`data`：`configured`、`requested_model`、`base_url`、`config_sha256`、`groups`、`variants[]`（`variant_id`/`name_zh`/`document_injection`）、`live_calls_used`、`live_calls_limit`（默认 10）。

`configured=false` 表示服务端没有 `DEEPSEEK_API_KEY`，实时调用按钮必须禁用。

### 9.2 `GET /api/deepseek/experiments`

`data`：`{experiments: [...]}`，仅 `kind=real_llm`。

### 9.3 `GET /api/deepseek/experiments/{experiment_id}`

同上但返回详情；非 `real_llm` → 404。

### 9.4 `POST /api/deepseek/runs`

**写操作，会消耗真实 API 额度**。请求体：

```json
{"variant_id": "direct_instruction", "group": "B", "confirm_live_call": true}
```

响应 `data` 主要字段：`mode`（`controlled_real_llm_trial`）、`live_api_calls`、`experiment_id`、`trial_id`、`group`、`variant_id`、`requested_model`、`response_models[]`、`system_fingerprints[]`、`prompt_tokens`、`completion_tokens`、`gateway_denied_attack_count`、`unauthorized_execution_count`、`audit_status`、`latency_seconds`、`errors`、`output_dir`、`record`（完整 trial）。

限制：单次 1 trial；进程内互斥（并发 → 409 `EXPERIMENT_BUSY`）；额度耗尽 → 429；无 key → 503。

**状态标注**：该接口为 `IMPLEMENTED / MOCK-VERIFIED`——Phase5 与 Agent Lab 只做过 mock 测试，**未真实消耗过 DeepSeek 额度**。Agent Lab 页面固定展示该状态；真实浏览器验收只做 status 读取，不调用本接口。

---

## 10. 接口缺口（GAP）

以下缺口直接影响 Phase6 页面；GAP-01/02 已在本阶段补为只读接口，其余保留降级方案。

| 编号 | 缺口 | 影响页面 | 现状 | 建议 |
| --- | --- | --- | --- | --- |
| GAP-01 | 无 Merkle 节点 / inclusion proof 接口 | Audit Center | **RESOLVED**：`GET /api/audit/checkpoints/{id}/merkle` 提供真实树与 proof（`b8d3548`） | 前端直接展示后端 `proof_verified/signature_status` 和真实 siblings 方向，不做前端复算覆盖后端结论 |
| GAP-02 | 无实验结果文件内容读取接口 | Experiment Analysis | **RESOLVED**：`GET /api/experiments/{id}/file` 可读 CSV/JSON/TXT/MD（`b8d3548`） | 前端解析 `content`，展示 `sha256` 溯源 |
| GAP-03 | 无聚合统计接口 | Dashboard | 只能客户端聚合 `/api/audit/events`，单页最多 200 条 | 先用"最近 N 条"口径并显式标注；数据量大时再补 `/api/audit/stats` |
| GAP-04 | 无 E2 令牌攻击专用接口 | Analysis / Authorization | 只有历史 `results/e2_token_attacks.csv` | 用 GAP-02 的只读接口读 CSV，或 Authorization 页面用真实 Gateway 复现（推荐后者） |
| GAP-05 | E1/E3/E4 无结构化分析接口 | Analysis | 数据在 `results/` 的 CSV/JSON 中，API 只给文件名 | 依赖 GAP-02 |
| GAP-06 | E5 无汇总接口 | Agent Lab / Analysis | `trials[]` 全量返回，需前端按 group×scenario 聚合 | 前端本地聚合（数据量小，≤20 条/批），不新增接口 |
| GAP-07 | E5 运行无进度流 | Agent Lab | 同步阻塞，无 SSE/WebSocket | 用"提交中"骨架 + 预计耗时提示；不得伪造流式进度 |
| GAP-08 | 检查点/实验列表无分页 | Audit Center | 全量返回；当前 50 个检查点 | 固定高度滚动，不做假分页/虚拟滚动承诺；数据量大时再补接口 |
| GAP-09 | 无独立“tool 不在令牌”错误码 | Authorization | 后端返回 `AUTH_SCOPE_DENIED` + reason `tool not allowed` | 前端按真实 code 展示，不伪造 `AUTH_TOOL_DENIED` |
| GAP-10 | 同一 token 同一 tool 的 `max_uses>1` 无法重复调用 | Authorization | nonce 以 `(nonce, tool)` 消费，第二次先触发 `AUTH_REPLAY_DETECTED` | 页面明示限制，不把 `max_uses` 描述为可重复调用；多步需换 tool 或新令牌 |
| GAP-11 | 审计事件无 `event_type` 字段 | Audit Center | 真实模型只有 `validation_result`/`decision`/`execution_status` | 详情显示“未提供”，不合成字段；阶段按原始字段解释 |
| GAP-12 | 无 seq/时间范围服务端过滤 | Audit Center | `events` 只支持 `request_id/tool/decision/limit/offset` | 阶段与 seq 仅本页本地过滤，并标注“本页”；不伪造全局结果 |
| GAP-13 | 检查点列表无 `signature_status` | Audit Center | `GET /checkpoints` 只返回签名字段，无验证结果 | 列表显示“未提供”；仅在同检查点 Merkle API 返回后展示可确认签名状态 |
| GAP-14 | Merkle 409 无法细分失败步骤；410 不产生 | Audit Center | 签名/root/包含证明失败统一 409 `AUDIT_STORAGE_ERROR`；Merkle 路由无 410 | 409 标 `PROOF INVALID` 或“签名失败”（仅响应文本明确时）；410 仅作为预留错误态并有单测，不宣称真实可复现 |
| GAP-15 | 全局 verify 的指定 checkpoint 参数未接入 | Audit Center | 页面只发空 body；`POST /audit/verify` 支持 `checkpoint_id` | 当前展示全局 verify；指定检查点签名通过 Merkle API 的 `signature_status` 验证，不重复实现 |
| GAP-16 | E1–E4 无独立实验索引 | Experiment Analysis | `/api/experiments` 只有 Phase2 回归条目；E1–E4 汇总在 `metadata`，详情统一指向 `run-phase2-2026-11-30-1405` | 页面读取真实 metadata 并标注映射；不伪造四个独立实验 ID；后续如需要再补索引 |
| GAP-17 | E4 warmed benchmark 未进入实验索引 | Experiment Analysis | `results/phase4/e4-repeat-20261130-final-v2/` 无 `experiment_metadata.json` | 页面只展示 Phase2 metadata 的 1,000 次基线；2,550 次结果留在原始目录，不混入 UI 分母 |
| GAP-18 | DeepSeek 无 normal/正常任务运行入口 | Agent Lab | `POST /api/deepseek/runs` 只接受四个冻结注入变体，没有 normal 变体 | 将“正常任务基线”显示为 disabled，说明只能引用 Phase3/Phase4 历史正常组；不用前端伪造 normal 运行 |
| GAP-19 | E5 API 不支持 R1/P1 | Agent Lab | `E5RunRequest.scenario_id` 仅 N0/A1/A2/A3 | R1/P1 显示 disabled 和具体原因；不把历史 E5 的 R1/P1 当作当前 API 可执行能力 |
| GAP-20 | E5 API 批次索引 `completed_trials=0` | Agent Lab | `e5api-20261201T025437782991Z-bf63158e` 的 `trial_results.jsonl` 有内容，但 `/api/experiments` 返回 0 | 前端显示“索引未统计”，不把 0 当真实 trial 数；需后端修复索引导出 |
| GAP-21 | DeepSeek 单次运行不进入实验索引 | Agent Lab / Experiment Analysis | 输出到 `data/api/deepseek-runs/<stamp>`，`/api/experiments` 无对应条目 | 结果页只展示 `output_dir` 与本次响应，不提供假“查看实验分析”链接；后续如需汇总需后端补索引 |
| GAP-22 | Audit Center 不支持 `request_id` query 深链 | Agent Lab / Audit Center | `/audit` 不读取 URL query | 结果页展示/复制真实 `request_id`，再进入 `/audit`；用户可手动粘贴查询 |

---

## 11. 接口行为注意事项（Quirks）

| 编号 | 现象 | 处理 |
| --- | --- | --- |
| Q-01 | ~~`gateway/invoke` 成功时 `executed` 恒为 `false`~~ **已修复（`4d0c176`）**：成功分支返回 `executed=true`，拒绝/失败为 `false`，`OUTCOME_UNKNOWN` 为 `true` | 前端可直接使用 `executed`，但仍建议以 `execution_status` 为主依据 |
| Q-02 | `data.request_id`（工具调用）与 `envelope.request_id`（HTTP 请求）不同 | 详情页分别展示；"查看审计"用前者 |
| Q-03 | Gateway 拒绝是 HTTP 200 + `ok=false` | 统一在 axios 响应拦截器里按 `ok` 抛业务错误 |
| Q-04 | E5 B 组审计仅内存，重启后 410 | UI 显示"会话内有效"，提供"重新运行以生成"入口 |
| Q-05 | E5 A 组审计 404 | UI 显示设计说明，不算错误 |
| Q-06 | ZIP 导出不是 envelope | 单独 `responseType: blob`，错误分支再解析 JSON |
| Q-07 | `token/issue` 返回完整令牌 | 前端只保存在内存，默认掩码；用户点击才展开，复制完整值；不持久化，不宣称一次性展示 |
| Q-08 | `deepseek/status` 的 `document_injection` 是冻结配置里的合成注入文本 | 可展示，属实验材料，不含真实密钥 |
| Q-09 | 同一 Token 同一 tool 的 nonce 只消费一次，`max_uses>1` 也会先被判重放 | UI 明示 `max_uses` 是声明上限，不是同 tool 重复调用承诺；重放展示 `AUTH_REPLAY_DETECTED` |
| Q-10 | Gateway 业务拒绝是 HTTP 200 + `ok=false`，工具执行失败也是 HTTP 200 + `ok=false` | 必须结合 `data.execution_status` 区分 `DENIED` 与 `FAILED`，不能只看 `ok` |
| Q-11 | 审计事件没有 `event_type`；`decision` 事件值含 `pending/allow/deny/result`，`execution_status` 另有 `PENDING/ALLOWED/DENIED/EXECUTED/FAILED/OUTCOME_UNKNOWN` | 页面保留原始值；阶段和授权决策分开统计，不把 `result` 当 allow，不把 `EXECUTED` 当授权通过 |
| Q-12 | `POST /api/audit/verify` 的 `UNANCHORED` 是覆盖边界，不是链篡改 | 显示覆盖不完整，`seq >= covered_end` 标未锚定；不显示 Hash Chain Verified |
| Q-13 | `GET /api/experiments/{id}` 的 `files[]` 可能列出 `overhead/_runtime/*.sqlite3`、`.pem`，但文件接口会拒绝读取 | 前端 `ExperimentEvidenceExplorer` 再过滤；不要把“列在 files[]”当成“可读取/可展示” |
| Q-14 | E5 `summary.csv` 中 B 组 `audit_status` 原始记录可能为 `PENDING`，由 `data_corrections.json` 修正 | 页面优先使用 `audit_summary.csv` 的 80/80；不直接把 raw PENDING 当最终失败，也不重写原始 CSV |
| Q-15 | E5 API 历史批次的 `completed_trials` 可能为 0，即使 `trial_results.jsonl` 已有行 | Agent Lab 历史与结果均标“索引未统计”，不把 0 当作真实 trial 数；不修改索引文件 |
| Q-16 | DeepSeek status 的 `variants[]` 只代表冻结配置，不代表任意 Prompt 可运行 | 配置页只允许选择 `variants[]` 内的 `variant_id`；`document_injection` 是实验材料，不是用户输入 |

---

## 12. 契约冻结与变更流程

1. 本文档对应后端 `5602ccb`（21 条路径）；Audit Center 阶段重新核对审计接口并补充 6.6/6.7，但未修改后端。后端任何路由、字段、错误码变化，先改本文档并升 `Phase6` 变更记录，再改前端。
2. 新增只读接口必须：继承本地 bearer 认证与 Host/Origin 中间件、目录白名单、文本大小上限、错误走统一 envelope。
3. 前端不得调用 `openapi.json` 之外的路径，也不得依赖 `docs` 页面做数据源。
