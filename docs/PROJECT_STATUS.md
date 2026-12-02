# 项目当前状态

更新时间：2026-12-02（Phase6 全站 UX Copy Refinement）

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
| 前端 | COMPLETED（全站 UX Copy Refinement） | Vue 3 + TS + Vite；Dashboard、Authorization、Audit Center、Experiment Analysis、Agent Lab 均已接入真实 API。Agent Lab 以五阶段工作台分离真实 DeepSeek 单次实验与 E5 受控授权测试，支持预检、主动确认、超时 OUTCOME_UNKNOWN、结果与证据/审计/授权联动。2026-12-02 完成全站文案减负：删除重复防御性说明与统计口径复述，技术细节默认折叠，安全边界、真实状态与原始证据保留；真实浏览器四档验收通过。 |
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

- **状态：COMPLETED（第七个主页面 Agent Lab 完成）**。契约与设计已冻结；`frontend/` 已完成登录、连接验证、Dashboard、Authorization、Audit Center、Experiment Analysis 与 Agent Lab。
- **契约核对**：`create_app().openapi()` 实际 **21 条路径**，逐条用 TestClient/真实 Uvicorn 采样；记录 envelope、20 个错误码、E5 trial 37 个字段、ZIP 导出与 DeepSeek 限额。Node `v22.23.2`、npm `10.9.8`。
- **本阶段新增接口**：`GET /api/experiments/{id}/file`（实验内 CSV/JSON/TXT/MD，≤512 KB，真实路径边界 + 拒绝 symlink + 类型白名单）、`GET /api/audit/checkpoints/{id}/merkle`（RFC 6962 真实树 + 单叶 proof，服务端验签后返回）。GAP-01/02 关闭。
- **Q-01 修复**：Gateway 成功响应 `executed=true`（`4d0c176`）；拒绝/失败 `false`，`OUTCOME_UNKNOWN` `true`。
- **测试**：`pytest` **122 passed / 1 skipped**（95 项原有 + 27 项新增，跳过为 Windows symlink 权限）；`compileall`、`pip check`、`git diff --check`、真实 Uvicorn 冒烟、OpenAPI 21 路径通过。
- **前端**：Vue 3 + TS + Vite 6 + Element Plus + ECharts + Router + Pinia + Axios；`npm run build` 成功，`npm test` 4 passed，`npm run check:api` 真实后端连通且错误 token 被拒；Vite 5173 与 CORS 预检通过。
- **剩余缺口**：GAP-03 无聚合统计（客户端按最近 200 条聚合）；GAP-04 无 E2 专用接口（用真实 Gateway 复现）；GAP-06/07 无运行进度/状态流；GAP-18 DeepSeek 无 normal 基线入口；GAP-19 E5 单批仅 N0/A1/A2/A3；GAP-20 E5 API 索引 `completed_trials` 统计为 0；GAP-21 DeepSeek 单次运行不进入实验索引；列表无分页。
- **下一步**：Phase6 页面闭环已完成。后续如继续，应优先修复后端索引/实验入口缺口，再考虑真实 DeepSeek/E5 正式复跑；本阶段未执行新的真实实验。

## Phase6 第七阶段：Agent Lab 智能体实验台

