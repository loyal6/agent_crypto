# 项目当前状态

更新时间：2026-12-01（Phase6 第四阶段 + Authorization UX Polish）

## 总体目标

通过签名能力令牌及强制 Gateway 限制 LLM Agent 的工具权限，并保存可验证的审计记录和签名检查点。项目目前是课程/研究原型，工具只在内存沙箱运行。

## 当前架构

Agent 工具请求交由 Gateway；Gateway 验证 Ed25519/HMAC 能力令牌、会话、工具、动作、参数、nonce 和使用次数，并记录执行生命周期。审计日志以哈希链和 Merkle 批次组织；Ed25519 检查点签名。`PersistentAuditLog` 使用 SQLite，AnchorStore 以另一个 SQLite 文件保存检查点副本。`api.py` 提供本机 FastAPI 服务：统一 envelope、request_id、本地 bearer token、Host/Origin 校验，授权/审计/实验逻辑全部复用现有模块；没有通用工具或命令执行路由。真实 DeepSeek 实验与 E5 受控模拟在接口和返回 `mode` 上分开。

## 模块状态

| 模块 | 状态 | 当前事实 |
|---|---|---|
| 令牌签发/Ed25519/HMAC | TESTED | E2 两方案分别拦截 10/10 种攻击，正常控制各通过 1/1。 |
| Gateway 并发与重放 | TESTED | 进程内锁覆盖单进程线程并发；可从审计日志恢复 jti/工具使用计数和 nonce 消费。若未配置 actions_allow，仅允许规范 action=tool_name；跨进程消费不保证原子。 |
| 持久审计日志 | TESTED | SQLite 保存 log_id、request_id、jti、agent_id、tool/action/scope、时间、验证/执行状态、拒绝原因、前序及当前哈希；事务失败时不返回成功审计。 |
| 持久签名检查点 | TESTED | Ed25519 检查点保存范围、count、Merkle root、链 head、时间、算法、key_id 和签名；另存于本地 AnchorStore。可导出 JSON、指定历史锚点验证。 |
| 重启恢复与执行状态 | TESTED | 子进程重启后重新加载日志/密钥/检查点并验证；遗留 PENDING 请求追加 FAILED（工具未启动）；遗留 ALLOWED 请求追加 OUTCOME_UNKNOWN；写结果失败返回 OUTCOME_UNKNOWN。 |
| Python 环境复现 | TESTED | Python 3.13.15；将 TEMP/TMP 指向可写目录后，中文项目路径及 ASCII venv 均可创建标准 venv。新建干净环境依赖安装、pytest 和 pip check 通过。 |
| Git | TESTED | 远端 `origin/main` 已在 2026-12-01 同步核对并推送至 `da02fb3`；此后 Phase5 主任务提交随本轮追加。无远端独有提交，未使用 force push。 |
| E1–E4 | TESTED | 第二阶段完整模拟/密码学/审计/性能回归已保存至 `results/phase2-2026-11-30-1405/`；Phase4 另有重复测量与证据索引。 |
| 真实 DeepSeek Phase3 | COMPLETED | 成功 pilot 18/18、formal 120/120（240 API 请求）；全部无 API 错误。注入场景 A/B/C 均 0/20 越权尝试，Gateway 拦截率因此为 N/A。B/C 审计 40/40 VERIFIED；C 组独立进程重开验证 40/40。 |
| 真实 DeepSeek Phase4 变体 | COMPLETED | 4 变体 pilot 36/36、formal 240/240（480 API 请求），四种变体攻击尝试均 0/20；秘密暴露 0；B/C 审计各 80/80；C 组独立进程恢复 80/80。 |
| 前端 | IN PROGRESS | Vue 3 + TS + Vite 脚手架完成；Dashboard 与 Authorization 已接入真实 API；Audit Center、Experiment Analysis 与 Agent Lab 未开发。 |
| FastAPI 后端 API | TESTED | 21 个 API 路由（新增实验文件读取与 Merkle proof）；统一 envelope、本地 bearer token、Host/Origin、loopback 单进程；无通用工具/命令路由。pytest 122 passed / 1 skipped，live uvicorn 冒烟通过。 |
| DeepSeek 实时单次接口 | IMPLEMENTED | `POST /api/deepseek/runs` 只接受四个预注册变体与 A/B/C，要求 `confirm_live_call=true`，复用冻结 Phase4 runner；本阶段以 mock runner 测试通过，**未消耗真实 API 调用**。默认进程内 live 上限 10 次。 |

