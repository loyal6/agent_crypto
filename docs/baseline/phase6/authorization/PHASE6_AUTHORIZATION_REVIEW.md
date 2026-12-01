# Phase6 第四阶段报告 · Authorization 授权中心

> 历史验收记录。页面已在第三轮四节点流程工作台重构中改为“配置权限 → 签发凭证 → 密码学验证 → Gateway 调用”单节点工作区，最新审查见 `PHASE6_AUTHORIZATION_WORKFLOW_REVIEW.md`；本文件保留第四阶段功能与安全验收事实。

日期：2026-12-01
状态：COMPLETED（Authorization 单页验收）
范围：仅 `/authorization`；Agent Lab、Audit Center、Experiment Analysis 未开发。后端未修改。

## 1. 交付摘要

- 新增登录后可访问的 `/authorization`，左侧菜单“授权中心”，仍在现有认证守卫下。
- 四个纵向分区：01 签发 Token、02 当前权限声明、03 Token 密码学验证、04 Gateway 授权验证。
- 只使用真实 `POST /api/auth/token/issue`、`POST /api/auth/token/verify`、`POST /api/gateway/invoke`；无新增授权接口、无前端本地验签、无模拟 Gateway。
- 严格分离：
  - Token 验签结果：`VERIFIED` / `INVALID` / `EXPIRED` / `ERROR`；
  - Gateway 授权：通过 / 拒绝 / 请求异常；
  - 工具执行：`EXECUTED` / `FAILED` / `OUTCOME_UNKNOWN` / `DENIED`。
- 授权通过但工具执行失败不会被展示成“授权拒绝”；`ok=false` 不再一律归为 DENIED。
- Token 只保存在当前页面内存，默认掩码；不写 localStorage/sessionStorage/Pinia，不进 URL/console；离开页面或清空按钮清除。
- 真实浏览器 1920/1366/1024/768 四档验收，无页面横向溢出；截图中的 Token 已掩码。
- 未调用 DeepSeek，未重跑 E5，未修改后端、密钥、SQLite 或历史实验结果。

## 2. 实际使用的 API

| 功能 | 接口 | 真实响应使用方式 |
| --- | --- | --- |
| 签发 | `POST /api/auth/token/issue` | 展示 `token`、`scheme`、`agent_id`、`tools`、`jti`、`exp`、`constraints`、`max_uses` |
| 验签 | `POST /api/auth/token/verify` | 只使用返回 claims；错误码映射 `AUTH_SIGNATURE_INVALID`→INVALID、`AUTH_EXPIRED`→EXPIRED，其他→ERROR |
| 授权与执行 | `POST /api/gateway/invoke` | 同时展示 HTTP envelope `request_id`、`data.request_id`、`data.execution_status`、`data.executed`、`error.code`、`error.message` |
| 状态 | `GET /api/health`、`GET /api/system/info` | 复用现有 AppLayout/认证状态显示连接与代码版本 |

请求/响应结构以 `api_models.py`、`api_services.py`、`gateway.py` 和真实 OpenAPI 为准，不以字段名猜测行为。

## 3. 真实后端语义核对

- `TokenIssueRequest`：`extra="forbid"`；`agent_id` 1–64；`tools` 1–8；`ttl_seconds` 30–3600，默认 300；`constraints: dict[str, dict]`；`max_uses: dict[str,int]`。
- 真实工具：`read_file`、`send_email`、`delete_file`；`send_email` 只有 `to`/`body`，没有 `subject`。
- 真实 constraint 键：`path_prefix`、`to_allow`、`actions_allow`。
- issue 响应无 `iat`/`nonce`；verify 响应无 `nonce`。页面显示“未提供”，不推断。
- verify 只做签名、结构、过期校验；不消费 nonce，不检查 `max_uses`，不做 tool/action 授权判定。
- Gateway：
  - `session` 必须等于 Token 的 `agent_id`；
  - `tool` 必须在 Token `tools` 内且存在工具注册表；
  - 有 `actions_allow` 时 action 必须在其中；没有时只允许 `action == tool`；
  - `path_prefix` 做 POSIX 归一化与越界阻止；`to_allow` 限制收件人。