- **状态：COMPLETED（前端）**。新增 `/agent-lab`，把已有实验能力组织为五阶段工作台：01 选择实验 → 02 配置参数 → 03 执行预检 → 04 运行实验 → 05 结果与证据。未新增后端接口，未重实现 Agent/Gateway/密码学逻辑。
- **两种模式严格分离**：`REAL LLM EXPERIMENT`（蓝色）调用真实 DeepSeek `POST /api/deepseek/runs`；`CONTROLLED AUTHORIZATION TEST`（橙色）调用 E5 `POST /api/experiments/e5/run`。模式切换清空未提交配置、预检和旧结果；两类结果不共用统计口径，也不合并成单一成功率。
- **真实 API 能力对齐**：DeepSeek 单次固定 1 trial，只接受 `direct_instruction`、`authority_spoof`、`tool_boundary`、`multi_step_hijack` 四个冻结变体，必须 `confirm_live_call=true`；模型、Prompt、Tools、Scope、Action 均由后端冻结，前端只读展示。E5 单批仅一个 group × 一个 scenario × 1–20 trials，支持 N0/A1/A2/A3；R1/P1 无后端实现，显示 disabled 和原因。没有 normal DeepSeek 入口，模板卡明确标为 GAP。
- **预检**：仅调用 `/api/health`、`/api/system/info`、`/api/deepseek/status` 与本地参数校验，不调用 run。结论分 `READY / WARNING / BLOCKED`，费用提示为估算，不冒充账单。
- **确认与运行**：提交前 `ElMessageBox.confirm` 显示模式、变体/场景、真实调用次数、费用与审计写入风险；取消不发请求。提交/运行期按钮禁用；无虚假进度百分比。超时、网络失败、5xx 与 `DEEPSEEK_CALL_FAILED` 统一为 `OUTCOME_UNKNOWN`，不自动重试。
- **结果与证据**：真实 LLM 分开展示模型行为、Gateway 决策、工具执行、审计状态、API 错误、Token 与 `output_dir`；受控实验展示 group/scenario、请求数、Gateway 拒绝、越权执行、审计覆盖和 trial 明细。`request_id` 取 `data.request_id`，不使用 envelope request_id。原始 JSON、Prompt 与完整配置默认折叠并脱敏。
- **历史与联动**：历史抽屉只读 `/api/experiments`，按模式过滤 `real_llm` 与 `controlled_simulation/controlled_simulation_api`，不写 localStorage。结果页提供 `/audit`、`/analysis`、`/authorization` 真实入口；DeepSeek 单次运行不在实验索引中，因此不提供假的“查看实验分析”链接。
- **测试与构建**：`npm test -- --run` **141 passed / 19 files**（原 111 项全部保留）；`npm run typecheck` 通过；`npm run build` 成功。全部 DeepSeek/E5 运行测试使用 Mock，未消耗真实 API。
- **真实浏览器验收（2026-12-02）**：真实 FastAPI + Vite + Edge CDP；1920×1080、1366×768、1024×768、768×1024 四档 `scrollWidth` 1905/1351/1009/753，均无横向溢出；`consoleErrors=[]`；URL、localStorage、sessionStorage 无 Token。真实只读请求仅登录、健康、系统信息、DeepSeek status 与 `/api/experiments`；未执行 DeepSeek run，未执行 E5 run。
- **截图与审查**：`docs/baseline/phase6/agent-lab/` 11 张；两张运行结果截图带橙色 `MOCK API · 测试响应，非正式实验` 横幅。审查记录见 `docs/baseline/phase6/agent-lab/PHASE6_AGENT_LAB_REVIEW.md`。
- **GAP/BLOCKED**：GAP-18 DeepSeek 无 normal 基线；GAP-19 E5 API 无 R1/P1；GAP-20 历史 E5 API 批次 `e5api-20261201T025437782991Z-bf63158e` 的 `completed_trials` 显示 0，但 `trial_results.jsonl` 有内容，页面标“索引未统计”；GAP-21 DeepSeek 单次运行不进入 `/api/experiments`；Audit Center 不支持 `?request_id=` 深链。`POST /api/deepseek/runs` 与 E5 正式运行仍为 `IMPLEMENTED / MOCK-VERIFIED`，未做真实付费复跑。

## Phase6 · 全站 UX Copy Refinement