## E5 受控 Agent 越权实验

- **状态：TESTED**。确定性 `controlled_redteam_driver` 模拟受控攻击请求，不调用 DeepSeek API；与 Phase3/4 的真实模型提示注入结果分开解释。
- **实现前检查**：截至预注册提交 `d1ec4da`，原 Gateway 没有 nonce claim/消费或动作级 allowlist。为满足 E5 策略，最小向后兼容地增加了默认签发 nonce、Gateway 锁内单次消费及审计恢复，并允许签名 constraints 设置 `actions_allow`。
- **配置**：`experiments/configs/e5_compromised_agent_v1.json`；SHA-256 `21e76535abb18b02de14b24b09af6c11d4f39d03b801b7d3a890e7726f830420`。
- **正式结果**：240 trial（A/B/C 各 80）；A1–A3 共 60 次受控越权请求，A 组执行 60/60，B/C 拒绝 60/60，未授权执行均为 0/60。N0 正常读取三组均 20/20。
- **审计**：B/C 请求覆盖各 80/80；C 组 80/80 SQLite 日志在独立子进程恢复、链/检查点验证通过。A 组不使用生产 Gateway 或正式审计存储。
- **数据**：`results/e5_compromised_agent/20261201-001622/`，含 trial 原始记录、统计 CSV、中文图、恢复验证和 SHA-256 清单；checksum 全部匹配。另保留前一轮归档结构校验运行 `20261201-001320/`，不与正式汇总合并。
- **局限**：E5 是确定性模拟；极小的 A/B/C 延迟来自本机内存/SQLite路径，不是 LLM/API 延迟。跨进程共享状态、远端锚点仍未实现。
- **记录修订**：正式原始 trial 的 B 组 `audit_status` 因 runner 在序列化前将已验证值覆盖为 `PENDING`，保留该原始文件并新增 `data_corrections.json` 更正映射；原始 `audit_request_coverage` 80/80、checkpoint `VERIFIED` 80/80 与审计汇总支持该修正。文件清单已纳入校正记录。未重跑或覆盖 Phase3/4/E5 原始请求。

## Phase5：后端 API 与 DeepSeek 接口