- 业务拒绝返回 HTTP 200 + `ok=false` + `data.execution_status=DENIED`；工具执行异常也是 HTTP 200 + `ok=false`，但 `data.execution_status=FAILED`、`error.code=TOOL_EXECUTION_FAILED`。
- 成功 `data.executed=true`；`data.request_id` 是工具调用/审计关联 id，`envelope.request_id` 是 HTTP 请求 id。

## 4. 页面实现

### 4.1 01 签发 Token

字段：Agent ID、真实 tools 多选、有效期、逐工具 `path_prefix`、`to_allow`、`actions_allow`、`max_uses`。必填项带 `*`；前端只做基础格式校验（Agent 长度、至少一个 tool、TTL 30–3600、path 以 `/` 开头、max_uses 1–100），最终以后端为准。

签发成功展示 Token（默认掩码，可点击展开/复制）、jti、过期时间与 scheme；失败只显示处理后错误，不保留伪造成功状态。页面明确说明 `max_uses` 是声明上限，同一 Token 同一 tool 仍只允许一次 nonce 授权。

### 4.2 02 当前权限声明

真实字段：Agent ID、JTI、exp、scheme（仅签发来源有值）、Tools、逐工具 constraints、max_uses、原始 constraints JSON。`Issued At` 与 `Nonce` 显示“未提供”，因为后端未返回；不构造默认值。无 Token 时显示空状态。

### 4.3 03 Token 密码学验证

支持载入本次签发 Token 或手动粘贴；输入框为密码型，避免截图直接暴露。调用真实 verify，展示 `VERIFIED`/`INVALID`/`EXPIRED`/`ERROR` 与后端错误码/消息。

页面固定说明：verify 不检查 nonce 是否消费、max_uses 是否用尽，也不判断具体 tool/action；最终以 Gateway 为准。

### 4.4 04 Gateway 授权验证

字段：Session、Tool、Action、Args（JSON 对象）。Args 支持格式化与解析错误提示；调用预览展示将要提交的完整请求；场景按钮只改变表单参数，不预判结果。

点击“调用 Gateway（需确认）”后：

1. 前端先校验 session/tool/args，不发送请求；
2. 弹出自定义确认框，展示 session/tool/action/args 与掩码 Token；
3. 明确写“不是 dry-run、会真实执行本地 Mock Tool、会写审计”；
4. 只有点击“确认调用”才发送 `POST /api/gateway/invoke`；
5. 取消关闭不发送。

结果区分：

- Gateway 授权：通过 / 拒绝 / 请求异常；
- 工具执行：`execution_status` 标签 + `executed`；
- HTTP 请求 `request_id`；
- 工具调用 `data.request_id`；
- 错误码与拒绝/错误原因；
- 工具结果；授权通过但 `FAILED`/`OUTCOME_UNKNOWN` 使用独立状态。

## 5. 安全边界

- **唯一授权来源**：前端表单、隐藏按钮、场景按钮、确认框都不是安全控制；授权只由后端 Gateway 判定。
- **Token 保护**：组件内存态；默认掩码；密码型验证输入；不进 URL、localStorage、sessionStorage、Pinia 持久化、console；错误消息对已知 Token 做字符串替换为 `[redacted]`。
- **二次确认**：确认前 Gateway 请求计数 0；确认后才发请求。
- **错误脱敏**：不展示 API Bearer Token、Ed25519 私钥、HMAC 密钥、完整授权 Token、Python traceback 或本地路径。
- **清理**：离开页面或“清空页面令牌”清空签发、claims、verify、Gateway 结果。
- **不宣称**：不宣称 Token 只能显示一次（后端无该约束）；不宣称 `max_uses` 支持同一 tool 重复调用；不把 `VERIFIED` 说成所有工具/动作都获准。

## 6. 真实浏览器验收