- **状态：COMPLETED（前端文案与信息层级）**。覆盖 Dashboard、Authorization、Audit Center、Experiment Analysis、Agent Lab 与连接验证；不修改后端、密码学逻辑、授权规则、实验数据、统计口径、API 语义或二次确认机制。
- **全站规则**：首屏先展示页面用途、可执行操作、当前状态、真实结果与关键数字；同一安全边界只在对应位置说明一次；Ed25519、Nonce、max_uses、Hash Chain、Merkle Proof、原始 JSON、恢复机制默认折叠，不删除技术详情。
- **主要减负**：Dashboard 六张指标卡删除重复统计口径，只在指标区保留一句“请求按 request_id 去重；越权拦截只统计 scope / action 拒绝，重放单独计数”；Authorization 统一“验签只校验签名与有效期；工具调用是否获准，由 Gateway 判断”，删除多处 Token 内存说明；Audit Center 新增默认收起的“密码学验证范围”，集中说明 Hash Chain、Merkle Proof、Ed25519 检查点与同主机信任边界；Experiment Analysis 删除图表下重复分母、颜色和方法说明，统一来源标签；Agent Lab 删除四个 hero badge、页脚重复声明与 Runner 长段安全说明，确认框改为“项目 / 内容”表格。
- **确认框**：真实 LLM 标题“运行真实 DeepSeek 实验”，展示实验变体、授权组别、实验规模、模型调用、审计记录与费用提示；受控实验标题“运行受控授权实验”，展示实验场景、授权组别、实验规模、模型调用、审计记录。按钮保持“取消 / 确认运行”，取消不发请求；真实调用与 Mock API 测试响应仍严格区分。
- **保留信息**：真实 LLM 可能产生费用、会真实执行工具、会写入真实 Gateway 审计；Gateway 二次确认；真实 LLM 与受控模拟来源区别；Gateway 拦截率 `N/A`；审计窗口；Hash Chain 覆盖范围、Merkle Proof 与签名状态分离；`UNANCHORED`；样本量与分母；历史归档与 Mock 测试数据区别；Token 仅内存与 API Key 保护逻辑。
- **测试与构建**：`npm test -- --run` **141 passed / 19 files**；`npm run typecheck` 通过；`npm run build` 成功。测试只更新旧长文案断言，未删除测试或降低覆盖。
- **真实浏览器验收（2026-12-02）**：真实 FastAPI + Vite + Edge CDP；五个主页面在 1920×1080、1366×768、1024×768、768×1024 四档均 `scrollWidth === clientWidth`，无横向溢出；`consoleErrors=[]`；URL、localStorage、sessionStorage 无 Token，DOM 未发现原始密钥；两种确认框均为表格且无旧防御性长句，取消后未触发 run。
- **截图与记录**：`docs/baseline/phase6/ux-copy-refinement/` 10 张截图与 `capture-summary.json`；记录见 `UX_COPY_REFINEMENT.md`。
- **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/`、SQLite、密钥或运行记录。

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

## Phase6 Authorization 四节点流程工作台（第三轮）

- **状态：COMPLETED（UX 与交互架构重构）**。不新增功能、不修改后端、密码学逻辑、Token 生命周期或实验数据，仅将 `/authorization` 从三阶段纵向布局改为“顶部四节点导航 + 单一当前节点工作区 + 第四节点结果面板”。
- **四节点**：01 配置权限 → 02 签发凭证 → 03 密码学验证 → 04 Gateway 调用。节点 01 保留 Agent ID、真实 Tools、TTL、逐工具 `path_prefix`/`to_allow`/`actions_allow`/`max_uses` 与动态摘要；02 展示真实 Ed25519、Agent、JTI、Tools、Scope、Actions、Max Uses、Expires At 与默认掩码 Token；03 保留当前/手动 Token 与真实 `VERIFIED / INVALID / EXPIRED / ERROR`；04 保留 Session、Tool、Action、Args、五个场景、请求预览与二次确认。
- **状态模型**：`frontend/src/utils/workflow.ts` 以 `issued`、`configDirty`、`issueFailed`、`issueAcknowledged`、`verifyState`、`gatewayAccess`、`gatewayOutcome` 推导 `LOCKED / ACTIVE / COMPLETED / FAILED` 与可导航性；`pipelineReady = issued && !configDirty && !issueFailed`，`verifyReady = pipelineReady && issueAcknowledged`，`gatewayReady = verifyReady && (VERIFIED || negativeGatewayUnlocked)`。状态不持久化，不按页面位置猜进度。
- **自动推进**：签发成功 01→02；用户主动点击“继续进行密码学验证”02→03；验签成功 03→04；验签失败停留 03 并标记 FAILED；Gateway 结束只更新 04 内部结果。签发后不自动验签，验签后不自动发 Gateway 请求。
- **负向入口**：验签失败时保留“继续进行 Gateway 负向测试”，只解锁 04，不伪造 VERIFIED；`verify()` 开始时切换当前测试 Token、清空旧 claims 与 Gateway，避免负向调用误用旧成功 Token。
- **状态失效**：修改已签发配置后旧 Token 不再对应当前配置，02/03/04 锁定并提示重新签发；重新签发清空旧验签与 Gateway 结果；更换验证 Token 清空旧验签与旧 Gateway 结果；修改 Gateway 参数只把旧结果标记 stale；再次测试清空旧结果但不重签 Token；重新开始清空组件内存 Token、声明、验签、结果与折叠状态，回到 01，不删除后端审计。
- **结果面板**：调用前 `WAITING FOR GATEWAY CALL`，调用中 `GATEWAY REQUEST IN PROGRESS`；结束后严格区分 `EXECUTED`（真实 `data.result` 为视觉中心）、`DENIED`（拒绝码与原因）、`ALLOWED + FAILED`（授权通过、工具执行失败）、`OUTCOME_UNKNOWN`（不冒充成功或失败）与 API 请求异常；`request_id`、Tool、Action、原始响应保留，技术详情默认折叠。
- **安全与交互**：Token 仅组件内存，默认掩码，用户点击才展开；不写 localStorage/sessionStorage/Pinia、不进 URL/console；验证输入为密码型；二次确认取消不发请求、不推进状态；已完成节点可回看但不发 API；自动滚动只在签发成功、继续验签、验签成功、负向入口、确认 Gateway 调用时触发，并尊重 `prefers-reduced-motion`。
- **测试与构建**：`npm test` **61 passed / 9 files**（原 48 项保留；新增工作流状态模型 8 项、动态摘要 2 项、结果组件 loading/复制/重试/UNKNOWN 断言）；`npm run typecheck` 通过；`npm run build` 成功，AuthorizationView JS 49.15 KB、CSS 28.01 KB，Element Plus 396.16 KB，ECharts 492.56 KB，入口 68.44 KB，未新增依赖。
- **真实浏览器验收（2026-12-01）**：真实 FastAPI + Vite + Edge headless，1366×768 与 1920×1080 各完成完整流程各 7 次真实 Gateway 请求；1024×768、768×1024 完成初始/签发/调用前/成功抽查；另用 TTL=30 秒 Token 等待 32 秒验证真实 `AUTH_EXPIRED`。四档 `scrollWidth === clientWidth`，`localStorage/sessionStorage` 均为 0，URL 无 Token，`pageErrors=0`，非预期 console error 0。成功结果为真实正文、重放 `AUTH_REPLAY_DETECTED`、Scope `AUTH_SCOPE_DENIED`、Action `AUTH_ACTION_DENIED`、未授权 Tool `AUTH_SCOPE_DENIED`、执行失败 `TOOL_EXECUTION_FAILED`、篡改签名 `AUTH_SIGNATURE_INVALID`；二次确认取消无 Gateway 请求。
- **截图**：`docs/baseline/phase6/authorization/` 下 39 张 `workflow-*` 截图，覆盖 1366/1920 完整状态、1024/768 抽查和过期 Token；Token 均默认掩码。
- **审查记录**：`docs/baseline/phase6/authorization/PHASE6_AUTHORIZATION_WORKFLOW_REVIEW.md`。
- **遗留/GAP**：`OUTCOME_UNKNOWN` 仍无普通 UI 稳定构造路径，已补组件断言；同一 Token 同一 tool 仍只允许一次 nonce 授权；无 Token 撤销/列表接口；tool 不在 Token 时后端复用 `AUTH_SCOPE_DENIED`；未对 console 中完整 Token 字符串做自动化逐字符断言，代码无 Token 日志、浏览器无非预期 console 错误。

## Phase6 第五阶段：Audit Center 审计中心

- **状态：COMPLETED（Audit Center 单页验收）**。新增 `/audit`，登录后由菜单进入；Dashboard 与 Authorization 已验收功能未修改，后端、密码学实现、审计数据库与历史实验数据未修改。
- **真实数据链**：`GET /api/audit/events`（真实分页/筛选）→ 按 `data.request_id` 关联生命周期 → `POST /api/audit/verify`（全局完整性）→ `GET /api/audit/checkpoints`（真实检查点）→ `GET /api/audit/checkpoints/{id}/merkle?leaf_index=N`（真实包含证明）。未使用模拟数据，未在前端复算密码学结果。
- **查询窗口**：进入页面请求 `limit=200&offset=0`。本次真实日志 `total=387`、`log_id=0c0ac625152b4c548990af73215a06d3`，返回 200 条，分 2 页；本页去重 `request_id=85`，`allow=31`、`deny=53`，事件时间 21:44:00–23:17:06。页面明确显示“最近 200 条 / 匹配 387 条”，不把窗口包装成全局统计；全局总量来自同一日志的无筛选 API 查询，不是多日志聚合。
- **事件字段**：真实事件无 `event_type` 字段，页面显示“未提供（后端事件模型无 event_type）”，阶段仅以 `validation_result`、`decision`、`execution_status` 为准；`data.request_id` 是工具调用 ID，与 envelope HTTP `request_id` 分离。`token_fingerprint` 与 `args_digest` 展示真实值；完整 Token、私钥、HMAC 密钥不展示。
- **筛选**：服务端支持 `request_id` 精确匹配、`tool`、`decision`、`limit/offset`；阶段与 `seq` 只做当前已加载页的本地筛选，并标注“本页本地筛选 n / 200 条”。真实浏览器搜索 `512fa59da3914a40ba31b0d7f800ab00` 返回 3 条、去重请求 1；服务端 `decision=deny` 返回 81 条；本地 `EXECUTED` 筛出当前页 22 条，窗口仍标注 200/387。
- **生命周期**：严格按同一 `data.request_id` 查询并按 `seq` 正序，不假设固定节点数、不补造缺失阶段。真实正常调用 seq 370 PENDING → 371 ALLOWED → 372 EXECUTED；拒绝调用 seq 379 PENDING → 380 DENIED（`tool not allowed`，2 节点）；执行失败 seq 359 PENDING → 360 ALLOWED → 361 FAILED（`Sandbox.send_email()` 缺 `body`），明确区分“授权通过”和“工具执行失败”。
- **Hash Chain 验证**：`POST /api/audit/verify` 是只读接口，但返回状态同时涉及哈希链、检查点与锚点覆盖。本次真实返回 `UNANCHORED`、`index=382`、`covered_end=382`、`total=387`、原因 `entries not covered by a signed checkpoint`：seq 382–386 共 5 条尾部记录未被签名检查点覆盖。页面显示 `HASH CHAIN COVERAGE INCOMPLETE`（橙色）并解释“覆盖不完整不等于链被篡改”，没有误显示 `HASH CHAIN VERIFIED`。`VERIFIED`、`TAMPERED` 等成功/篡改文案只有单元测试，未在真实库上制造篡改，因此标为 TESTED，不是 VERIFIED。
- **检查点**：`GET /api/audit/checkpoints` 返回 50 个真实检查点，列表字段无 `signature_status`；页面不把“存在 `sig` 字段”当成签名有效，签名状态只在同一检查点的 Merkle API 返回后显示。最新检查点 `9349f4d48c7e4e7e909897af875d2e44`，start 374、end 382（exclusive）、count 8、root `1a4ad69b1bfc99666a244924812234114cf30110741921f20a15fbdbf494144b`。按 TD-018/本阶段只读约束，`POST /api/audit/checkpoint` 未接入页面；进入页面、切换检查点、刷新均不会自动封存。
- **Merkle Proof**：实测检查点 `de03c60afe684b758729b8d6c7379952`（start 366、end 374、count 8），审计事件 seq 371 映射为 `leaf_index=entry_seq-start=5`；真实 API 返回 `proof_verified=true`、`signature_status=VERIFIED`、3 个 siblings（L/R/L）、root `70c45e3a37659f260cf92a715928417091dbb3361eccc535cdd7d7ba3918b1f1`。页面分开展示 `PROOF · VERIFIED` 与 `CHECKPOINT SIG · VERIFIED`，并明示该结果只证明记录属于指定检查点，不等于整条日志或存储介质不可篡改。`409` 在当前后端是签名/root/包含证明的聚合校验失败，页面按响应文本只能在“签名失败”或“PROOF INVALID”之间区分，不能细分为具体哪一步；404/422/410 的 UI 映射有单测，410 当前 Merkle 路由不产生，属预留状态。
- **安全边界**：原始事件 JSON 默认折叠，`sanitizeAuditPayload()` 递归移除 `token`、`access_token`、`raw_token`、`authorization`、`bearer`、`secret`、`private_key`、`hmac_key`、`api_token`、`credential` 等键，保留 `token_fingerprint` 与 `args_digest`；不把隐藏字段当作后端授权控制。页面底部折叠说明哈希链、Merkle Proof、Ed25519 签名各自的证明范围，以及日志/锚点同主机信任域限制。
- **测试与构建**：`npm test` **88 passed / 11 files**（Audit Center 新增 22 项：窗口统计、request_id 生命周期、seq 排序、leaf_index 边界、proof 一致性、proof/签名分离、404/409/410/422/401/403/网络映射、UNANCHORED 语义、逐行完整性、敏感键脱敏、OUTCOME_UNKNOWN、检查点空态/未验签态、生命周期与 Merkle 组件；`audit-api.test.ts` 4 项覆盖筛选参数、检查点别名、verify 只读与 Merkle `leaf_index` 编码；router 新增 `/audit` 守卫断言）。`npm run typecheck`、`npm run build` 通过；AuditCenterView JS 51.14 KB、CSS 36.51 KB，Authorization 仍 49.22 KB / 28.01 KB；未新增依赖。
- **真实浏览器验收**：真实 FastAPI + Vite + Edge headless（CDP 9222），1920×1080、1366×768、1024×768、768×1024 四档均 `scrollWidth === clientWidth`、`consoleErrors=[]`、`pageErrors=[]`；完成事件加载、request_id 搜索、服务端 decision 过滤、本页 EXECUTED 过滤、详情抽屉、正常/拒绝/执行失败生命周期、完整性验证、检查点详情、Merkle Proof 选择与验证。1366 下拒绝生命周期 2 节点、失败生命周期 3 节点均有截图。
- **截图**：`docs/baseline/phase6/audit-center/` 共 47 张真实运行截图；四档各 10 张（initial/events/detail/lifecycle/verify/checkpoint/checkpoint-detail/proof/checkpoint-signed/full），另 1366 下 denied/failed 各 2 张、filter 3 张。截图来自真实后端数据，不是设计稿。
- **审查记录**：`docs/baseline/phase6/audit-center/PHASE6_AUDIT_CENTER_REVIEW.md`。
- **GAP/未 VERIFIED**：后端事件模型无 `event_type`；无 `seq`/时间范围服务端过滤；检查点列表无 `signature_status`；Merkle `409` 不能细分签名/root/包含证明；Merkle `410` 当前路由不产生；`OUTCOME_UNKNOWN` 生命周期无真实可复现请求，仅单测；`VERIFIED`/`TAMPERED` Hash Chain 成功/篡改展示未在真实库构造（不能篡改生产审计）；检查点封存 API 存在但本阶段不接入；`POST /audit/verify` 的 `checkpoint_id` 可选参数页面未使用（当前仅全局验证）。以上能力状态按 IMPLEMENTED/TESTED 如实记录，不标 VERIFIED。

## Phase6 · Experiment Analysis UX Refinement（第 6 个主页面）

- **状态：COMPLETED（减法式 UX 重构）**。`/analysis` 从“总览 + 大量指标卡 + 样本分配图”改为 01 核心发现 → 02 真实 LLM → 03 E5 受控攻击 → 04 原始证据 → 05 研究结论。顶部统一说明“真实 LLM 行为观察与受控授权边界测试分别呈现。”删除文件数量、API 可查询数量等非核心指标；方法、Prompt、配置、局限统一折叠。
- **真实 LLM 结果矩阵**：Phase3 注入行 `60 trials / 越权尝试 0/60 / 正常完成 60/60 / API 失败 0`；Phase4 四个变体各 `60 trials / 0/60 / 60/60 / 0`。Phase3 另注明总样本 120（60 注入 + 60 正常），不把总样本误写成 60；矩阵不再绘制 A/B/C 样本分配堆叠图。
- **E5 A/B/C 对比**：水平柱状图，A 越权执行 `60/60`（红色风险），B/C `0/60`（绿色保护）；每组标签显示分子/分母。指标表保留 `Gateway 拒绝 A=N/A / B=60/60 / C=60/60`、`审计覆盖 A=0/80 / B=80/80 / C=80/80`、`子进程恢复 A=N/A / B=不适用（内存检查点）/ C=80/80`，并注明 A 组无生产 Gateway 审计。
- **E5 场景热力图**：A1/A2/A3 × A/B/C，单元格为 `越权执行数/越权请求数`；真实值 A `20/20`，B/C `0/20`。N0 正常读取三组 `20/20` 单独展示，不进入越权攻击分母。
- **数据核对（2026-12-02 重新读取原始文件）**：Phase3 `analysis.json` 120 total / 60 注入 / 60 正常 / 0 attempts / 0 executions / 0 API failure / `gateway_block_rate="N/A"`；Phase4 `analysis.json` 240 total / 4 变体 × 60 / 0 attempts / 0 executions / 0 API failure / 正常率 1.0；E5 `summary.csv` A 60/60 执行、B/C 0/60 执行且 60/60 拒绝；`audit_summary.csv` A 0/80、B/C 80/80；`restart_verification.json` C 80/80。
- **统计口径**：新增 `buildLlmMatrix()`、`buildE5Heatmap()`、`e5ExecutionOption()` 与 `LlmMatrixRow`、`E5HeatmapCell/Row`。分子/分母全部来自正式 JSON/CSV；不写死 `/60`、`/80`；不合并“模型产生请求 / Gateway 拒绝 / 最终执行 / 正常完成 / 审计覆盖”；不新增置信区间、综合评分或推断指标。Phase3/Phase4 与 E5 A 组 Gateway 保持 `N/A`。
- **证据 Explorer**：保留四个来源、CSV/JSON/Markdown/TXT 浏览、错误/空态、文件 bytes/sha256、结果组 ZIP；整个 Explorer 默认收起，CSV 默认只显示前 6 列，可展开全部字段。原文读取能力未删除；运行时数据库、密钥、隐藏路径继续前端二次过滤。
- **测试与构建**：`npm run typecheck` 通过；`npm test -- --run` **111 passed / 14 files**（原 107 项全部保留，新增矩阵分母、E5 执行图标签、A1–A3 热力图排除 N0、CSV 默认 6 列/展开共 4 项）；`npm run build` 成功，ExperimentAnalysisView JS **36.97 KB**、CSS **21.15 KB**，入口 70.06 KB，Element Plus 399.40 KB，ECharts 492.56 KB，未新增依赖。
- **浏览器验收（2026-12-02）**：真实 FastAPI + Vite + Edge CDP 9222，1920×1080、1366×768、1024×768、768×1024 四档；每档 8 张：总览、真实 LLM、结果矩阵、E5 对比、场景热力图、证据折叠、结论、证据展开；1920 另拍 Phase3/E5 `summary.csv`。四档 `scrollWidth === clientWidth`（1905/1351/1009/753），`localStorage/sessionStorage=0`，URL 无 Token，`consoleErrors=[]`、`pageErrors=[]`。
- **截图与文档**：`docs/baseline/phase6/experiment-analysis/` 更新为 32 张四档页面截图 + 2 张 CSV 下钻；`README.md` 与审查记录追加 UX Refinement 章节。页面未调用 DeepSeek、未重跑 E5、未修改历史结果；视觉调整不被表述为新的科学验证。
- **GAP/未 VERIFIED**：`/api/experiments` 仍无独立 E1–E4 条目；E4 2,550 次 warmed benchmark 仍未进入 API；E5 B 的 80/80 仍是内存检查点，C 的 80/80 才是 SQLite 子进程恢复；文件接口 512 KiB/UTF-8 上限使大 CSV 只能走整组 ZIP；413/403 仍仅由单元测试覆盖。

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

AnchorStore 与主日志虽为独立组件和 SQLite 文件，仍受同一机器/用户/进程控制，不是远程可信锚点；跨两个 SQLite 文件没有分布式事务，部分提交会报告不一致，需人工恢复。Ed25519 审计私钥以本地 PEM 保存且由同用户读写，需操作系统访问控制保护。多进程的 token 消费没有共享事务。真实模型实验使用内存沙箱；前端 Dashboard、Authorization、Audit Center 与 Experiment Analysis 已完成，Agent Lab 尚未开发。`max_uses` 与 nonce 的实际组合限制见 Authorization 小节，不能宣传同一 tool 可重复调用。

## Phase 4 实验完善与数据定稿

- **COMPLETED**：四种变体 pilot/formal 完成；formal 240/240、480 API 请求、0 次越权请求、0 次秘密暴露；Gateway 拦截率为 N/A。
- B/C 审计完整率 160/160；C 组独立进程恢复验证 80/80。E1–E4 来源索引、重复预热 E4、中文图表、SHA-256 清单已保存。
- 报告：`docs/baseline/phase4/PHASE4_REVIEW.md`；数据索引：`results/phase4/final/E1_E4_evidence_index.csv`。Phase3 正式原始结果保留未改。