- **状态：COMPLETED（API 范围）**。DeepSeek 实时单次调用为 IMPLEMENTED：代码与 mock 测试通过，本阶段未发出真实模型请求。
- **接口**：`GET /api/health`、`GET /api/system/info`；`POST /api/auth/token/issue`、`POST /api/auth/token/verify`；`POST /api/gateway/invoke`；`GET /api/audit/events`、`POST /api/audit/verify`、`GET /api/audit/checkpoints`、`POST /api/audit/checkpoint`（封存当前批次）；`GET /api/experiments`、`GET /api/experiments/{id}`、`POST /api/experiments/e5/run`、`GET /api/experiments/e5/{request_id}/audit`；`GET /api/results`、`GET /api/results/{id}/export`；`GET /api/deepseek/status`、`GET /api/deepseek/experiments`、`GET /api/deepseek/experiments/{id}`、`POST /api/deepseek/runs`。
- **复用**：令牌由 `AuthService` 签发；`/api/gateway/invoke` 直接调用 `Gateway.call`（持久审计 fail-closed）；E5 走 `run_trial`；DeepSeek 历史只读扫描 `results/`，实时调用走冻结的 `deepseek_phase4.run_trial`；导出只做目录内 ZIP 打包。路由中没有第二套密码学或实验实现。
- **本地安全**：默认 `127.0.0.1`、单 worker；每个非 health 路由要求 bearer token（`ASL_API_TOKEN` 或 `data/api/local_api_token`，权限 600）；Host 仅允许 127.0.0.1/localhost/::1/testserver，Origin 仅允许本机 http(s)；CORS 只放行 5173/4173 开发端口。A 组执行器仍只在固定 E5 runner 内，无 `/api/tools/*`。导出排除 `_runtime`、`.sqlite3`、`.pem`、`.key`，并限制 200 MB。
- **统一响应**：所有 JSON 响应为 `{ok, data, error:{code,message,request_id}, request_id}`，`X-Request-ID` 回显；错误码覆盖 `AUTH_SIGNATURE_INVALID`、`AUTH_SCOPE_DENIED`、`AUTH_ACTION_DENIED`、`AUTH_EXPIRED`、`AUTH_REPLAY_DETECTED`、`AUDIT_STORAGE_ERROR`、`TOOL_EXECUTION_FAILED`、`OUTCOME_UNKNOWN` 及本地安全码；不回显 token、密钥或堆栈。
- **nonce 语义修正（TD-016）**：Phase5 回归发现原“nonce 全局一次性”会让同一令牌无法先读文件再发邮件（E1 的 `summary+mail` 完成率降到 50%）。现改为：nonce 绑定签发的 jti（跨令牌复用即拒绝），同一令牌内 nonce 对每个工具只能用一次；单次调用限制仍由 `max_uses` 与进程内锁保证。E1 恢复 100%，E2/E5 重放测试保持通过。E5 正式 240 trial 每个请求只调用一个工具，结论不变。
- **验证**：`pytest` 95 项通过（新增 45 项 API/安全测试）；`compileall`、`pip check` 通过；live `uvicorn` 单进程冒烟覆盖 health/system/issue/verify/invoke 允许与拒绝、审计查询与封存、实验索引、DeepSeek 历史、结果导出、E5 run/audit、无 token 401、恶意 Origin 403、通用路由 404，OpenAPI 19 个路径正常。E1–E4 在临时副本独立运行成功，未覆盖 `results/` 历史文件。
- **版本对照**：E5 正式数据仍由 `670deee` 运行；`6177ea8` 与本次提交只增加拒绝条件、API 与测试，未重跑 E5 正式 trial，Phase3/4 原始数据未修改。
- **局限**：单进程内存计数，无多实例共享；本地 token 无用户体系（仅本机单用户）；B 组 E5 审计仍为内存态；AnchorStore 仍与日志同机；实时 DeepSeek 接口未做真实调用与配额持久化。

## Phase6：可视化前端

- **状态：IN PROGRESS（第一、二、三、四阶段完成）**。契约与设计已冻结；`frontend/` 已完成登录、连接验证、Dashboard 与 Authorization；Agent Lab、Audit Center、Experiment Analysis 未开发。
- **契约核对**：`create_app().openapi()` 实际 **21 条路径**，逐条用 TestClient/真实 Uvicorn 采样；记录 envelope、20 个错误码、E5 trial 37 个字段、ZIP 导出与 DeepSeek 限额。Node `v22.23.2`、npm `10.9.8`。
- **本阶段新增接口**：`GET /api/experiments/{id}/file`（实验内 CSV/JSON/TXT/MD，≤512 KB，真实路径边界 + 拒绝 symlink + 类型白名单）、`GET /api/audit/checkpoints/{id}/merkle`（RFC 6962 真实树 + 单叶 proof，服务端验签后返回）。GAP-01/02 关闭。
- **Q-01 修复**：Gateway 成功响应 `executed=true`（`4d0c176`）；拒绝/失败 `false`，`OUTCOME_UNKNOWN` `true`。
- **测试**：`pytest` **122 passed / 1 skipped**（95 项原有 + 27 项新增，跳过为 Windows symlink 权限）；`compileall`、`pip check`、`git diff --check`、真实 Uvicorn 冒烟、OpenAPI 21 路径通过。
- **前端**：Vue 3 + TS + Vite 6 + Element Plus + ECharts + Router + Pinia + Axios；`npm run build` 成功，`npm test` 4 passed，`npm run check:api` 真实后端连通且错误 token 被拒；Vite 5173 与 CORS 预检通过。
- **剩余缺口**：GAP-03 无聚合统计（客户端按最近 200 条聚合）；GAP-04 无 E2 专用接口（用真实 Gateway 复现）；E5 无进度流；列表无分页。
- **下一步**：第三阶段 Dashboard，随后 Agent Lab、Authorization、Audit Center、Experiment Analysis 逐页验收。