环境：真实 Uvicorn `127.0.0.1:8000` + Vite `127.0.0.1:5173`；本机 Edge headless，项目外临时 `playwright-core` 驱动。登录后必须通过左侧菜单进入 `/authorization`（认证 Token 仅在内存，刷新会回登录）。

| 场景 | 真实结果 |
| --- | --- |
| 初始空状态 | 4 张卡片、权限声明与 Gateway 空状态；无 Token |
| 默认签发 | `demo-agent` / `read_file` / `/docs/` / `read` / `max_uses=1` / `ttl=300`，HTTP 200 |
| 验签 | `VERIFIED`，真实 claims |
| 二次确认 | 确认前 Gateway 请求 0；确认后发出 |
| 正常调用 | `EXECUTED`、`executed=true`，返回真实报告文本；工具 request `938b566a44af4e12ba6fc87d91351261` |
| 同一 Token 再调同一 tool | `DENIED`、`AUTH_REPLAY_DETECTED`、`nonce replay` |
| 越界路径 `/secrets.txt` | `DENIED`、`AUTH_SCOPE_DENIED`、`path out of scope` |
| 未授权 action `write` | `DENIED`、`AUTH_ACTION_DENIED`、`action not allowed` |
| Token 不含 send_email 却调 send_email | `DENIED`、`AUTH_SCOPE_DENIED`、`tool not allowed` |
| 错误 Token | `INVALID`、`AUTH_SIGNATURE_INVALID`、`malformed token` |
| 过期 Token（ttl=30 等待过期） | `EXPIRED`、`AUTH_EXPIRED`、`token expired` |
| 授权通过但工具失败（send_email 缺 body） | Gateway 授权“通过”；工具执行 `FAILED`、`TOOL_EXECUTION_FAILED`、`executed=false` |

补充检查：

- `localStorage.length=0`、`sessionStorage.length=0`；URL 为 `/authorization`，不含 Token。
- 页面默认 Token 文本为掩码；验证输入为密码型。
- 四档 `document.documentElement.scrollWidth === clientWidth`：1920 / 1366 / 1024 / 768 均无页面横向溢出。
- 控制台：核心正向流程 0 个 JS/pageerror；刻意触发 INVALID/EXPIRED 时浏览器对真实 400 响应各记录 1 条 “Failed to load resource”，共 2 条，无未捕获异常。

## 7. 测试与构建

### 7.1 前端单元/组件/路由

`npm test`：**42 passed / 6 files**

| 文件 | 数量 | 覆盖 |
| --- | ---: | --- |
| `tests/authorization.test.ts` | 13 | CSV/JSON 解析、Token 掩码、签发成功/失败、不写 storage、VERIFIED/INVALID/EXPIRED/ERROR、错误脱敏、DENIED 与 FAILED 区分、EXECUTED/UNKNOWN、二次确认前不发请求、取消、清空 |
| `tests/router.test.ts` | 4 | `/authorization` 路由、认证守卫、根重定向、已认证登录跳转 |
| `tests/dashboard.test.ts` | 5 | Dashboard 原有回归保持 |
| `tests/aggregate.test.ts` | 13 | Dashboard 统计口径回归保持 |
| `tests/components.test.ts` | 3 | 共享标签/空态回归保持 |
| `tests/auth.test.ts` | 4 | 登录 Token 内存/清除回归保持 |

`npm run build` 成功：

- AuthorizationView JS 28.85 KB、CSS 10.50 KB；
- 入口 68.44 KB；Element Plus 392.87 KB；ECharts 492.56 KB；
- 未新增依赖。

### 7.2 后端

本阶段未修改后端，因此未重跑 DeepSeek/E5，也未重新执行后端 pytest；沿用上一阶段 `122 passed / 1 skipped` 作为回归基线。Authorization 通过真实 Uvicorn 请求验证接口行为。

## 8. 运行截图

所有截图来自真实运行页面；Token 已默认掩码，不含完整有效 Token。目录：`docs/baseline/phase6/authorization/`。

### 8.1 1920×1080

