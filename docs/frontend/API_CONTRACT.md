# Phase6 前端 API 契约（API_CONTRACT）

- 基线代码：`5ac7d08`（Phase6 第二阶段：两个只读接口、`executed` 修复、Merkle 相对叶下标）
- 后端版本：FastAPI `info.version = 0.2.0`（`api.py: APP_VERSION`）
- 契约核对方式：`create_app().openapi()` 实际导出（**21 条路径**）+ 本地 TestClient 与真实 Uvicorn 响应采样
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
| 9 | POST | `/api/audit/checkpoint` | 是 | 封存当前批次检查点（写操作） | Audit Center |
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

响应 `data`：`{total, limit, offset, log_id, events[]}`，`events` 按时间倒序。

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

`status` 取值见 2.2。`index` 为出问题的条目序号（正常为 `null`）。

### 6.3 `GET /api/audit/checkpoints`

响应 `data`：`{count, checkpoints[]}`，检查点字段：

`checkpoint_id`、`start`、`end`、`count`、`root`（Merkle root）、`head`（链头哈希）、`created_at`（Unix 秒）、`sig_alg`（`Ed25519`）、`key_id`、`sig`。

### 6.4 `POST /api/audit/checkpoint`

**写操作**。无请求体（`{}` 即可）。把当前批次封存为签名检查点。

响应 `data`：`{checkpoint: {...}, status, covered_end, total}`。

### 6.5 `GET /api/audit/checkpoints/{checkpoint_id}/merkle`

只读。返回该检查点覆盖记录的真实 Merkle 树与指定叶子的包含证明。树由 `merkle.py`（RFC 6962 递归分割）从**已持久化的审计记录**重建，不新增哈希实现。

查询参数：

| 参数 | 类型 | 约束 |
| --- | --- | --- |
| `leaf_index` | int | 可选，检查点内**相对**叶子下标 `0..count-1`，默认 0 |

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

- `siblings[].position` 表示兄弟节点在左（`L`）还是右（`R`），按自底向上顺序给出；前端可按此重算根。
- `tree` 是嵌套结构：内部节点含 `left`/`right`，叶子为 `{"hash": "...", "leaf": true}`；`tree.hash` 必须等于 `root`。
- 服务端在返回前用 `verify_proof()` 重新校验签名 + proof + root，任何一步失败都返回 `409 AUDIT_STORAGE_ERROR`，**不会**返回未验证的 proof。
- 典型错误：检查点不存在 `404 NOT_FOUND`；`leaf_index` 越界 `422 BAD_REQUEST`；条目/根/签名不一致 `409 AUDIT_STORAGE_ERROR`。

### 6.6 Dashboard 聚合口径（客户端，无新增接口）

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

响应 `data`：上面的摘要字段 + `metadata`（原始 metadata.json）+ `path` + `files[]`（最多 40 个，`{name, bytes}`，已排除 `raw`/`_runtime`）+ `analysis`（若存在 `analysis.json`）+ `raw_trials`（原始 trial 数）。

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

**状态标注**：该接口为 `IMPLEMENTED / NOT LIVE-VERIFIED`——Phase5 只做过 mock 测试，未真实消耗过 DeepSeek 额度。前端实验记录里必须如实标注。

---

## 10. 接口缺口（GAP）

以下缺口直接影响 Phase6 页面；GAP-01/02 已在本阶段补为只读接口，其余保留降级方案。

| 编号 | 缺口 | 影响页面 | 现状 | 建议 |
| --- | --- | --- | --- | --- |
| GAP-01 | 无 Merkle 节点 / inclusion proof 接口 | Audit Center | **RESOLVED**：`GET /api/audit/checkpoints/{id}/merkle` 提供真实树与 proof（`b8d3548`） | 前端按 `tree` 绘制、按 `siblings` 复算 |
| GAP-02 | 无实验结果文件内容读取接口 | Experiment Analysis | **RESOLVED**：`GET /api/experiments/{id}/file` 可读 CSV/JSON/TXT/MD（`b8d3548`） | 前端解析 `content`，展示 `sha256` 溯源 |
| GAP-03 | 无聚合统计接口 | Dashboard | 只能客户端聚合 `/api/audit/events`，单页最多 200 条 | 先用"最近 N 条"口径并显式标注；数据量大时再补 `/api/audit/stats` |
| GAP-04 | 无 E2 令牌攻击专用接口 | Analysis / Authorization | 只有历史 `results/e2_token_attacks.csv` | 用 GAP-02 的只读接口读 CSV，或 Authorization 页面用真实 Gateway 复现（推荐后者） |
| GAP-05 | E1/E3/E4 无结构化分析接口 | Analysis | 数据在 `results/` 的 CSV/JSON 中，API 只给文件名 | 依赖 GAP-02 |
| GAP-06 | E5 无汇总接口 | Agent Lab / Analysis | `trials[]` 全量返回，需前端按 group×scenario 聚合 | 前端本地聚合（数据量小，≤20 条/批），不新增接口 |
| GAP-07 | E5 运行无进度流 | Agent Lab | 同步阻塞，无 SSE/WebSocket | 用"提交中"骨架 + 预计耗时提示；不得伪造流式进度 |
| GAP-08 | 检查点/实验列表无分页 | Audit Center | 全量返回 | 当前数据量可接受，前端做虚拟滚动 |
| GAP-09 | 无独立“tool 不在令牌”错误码 | Authorization | 后端返回 `AUTH_SCOPE_DENIED` + reason `tool not allowed` | 前端按真实 code 展示，不伪造 `AUTH_TOOL_DENIED` |
| GAP-10 | 同一 token 同一 tool 的 `max_uses>1` 无法重复调用 | Authorization | nonce 以 `(nonce, tool)` 消费，第二次先触发 `AUTH_REPLAY_DETECTED` | 页面明示限制，不把 `max_uses` 描述为可重复调用；多步需换 tool 或新令牌 |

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

---

## 12. 契约冻结与变更流程

1. 本文档对应后端 `5602ccb`（21 条路径，Authorization 阶段核对）；后端任何路由、字段、错误码变化，先改本文档并升 `Phase6` 变更记录，再改前端。
2. 新增只读接口必须：继承本地 bearer 认证与 Host/Origin 中间件、目录白名单、文本大小上限、错误走统一 envelope。
3. 前端不得调用 `openapi.json` 之外的路径，也不得依赖 `docs` 页面做数据源。