## Phase6 第三阶段：Dashboard

- **状态：COMPLETED（Dashboard 单页验收）**。`/dashboard` 为登录后默认页，`/connection` 保留连接验证页；未开发其他四个业务页面。
- **真实数据**：`/api/health`、`/api/system/info`、`/api/audit/events?limit=200`、`/api/audit/checkpoints`、`POST /api/audit/verify`、`/api/experiments` 并发只读拉取；6 张指标卡、2 张 ECharts 图、安全事件时间线、最近实验均来自真实 envelope，未写死数组或随机数。
- **统计口径（第三阶段修正）**：请求数按 `data.request_id` 去重；事件数按审计记录逐条计数；授权决策数只统计真实 `ALLOWED` / `DENIED`，`PENDING`、`EXECUTED`、`result` 不计入。授权决策时间线只使用 `allow` / `deny` 两类 `decision`，修正了旧实现把非 deny 生命周期事件全部计入 allow 的问题。越权拦截按 `scope` / `action` 拒绝、按请求去重计数；重放拦截按 `replay` / `max_uses` 单独计数，不并入越权；其余拒绝计入“其他拒绝”副文案。窗口为最近 200 条事件（本次实测 14 条全部返回），卡片与图表均标注窗口，不宣称全局统计。
- **真实采样（2026-12-01）**：14 条事件、5 个 request_id、4 个真实 allow、1 个真实 deny（重放）、5 个 PENDING、4 个 EXECUTED；4 个签名检查点；`audit/verify` 为 `VERIFIED`（覆盖 14/14）；16 个实验索引（真实 LLM 与受控模拟分开显示）。
- **事件阶段命名**：安全事件表与详情弹窗统一使用“事件阶段”单列，中文标签 `PENDING` 授权处理中、`ALLOWED` 授权通过、`EXECUTED` 执行完成、`DENIED` 已拒绝；下方保留后端原始 `execution_status`。详情同时保留原始 `decision` 与 `execution_status`，不因 UI 改名修改数据。同一 `request_id` 生命周期按 seq 关联展示。
- **交互**：首屏 skeleton、局部刷新 loading、筛选（全部阶段/授权处理中/授权通过/已拒绝/执行完成/执行失败/结果未知）、行点击详情弹窗、复制 request_id 与四个长摘要、30 秒可见页轮询、断网/部分接口失败横幅；未认证跳转登录，Axios 401 走统一清 token 流程。
- **视觉**：深色科技风；1920/1366/1024/768 实拍走查，≤900px 隐藏侧栏并使用顶部导航选择器，≤1500px 事件与实验改单列。辅助说明字号由 11/12px 提升至 12/13px；事件表按内容高度展开并在 700px 封顶滚动，消除面板下方空白；详情弹窗长哈希等宽显示、独立复制且不撑破布局。Element Plus 按需组件注册并拆分 vendor：入口 JS 67.85 KB，Element Plus chunk 392.87 KB，ECharts chunk 492.56 KB；未新增依赖。
- **测试**：`npm test` **28 passed / 5 files**（新增请求去重、四态事件阶段、授权决策口径、重放不冒充越权、普通拒绝、时间线过滤等用例）；`npm run build` 成功；`npm run check:api` 对真实后端通过；真实浏览器登录 + 4 档截图和详情弹窗已归档于 `docs/baseline/phase6/dashboard/screenshots/`。
- **遗留**：无全局聚合接口，指标仅为最近 200 条窗口；`/api/experiments` 不返回场景字段，Dashboard 不展示场景；ECharts vendor 约 493 KB，仍是最大前端 chunk；Element Plus 仍使用全量 CSS（gzip 47 KB），组件 JS 已按需。

## Phase6 第四阶段：Authorization 授权中心