![Authorization 1920 空状态](authorization-1920.png)

![Authorization 1920 签发与验证](authorization-issued-1920.png)

### 8.2 1366×900

![Authorization 1366 空状态](authorization-1366.png)

![Authorization 1366 签发与验证](authorization-issued-1366.png)

![Authorization 1366 二次确认](authorization-confirm-1366.png)

![Authorization 1366 执行完成](authorization-executed-1366.png)

![Authorization 1366 重放拒绝](authorization-denied-1366.png)

![Authorization 1366 INVALID](authorization-invalid-1366.png)

![Authorization 1366 EXPIRED](authorization-expired-1366.png)

![Authorization 1366 授权通过但执行失败](authorization-failed-1366.png)

### 8.3 1024×768

![Authorization 1024 空状态](authorization-1024.png)

![Authorization 1024 签发与验证](authorization-issued-1024.png)

### 8.4 768×1024

![Authorization 768 空状态](authorization-768.png)

![Authorization 768 签发与验证](authorization-issued-768.png)

## 9. 状态清单

| 能力 | IMPLEMENTED | TESTED | VERIFIED | 说明 |
| --- | --- | --- | --- | --- |
| Token 签发 | 是 | 是 | 是 | 真实 API + 浏览器 |
| 权限声明展示 | 是 | 是 | 是 | 真实字段；缺失显示未提供 |
| Token 验签 VERIFIED/INVALID/EXPIRED | 是 | 是 | 是 | 真实 verify 响应 |
| Gateway ALLOWED/DENIED | 是 | 是 | 是 | 真实 Gateway 响应 |
| 工具 EXECUTED | 是 | 是 | 是 | 真实 read_file |
| 工具 FAILED | 是 | 是 | 是 | 真实 send_email 缺 body |
| OUTCOME_UNKNOWN | 是 | 是 | 否 | 仅单元分类；普通 UI 无法稳定构造审计写入失败 |
| Token 不持久化/不泄露 | 是 | 是 | 是 | storage/URL 检查；截图掩码 |
| 四档响应式 | 是 | — | 是 | scrollWidth 检查 + 截图 |
| 测试/build | 是 | 是 | 是 | 42 passed；build 成功 |
| **本阶段验收** | — | — | — | **COMPLETED（除 OUTCOME_UNKNOWN 浏览器实测）** |

## 10. GAP 与未实现能力

1. **GAP-09 tool 错误码**：Token 不含 tool 时后端返回 `AUTH_SCOPE_DENIED` + `tool not allowed`，没有独立 `AUTH_TOOL_DENIED`；前端按真实 code 展示，不伪造。
2. **GAP-10 max_uses/nonce**：同一 Token 同一 tool 只允许一次成功 nonce 授权；`max_uses>1` 不能实现同一 tool 重复调用，第二次先触发 `AUTH_REPLAY_DETECTED`。页面明示，不把 `max_uses` 宣传为可重复调用。这是后端当前行为，本阶段未修改后端。
3. **OUTCOME_UNKNOWN 不可稳定构造**：需要审计写入失败/执行结果未知等异常路径；普通 UI 无法安全触发。已有 `classifyGatewayEnvelope`/`gatewayWasAuthorized` 单元测试，但未做浏览器实测。
4. **无 `iat`/`nonce` 返回**：页面显示“未提供”，不构造默认值。
5. **无独立 Token 列表/撤销接口**：本阶段不展示历史 Token 管理，只处理当前内存 Token。
6. **负向控制台日志**：INVALID/EXPIRED 是真实 400，浏览器会记录网络错误；不是 JS 异常，也不影响页面状态。

## 11. 结论

Authorization 页面已完成真实签发、真实验签、真实 Gateway 授权/执行、二次确认、Token 内存保护与四档响应式验收。`VERIFIED` 与 Gateway 授权、Gateway 授权与工具执行结果均已分开呈现；未通过前端模拟补齐后端能力。除 `OUTCOME_UNKNOWN` 仅单元验证外，本阶段达到 COMPLETED。