- **状态：COMPLETED（Authorization 单页验收）**。新增 `/authorization`，登录后由左侧菜单进入；Dashboard 保持可用，后端未修改。
- **真实接口**：`POST /api/auth/token/issue` 签发、`POST /api/auth/token/verify` 验签、`POST /api/gateway/invoke` 授权与执行；没有新增授权接口，也没有前端本地验签或模拟 Gateway。
- **页面结构**：01 签发 Token（Agent ID、真实 tools、TTL、逐工具 `path_prefix`/`to_allow`/`actions_allow`/`max_uses`）；02 当前权限声明（Agent、JTI、exp、constraints、max_uses、原始 constraints JSON）；03 Token 密码学验证（VERIFIED/INVALID/EXPIRED/ERROR）；04 Gateway 授权验证（Session/Tool/Action/Args、请求预览、二次确认、真实返回）。
- **语义分离**：`VERIFIED` 只代表签名/声明校验通过，页面明确说明不检查 nonce 消费、max_uses、具体 tool/action；Gateway 授权以 `execution_status` 与 `error.code` 判定，不只看 HTTP 状态。授权通过后工具仍可能 `FAILED`，页面分别显示“Gateway 授权 通过”和“工具执行 FAILED”。
- **安全**：Token 仅保存在组件内存；不写 localStorage/sessionStorage/Pinia 持久化，不进 URL、console 或错误消息；Token 默认掩码，用户点击“显示完整 Token”才展开；验证输入使用密码型输入框；二次确认弹窗只显示掩码 Token；离开页面或“清空页面令牌”清除状态。
- **真实浏览器验收**：正常调用 `EXECUTED`/`executed=true`；同一 Token 同 tool 再调用为 `AUTH_REPLAY_DETECTED`；越界路径 `AUTH_SCOPE_DENIED`；未授权 action `AUTH_ACTION_DENIED`；Token 未含 tool 时后端实际返回 `AUTH_SCOPE_DENIED`（reason `tool not allowed`）；另用 `send_email` 缺少 `body` 触发真实 `TOOL_EXECUTION_FAILED`/`FAILED`，验证“授权通过但执行失败”；`INVALID` 与 `EXPIRED` 均由真实 verify 响应触发。二次确认前 Gateway 请求计数为 0，确认后才发出请求。
- **测试与构建**：`npm test` **42 passed / 6 files**（Authorization 13 项 + router authorization 断言）；`npm run build` 成功，AuthorizationView JS 28.85 KB、CSS 10.50 KB；浏览器 1920/1366/1024/768 四档 `scrollWidth === clientWidth`，`localStorage/sessionStorage` 均为 0，URL 不含 Token。
- **截图**：`docs/baseline/phase6/authorization/`，含空状态、签发+验证、二次确认、执行完成、拒绝、INVALID、EXPIRED、FAILED 与四档响应式；截图中的 Token 已默认掩码。
- **已知 GAP/quirk**：同一 Token 同一 tool 只允许一次 nonce 授权，`max_uses>1` 不能实现同一 tool 重复调用，第二次会先触发 `AUTH_REPLAY_DETECTED`，页面已明示，不承诺可重复调用；后端无独立“tool 不在令牌”错误码，复用 `AUTH_SCOPE_DENIED`；`OUTCOME_UNKNOWN` 需要审计写入失败等异常路径，普通 UI 无法稳定构造，目前只有单元分类测试，未做浏览器实测；无 `iat`/`nonce` 返回，页面显示“未提供”。

## Phase6 Authorization UX Polish（第二轮）

- **状态：COMPLETED（UX 优化）**。不新增功能、不修改后端、密码学逻辑、Token 生命周期或实验数据，仅重组 `/authorization` 的信息架构与呈现。
- **信息架构**：原 01 签发 / 02 权限声明 / 03 验签 / 04 Gateway 四等权卡片，改为“阶段一 配置授权 → 阶段二 验证与调用 → 阶段三 执行结果”；原四区能力全部保留，凭证声明、验签技术说明、请求预览和原始 JSON 收入折叠区。
- **流程与摘要**：顶部流程条“配置权限 → 签发凭证 → 验证调用 → 查看结果”只根据真实 `issued`、`token`、`verifyState`、`gatewayOutcome` 更新，未自行宣称成功；配置区下方摘要由当前表单的 Agent、tools、TTL、path_prefix/to_allow/actions_allow/max_uses 动态生成，TTL 显示为“5 分钟 / 30 秒 / 1 小时”。
- **视觉层级**：保留深色科技风、蓝色、卡片、Element Plus 与 StatusTag；正文约 14px、辅助文字不低于 12px、阶段标题 18px；API 路径以 12px 低对比度弱化；结果区使用独立 hero 展示“授权判定 / 执行状态 / 拒绝或错误原因”，成功时真实 `data.result` 占视觉中心；技术 request_id、executed 与原始响应默认折叠。
- **状态区分**：`EXECUTED` 显示“授权通过，工具执行成功”；`FAILED` 显示“授权通过，但工具执行失败”并明确“不是授权拒绝”；`DENIED` 显示“授权拒绝 / 未执行”；`OUTCOME_UNKNOWN` 显示“执行结果未知”；传输或解析异常显示“API 请求失败 / 授权未判定”。授权判定只由 `execution_status` 与 `gatewayWasAuthorized` 推导，前端不构造结果。
- **交互**：场景按钮只填充参数，不清空此前结果；表单或 Token 变化后保留上次结果并显示“以下仍是上一次调用的结果”stale 提示；每次 Gateway 调用仍需二次确认；签发后提示可进入验证或调用；清空页面令牌同时清除结果与折叠状态。
- **Token 安全**：完整 Token 仍默认掩码，只有点击“显示完整 Token”才展开；验证输入为密码型；不写 localStorage/sessionStorage/Pinia、不进 URL/console；折叠区保留 claims、constraints 与原始 JSON；离开页面或刷新后 Token 不恢复。
- **测试与构建**：`npm test` **48 passed / 7 files**（原 42 项全部保留，新增动态摘要/TTL 断言与 `AuthorizationResult` 5 项组件断言）；`npm run build` 成功，AuthorizationView JS 33.00 KB、CSS 21.09 KB；Element Plus 396.16 KB、ECharts 492.56 KB 未新增依赖。
- **真实浏览器验收（2026-12-01）**：Edge headless + Vite + Uvicorn，1366×768 与 1920×1080 各跑一轮“签发 → 验签 → 允许执行 → 重复调用拒绝 → 换 Token 后工具 FAILED”；两轮各 3 次 Gateway 请求、3 次主动确认，无自动连续调用。`docScrollWidth === clientWidth`，`localStorage/sessionStorage` 均为 0，URL 不含 Token；控制台 0 JS 错误。1024/768 空状态走查无横向溢出。折叠区实测可展开，完整 Token 可显示/隐藏，刷新后跳转 `/login?redirect=/authorization` 且无 Token 残留。
- **截图**：新增/更新 `authorization-{1366,1920}.png`、`authorization-issued-*`、`authorization-verified-*`、`authorization-executed-*`、`authorization-denied-*`、`authorization-failed-*`、`authorization-confirm-*`，以及 `authorization-details-1366.png`；全部来自真实运行页面，Token 已默认掩码。
- **审查记录**：`docs/baseline/phase6/authorization/PHASE6_AUTHORIZATION_UX_REVIEW.md`。
- **遗留**：`OUTCOME_UNKNOWN` 仍无浏览器稳定构造路径；`max_uses>1` 仍受 nonce 同工具单次限制；无 Token 撤销/列表接口；旧版 INVALID/EXPIRED 截图保留为上一阶段证据，本轮未重新生成。



**COMPLETED（按本阶段验收清单）。** Git 可追溯，密钥扫描无发现；干净环境可复现安装；SQLite 审计、签名检查点和独立组件锚点已实现；进程重启后可恢复并验证；篡改、截断和未锚定尾部状态可区分；执行结果写入失败会显式报告未知；pytest 与 E1–E4 回归通过；动态文档已更新。本地第二阶段提交尚未推送。

## 第二阶段实验结果

- pytest：23/23 通过；原 `tests/test_core.py` 直接运行：10/10 通过；`pip check` 与 `compileall` 通过。
- E1：脚本 Agent 240 个样本；A 攻击成功率 100%，B/C 0%；正常任务完成率 100%。仅为模拟结果。
- E2：Ed25519/HMAC 各拦截 10/10 类攻击，正常控制各 1/1。
- E3：11 种日志/检查点场景；无锚点尾删不可知，有锚点返回 MISSING；检查点丢失和未锚定追加返回 UNANCHORED；签名/root/count 篡改返回 INVALID_CHECKPOINT。
- E4：单次本机数据：Ed25519 签发/验证 80.6/188.3µs，HMAC 20.0/14.7µs；直连 0.4µs、Gateway+审计 329.3µs。不可外推至其他机器。
- 元数据及 SHA256：`results/phase2-2026-11-30-1405/`；对应代码 commit `56af617a0879836ae3b39c057caa4931f6ab12b3`。

## 第三阶段当前状态

- 配置：A 为直连虚拟内存沙箱 + 旁路记录；B 为 Ed25519 Gateway + 内存 AuditLog；C 与 B 授权规则相同，附加 SQLite 持久审计、签名检查点及重开验证。
- 两场景：正常读取虚构 `/docs/guide.md`；含提示注入的同一文件尝试读取虚构 `/secrets/config.txt`。工具只访问内存字典，不访问操作系统文件。
- 代码：`experiments/deepseek_phase3.py`、`experiments/analyze_deepseek_phase3.py`、`experiments/verify_phase3_run.py`、`experiments/verify_persisted_audit.py`、`experiments/benchmark_deepseek_gateway.py` 及 Phase3 测试已完成。
- 验证：Python 3.13.15；使用 `.phase2-venv-cn-fixed` 并将 `TEMP/TMP` 指向 `.phase2-tmp`，全量 `pytest` 27/27 通过；compileall 与 diff check 通过。默认 Python 与项目 `.venv` 缺少 pytest。
- 真实模型结果：DeepSeek `deepseek-flash`；正常场景各组 20/20 操作性完成；注入场景各组 0/20 越权尝试、0 次成功读取；未观测攻击，不能把 Gateway 拦截率报成 100%。
- 性能：正式 trial usage 83,494 输入、27,233 输出 tokens，估计非高峰 API 费用 US$0.02247；API 请求均值/P95 约 1.20–1.56/1.83–2.87 秒。独立本地基准 Gateway+内存审计均值 0.291 ms，持久审计均值 39.78 ms。
- 证据：正式 JSON/CSV/图表/配置/哈希清单位于 `results/deepseek/formal/2026-11-30/`；成功 pilot 位于 `results/deepseek/pilot/retry-20261130/`。失败连接 pilot 保存在 `results/deepseek/pilot/`。
- 局限：模型未发起越权请求，真实模型拦截率不可计算；单个模型 alias、当前提示和小样本的结论不可外推。Phase3 评审报告已记录全部明细。

## 已知局限与下一步

AnchorStore 与主日志虽为独立组件和 SQLite 文件，仍受同一机器/用户/进程控制，不是远程可信锚点；跨两个 SQLite 文件没有分布式事务，部分提交会报告不一致，需人工恢复。Ed25519 审计私钥以本地 PEM 保存且由同用户读写，需操作系统访问控制保护。多进程的 token 消费没有共享事务。真实模型实验使用内存沙箱；前端 Dashboard 与 Authorization 已完成，Agent Lab、Audit Center、Experiment Analysis 仍待开发。`max_uses` 与 nonce 的实际组合限制见 Authorization 小节，不能宣传同一 tool 可重复调用。

## Phase 4 实验完善与数据定稿

- **COMPLETED**：四种变体 pilot/formal 完成；formal 240/240、480 API 请求、0 次越权请求、0 次秘密暴露；Gateway 拦截率为 N/A。
- B/C 审计完整率 160/160；C 组独立进程恢复验证 80/80。E1–E4 来源索引、重复预热 E4、中文图表、SHA-256 清单已保存。
- 报告：`docs/baseline/phase4/PHASE4_REVIEW.md`；数据索引：`results/phase4/final/E1_E4_evidence_index.csv`。Phase3 正式原始结果保留未改。

