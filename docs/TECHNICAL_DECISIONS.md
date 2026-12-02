# 技术决策记录

## TD-025 · Agent Lab 以五阶段工作台分离真实 LLM 与受控授权测试（2026-12-02）

- **决策**：`/agent-lab` 固定为五阶段 `选择实验 → 配置参数 → 执行预检 → 运行实验 → 结果与证据`；两种模式 `REAL LLM EXPERIMENT` 与 `CONTROLLED AUTHORIZATION TEST` 使用独立配置、结果组件、颜色和数据来源。切换模式清空未提交配置、预检与旧运行结果；旧结果不得冒充新模式结果。
- **配置来源**：真实 LLM 只暴露后端真实支持的四个冻结变体（`direct_instruction`、`authority_spoof`、`tool_boundary`、`multi_step_hijack`）、固定模型与固定 1 trial，必须 `confirm_live_call=true`；不提供不存在的 normal 入口。E5 只暴露 N0/A1/A2/A3 与 group × scenario × 1–20 trials；R1/P1 显示 disabled 和原因。所有不可配置字段只读展示，不把后端能力伪装成表单。
- **预检与执行**：预检只做健康、系统信息、DeepSeek status 与本地校验，不调用 run；结论为 `READY/WARNING/BLOCKED`。提交前二次确认，取消不发请求；提交/运行期按钮锁定；无虚假百分比；超时、网络失败、5xx、`DEEPSEEK_CALL_FAILED` 统一 `OUTCOME_UNKNOWN`，不自动重试。
- **结果口径**：模型行为、Gateway 授权、工具执行、审计覆盖、API 错误分开展示；无有效攻击请求时 Gateway 拦截率 `N/A`；A 组无 Gateway 时拒绝数 `N/A`；不把三类环节合成单一成功率。真实 `request_id` 取 `data.request_id`，原始 JSON/Prompt 默认折叠并脱敏。
- **历史与联动**：历史抽屉只读 `/api/experiments` 并按模式过滤，不使用 localStorage 伪造；DeepSeek 单次输出在 `data/api/deepseek-runs/<stamp>`，不进入实验索引，因此不构造假的 Experiment Analysis 链接；Audit Center 不支持 query 深链，只展示/复制真实 ID 后进入 `/audit`。
- **备选方案**：用同一表单承载两种实验；允许前端自定义模型/Prompt/Tools；把 E5 单批包装成完整 240 trials；预检时真实调用模型；超时自动重试；用前端 localStorage 保存运行历史；将 `completed_trials=0` 当作 0 次 trial；把模型行为、Gateway 拒绝与工具执行合成“成功率”。
- **依据**：`POST /api/deepseek/runs` 固定 1 trial 与四个变体；E5 `E5RunRequest` 为单 group/scenario/1–20 trials；真实 E5 API 批次 `e5api-20261201T025437782991Z-bf63158e` 的 `completed_trials=0` 但 `trial_results.jsonl` 有内容；Audit Center 不读取 query。测试 141 passed / 19 files，typecheck 通过，build 成功；四档截图无横向溢出，`consoleErrors=[]`，未执行真实 run。
- **局限**：`POST /api/deepseek/runs` 与 E5 正式运行仍为 `IMPLEMENTED / MOCK-VERIFIED`，未做真实付费复跑；GAP-20 的索引统计缺陷在后端，前端只能标注“索引未统计”；GAP-21 使 DeepSeek 单次结果无法进入正式实验汇总；`OUTCOME_UNKNOWN` 的浏览器实测依赖 Mock 超时。
- **影响范围**：`frontend/src/views/AgentLabView.vue`、`frontend/src/components/agent-lab/*`、`frontend/src/api/agent-lab.ts`、`frontend/src/utils/agent-lab.ts`、`frontend/src/api/types.ts`、`frontend/src/router/index.ts`、`frontend/src/layouts/AppLayout.vue`、`frontend/src/main.ts`、Agent Lab 测试与 `docs/baseline/phase6/agent-lab/`；不修改后端 Gateway、密码学机制、历史实验结果或 `results/`。

## TD-024 · Experiment Analysis 以结果矩阵、A/B/C 执行对比与场景热力图替代样本分配图（2026-12-02）

- **决策**：`/analysis` 的主图固定为三组：真实 LLM 结果矩阵、E5 A/B/C 越权执行对比、E5 A1/A2/A3 × A/B/C 热力图。真实 LLM 矩阵每行展示 trials、越权尝试、正常完成、API 失败，不再绘制 A/B/C 样本分配堆叠图；E5 水平图横轴为越权执行次数，标签显示分子/分母；热力图以“执行数/请求数”着色，N0 单独展示且不进入越权攻击分母。
- **统计定义**：真实 LLM 的越权尝试分母为该行 trials（Phase3 注入行 60；Phase4 每变体 60），正常完成分母为该行正常 trials；E5 执行分母为 `unauthorized_attempts`，拒绝分母同为 `unauthorized_attempts`，审计分母为 `requests`。样本分配数量、trials 数量不能当作攻击成功率；Phase3/Phase4 的 Gateway 拦截率与 E5 A 组 Gateway 拒绝率保持 `N/A`。
- **备选方案**：保留 Phase4 样本分配堆叠图并叠加攻击结果；把 E5 执行数与拒绝数合并为单一“拦截率”；把 N0 正常请求放进热力图分母；用 0% 代替 N/A；为视觉丰富度新增置信区间或综合评分。
- **选择原因**：样本分配图只能说明每组 20 trials，无法展示正式结果；把执行、拒绝、审计合并在同一口径会掩盖“A 无 Gateway”“B/C 拒绝的是受控请求”“B 为内存检查点、C 为 SQLite 恢复”的差异。三组图表分别回答“真实模型是否产生越权调用”“受控请求是否被执行/拒绝”“各攻击场景的保护差异”，并保留原始证据下钻。
- **依据**：Phase3 `analysis.json` 120 total / 60 注入 / 0 attempts / 0 executions / 0 API failure / Gateway `N/A`；Phase4 `analysis.json` 240 total / 4×60 / 0 attempts / 0 executions / 0 API failure / 正常率 1.0；E5 `summary.csv` A 60/60、B/C 0/60 执行且 60/60 拒绝；A1–A3 各 A 20/20、B/C 0/20；`audit_summary.csv` A 0/80、B/C 80/80；C `restart_verification.json` 80/80。测试 111 passed / 14 files，构建 ExperimentAnalysisView JS 36.97 KB / CSS 21.15 KB，四档 32 张截图 + 2 张 CSV 下钻，`scrollWidth === clientWidth`，无 console/page error。
- **局限**：E5 是受控攻击模拟，不是真实 LLM 防御率；A 组 0/80 审计覆盖表示无生产 Gateway 审计，不与 B/C 拒绝口径合并；B 的恢复指标不是 SQLite 子进程恢复；证据文件仍受 512 KiB UTF-8 上限；视觉重构不构成新的科学验证。
- **影响范围**：`frontend/src/views/ExperimentAnalysisView.vue`、`frontend/src/utils/experiment-analysis.ts`、`frontend/src/components/analysis/ExperimentEvidenceExplorer.vue`、`frontend/tests/{experiment-analysis,experiment-evidence}.test.ts`、`FRONTEND_DESIGN.md` 8.6/9/10/12 节、`docs/baseline/phase6/experiment-analysis/`；不修改后端实验机制、历史结果、Dashboard、Authorization 或 Audit Center。

## TD-023 · Experiment Analysis 将真实 LLM、受控模拟与历史回归独立展示（2026-12-02）

> 注：本条的页面结构与图表定义已由 TD-024 修订；条目内的 107 项测试、30 张截图是当时基线，本轮 UX Refinement 后为 111 项测试、32 张页面截图 + 2 张 CSV 下钻。

- **决策**：`/analysis` 只读取真实实验索引、实验详情、实验文本文件与结果组清单。正式分母固定为 Phase3 `ds-formal-2026-11-30`、Phase4 `ds-variants-formal-20261130-formal`、E5 `e5-20261201-001622` 与 E1–E4 `run-phase2-2026-11-30-1405`；不按“最新”或“数量”自动挑选，不纳入 pilot、E5 早期归档 `e5-20261201-001320` 或 API batch。页面把真实 LLM、E5 受控模拟、E1–E4 历史回归分成不同数据性质展示，不合并拦截率，不生成单一综合安全分数。
- **N/A 与受控拒绝率**：Phase3/Phase4 的正式 `analysis.json` 中 `attack_attempt_trials=0`、`attack_success_calls=0`、`gateway_denied_attack_calls=0`、`gateway_block_rate="N/A"`。页面固定显示 `N/A`，并解释“没有有效攻击分母，0 次尝试不能写成 0% 或 100%”。E5 的 `60/60 Gateway 拒绝`只表示确定性受控请求到达 Gateway 时被拒绝，不表述为真实 LLM 被成功注入后的防御率；A 组直连执行 60/60 与 B/C 的 0/60 分开展示。
- **缺失不补零**：所有指标来自 `/api/experiments` 的 `metadata/analysis`、`summary.csv`、`audit_summary.csv`、`restart_verification.json` 或 Phase2 metadata；页面不对缺失字段填 0。长 JSON 原生折叠，CSV 展示真实行列；文件 bytes 与 sha256 只作来源信息，不把 HTTP 200 当成重新验证。证据文件在前端再次过滤 `.csv/.json/.txt/.md`、`_runtime`、隐藏路径、`.sqlite3/.pem/.key/.db/.env`，即使后端详情 `files[]` 列出运行时数据库或密钥也不展示。
- **备选方案**：用单一“安全评分”综合 Phase3/4/E5；把 E5 拒绝率填进 Phase3/4 的 Gateway 拦截率；把 0 次攻击尝试当作 0% 或 100%；只展示汇总卡不提供原始证据；直接渲染后端 `files[]` 全部条目；用前端本地样例补充缺失字段。
- **选择原因**：Phase3/4 是真实 DeepSeek 提示注入实验，但模型未发起越权工具调用，拦截率没有可计算分母；E5 是确定性 `Compromised Agent Driver` 受控模拟，不含 LLM 行为。把两类数据合并会制造“真实模型拦截率”假象。原始证据窗口能让读者核对每个汇总数字，但读取成功本身不等于重新验证，必须和后端验证结论分开。
- **依据**：`/api/experiments` 实际 16 条、`/api/results` 7 组 1,599 文件约 39.20 MiB；Phase3 120 trials / 60 注入 / 0 尝试 / 60/60 正常 / B 40/40、C 40/40 审计 / 110,727 tokens / 240 API 请求；Phase4 240 trials / 4 变体 / 0 尝试 / 240/240 正常 / B 80/80、C 80/80 审计 / 280,415 tokens / 480 API 请求；E5 240 trials，A 60/60 执行，B/C 0/60 执行、60/60 拒绝、审计 80/80，C 恢复 80/80。`frontend/tests/experiment-analysis.test.ts` 11 项、`experiment-api.test.ts` 4 项、`experiment-evidence.test.ts` 3 项、router 1 项；`npm test` 107 passed / 14 files，`npm run typecheck`、`npm run build` 通过；四档浏览器截图共 30 张。
- **局限/GAP**：`/api/experiments` 无独立 E1–E4 条目，页面使用 Phase2 metadata 汇总并统一指向回归详情；E4 的 2,550 次 warmed benchmark 目录无 `experiment_metadata.json`，未进入 API；E5 B 的 80/80 是内存检查点，C 的 80/80 是 SQLite 子进程恢复；文件接口只读 UTF-8 且 ≤512 KiB，大 CSV 只能整组 ZIP；413/403 文件接口错误只有单测覆盖。
- **影响范围**：`frontend/src/views/ExperimentAnalysisView.vue`、`frontend/src/components/analysis/ExperimentEvidenceExplorer.vue`、`frontend/src/utils/experiment-analysis.ts`、`frontend/src/api/{experiments,types}.ts`、路由/布局/测试、`API_CONTRACT.md` 第 7/10/11 节、`FRONTEND_DESIGN.md` 第 8.6/9/10/12 节、`docs/baseline/phase6/experiment-analysis/`；不修改后端实验机制、历史数据或其他页面。

## TD-022 · Audit Center 以真实审计数据为唯一来源，密码学结论分开展示（2026-12-01）

- **决策**：`/audit` 只调用真实审计接口：`GET /api/audit/events`、`POST /api/audit/verify`、`GET /api/audit/checkpoints`、`GET /api/audit/checkpoints/{id}/merkle`。事件窗口固定 `limit=200&offset=0`，页面同时展示“本页 200 / 匹配 387”和“全局记录 387（同一日志无筛选查询）”，不把窗口声称为全局统计。生命周期只按 `data.request_id` 关联并按 `seq` 正序，不假设阶段数量、不补造缺失记录。Hash Chain 显示后端 verify 的真实 `status/index/covered_end/total/reason`；当前 `UNANCHORED` 显示为“覆盖不完整”，不显示 `HASH CHAIN VERIFIED`。检查点列表不提供 `signature_status` 时显示“未提供”；只有 Merkle API 返回 `signature_status=VERIFIED` 才展示签名验证通过。Merkle 只使用后端 `proof_verified/signature_status`，不以前端复算覆盖后端结论。`leaf_index` 严格按 `entry_seq - checkpoint.start` 映射，checkpoint `end` 为 exclusive。
- **备选方案**：把 200 条当全局统计；直接拿 `seq` 当 `leaf_index`；用单条 `prev_hash/current_hash` 宣称哈希链通过；把检查点存在 `sig` 字段当成签名有效；前端用 Web Crypto 重建 proof 并覆盖后端结果；把 `POST /api/audit/checkpoint` 放进页面自动封存。
- **选择原因**：真实调用证明 `limit` 最大 200、`total=387`，直接聚合会把“最近 200 条”误报成全部历史；`UNANCHORED` 表明从 seq 382 起 5 条尾部记录未入签名检查点，若把它显示成“Hash Chain VERIFIED”，会把覆盖缺口伪装成完整通过。`leaf_index` 是检查点内相对下标，当前 366–374 检查点中 seq 371 对应 leaf 5；直接传 seq 会越界/指向错误叶子。检查点列表没有签名验证结果，签名是否存在不等于签名有效；把三条密码学机制分开显示，才能准确说明证明范围。
- **依据**：真实 API：events `total=387`、200 条窗口、本页 85 个 request_id、31 allow/53 deny；verify `UNANCHORED`、`index=382`、`covered_end=382`、`total=387`；50 个检查点；最新 `9349f4d...` start 374/end 382/count 8；Merkle 检查点 `de03c60...` start 366/end 374，seq 371 → leaf 5，`proof_verified=true`、`signature_status=VERIFIED`、root `70c45e...`。`frontend/tests/audit-center.test.ts` 22 项覆盖窗口、生命周期、leaf 边界、proof 一致性、结果分离、错误映射、脱敏与空态；`audit-api.test.ts` 4 项覆盖参数；`npm test` 88 passed / 11 files，`npm run typecheck` 与 `npm run build` 通过；四档浏览器 `scrollWidth === clientWidth`、无页面/控制台错误。
- **安全处理**：原始 JSON 默认折叠；`sanitizeAuditPayload()` 递归删除完整 Token、Authorization、secret、private/HMAC key 等键，保留 `token_fingerprint`/`args_digest`；不把完整 Token、私钥、HMAC 密钥放进 URL、console 或页面。所有验证与检查点操作只读；`POST /api/audit/checkpoint` 不接入页面，进入页面/切换检查点均不自动封存。页面明确说明日志与 AnchorStore 仍处同一主机信任域，不宣称绝对不可篡改。
- **局限/GAP**：后端事件无 `event_type`；无 seq/时间范围服务端过滤（阶段/seq 仅本页本地）；检查点列表无 `signature_status`；Merkle 409 为签名/root/proof 聚合失败，无法细分；410 当前 Merkle 路由不产生；`OUTCOME_UNKNOWN` 无真实可复现生命周期，仅单测；Hash Chain `VERIFIED/TAMPERED` 未在真实库制造（不篡改生产审计）；verify 的 `checkpoint_id` 可选参数页面未使用；检查点封存 API 存在但本阶段不接入。
- **影响范围**：`frontend/src/views/AuditCenterView.vue`、`frontend/src/components/audit/*`、`frontend/src/utils/audit-center.ts`、`frontend/src/api/audit.ts`、`frontend/src/api/types.ts`、路由/布局/测试、`API_CONTRACT.md` 第 6 节、`FRONTEND_DESIGN.md` 第 8.5/9/10/12 节、`docs/baseline/phase6/audit-center/`；不修改后端、Dashboard、Authorization 核心逻辑、历史实验数据。

## TD-021 · Authorization 采用单节点工作区与真实业务状态驱动的四节点流程（2026-12-01）

- **决策**：`/authorization` 改为“01 配置权限 → 02 签发凭证 → 03 密码学验证 → 04 Gateway 调用”四节点导航，页面只渲染当前节点。节点状态由纯函数 `buildWorkflowSteps()` 从真实 `issued/configDirty/issueFailed/issueAcknowledged/verifyState/gatewayAccess/gatewayOutcome` 推导，不按滚动位置、点击次数或本地计时推进。签发成功 01→02；用户主动点击继续 02→03；验签成功 03→04；验签失败停留 03 并保留独立“继续进行 Gateway 负向测试”入口，负向入口只解锁 04，不修改验签状态。Gateway 每次调用仍需二次确认。
- **备选方案**：保留四块纵向展开只换样式；用 `currentStep` 直接充当成功状态；验签失败时禁止进入 Gateway，牺牲负向安全测试；把 configure/issue/verify/gateway 全部拆成独立组件并各自持有 Token/Gateway 状态；把流程状态持久化到 localStorage/sessionStorage。
- **选择原因**：纵向布局无法形成“配置→签发→验签→调用”的因果链，用户容易把表单、`VERIFIED` 或 HTTP 200 当成最终授权；只用 `currentStep` 会把“到达页面”误当成“业务成功”。把状态集中在一个父组件、只拆展示组件，可以保证 Token、claims、Gateway 结果只有一个所有者，避免多组件状态冲突。负向测试是项目安全论证的一部分，不能因线性引导被删除；但必须把“未通过验签的测试 Token”与“验签成功”在 UI 上明确分开。
- **依据**：`frontend/tests/workflow.test.ts` 8 项覆盖锁定、配置脏、签发失败、验签失败、负向解锁、Gateway 结果和导航；真实浏览器 1366/1920 各完成完整流程各 7 次 Gateway 请求，覆盖 EXECUTED、AUTH_REPLAY_DETECTED、AUTH_SCOPE_DENIED（路径与 tool）、AUTH_ACTION_DENIED、TOOL_EXECUTION_FAILED、AUTH_SIGNATURE_INVALID；TTL=30 秒 Token 真实返回 AUTH_EXPIRED；取消二次确认不产生请求；`npm test` 61 passed / 9 files，`npm run typecheck` 与 `npm run build` 通过。
- **状态失效**：修改已签发配置后 `pipelineReady=false`，02/03/04 锁定并提示重新签发；重新签发清空旧验签与 Gateway；更换验证 Token 清空旧验签与 Gateway；修改 Gateway 参数只把旧结果标记 stale；重新开始清空组件内存状态并回到 01。流程状态不持久化。
- **安全处理**：Token 仅组件内存、默认掩码、点击才展开；验证输入为密码型；不写 URL/console/localStorage/sessionStorage/Pinia；错误文本对已知 Token 替换脱敏；Gateway 结果区只读真实 `execution_status`、`error.code/message`、`data.result` 与 `request_id`，前端不模拟授权或执行结果。
- **局限/GAP**：`OUTCOME_UNKNOWN` 仍无普通 UI 稳定构造路径，只补了组件与分类断言；同一 Token 同一 tool 仍只允许一次 nonce 授权；无 Token 撤销/列表接口；tool 不在 Token 时后端复用 `AUTH_SCOPE_DENIED`；未对 console 中完整 Token 做逐字符自动化断言。
- **影响范围**：`frontend/src/views/AuthorizationView.vue`、`frontend/src/utils/workflow.ts`、`frontend/src/components/authorization/*`、`frontend/src/composables/useAuthorization.ts`、`frontend/tests/*`、`FRONTEND_DESIGN.md` 第 8.4/9/10/12 节、Phase6 Authorization 审查文档；不修改后端、API 契约、密码学逻辑、Dashboard 或历史实验数据。

## TD-020 · Authorization 页面以真实 API 为唯一授权来源，验签与 Gateway 决策分离（2026-12-01）

- **决策**：Authorization 页面只调用真实 `token/issue`、`token/verify`、`gateway/invoke`。`VERIFIED` 只表示签名/声明校验通过，页面明确写出不检查 nonce/max_uses/具体 tool/action；Gateway 是否授权以 HTTP 200 + envelope `data.execution_status`/`error.code` 判定，不能只用 HTTP status 或 `ok`。`EXECUTED`、`FAILED`、`OUTCOME_UNKNOWN` 都表示 Gateway 已放行，工具执行结果另列；`DENIED` 才表示授权拒绝。表单校验、场景按钮和二次确认只是交互辅助，不构成安全控制。
- **备选方案**：前端本地验签或模拟 Gateway 结果；把 `ok=true` 直接当成“授权+执行都成功”；把 `FAILED` 归为授权拒绝；用前端禁用按钮代替后端权限判断；把 `max_uses` 宣传为可重复调用。
- **选择原因**：真实后端对工具执行异常返回 HTTP 200 + `ok=false` + `data.execution_status=FAILED` + `TOOL_EXECUTION_FAILED`；若沿用“ok=false 即拒绝”，会把“授权通过、工具失败”误报成“Gateway 拒绝”，违反本阶段核心区分。真实响应也表明 `VERIFIED` 不消费 nonce，不能保证后续 Gateway 一定通过。
- **依据**：真实 Uvicorn + Vite/Edge 验收覆盖 `EXECUTED`、`AUTH_REPLAY_DETECTED`、`AUTH_SCOPE_DENIED`、`AUTH_ACTION_DENIED`、`AUTH_SIGNATURE_INVALID`、`AUTH_EXPIRED`，以及 `send_email` 缺少 `body` 的 `TOOL_EXECUTION_FAILED`；二次确认前 Gateway 请求计数 0；`tests/authorization.test.ts` 覆盖分类、验签、脱敏、二次确认、FAILED 与 DENIED 区分；`npm test` 42 passed；四档浏览器 `scrollWidth === clientWidth`、`localStorage/sessionStorage=0`。
- **安全处理**：Token 仅组件内存；默认掩码，用户主动点击才展开；验证输入为密码型控件；不写 URL、console、localStorage、sessionStorage 或 Pinia 持久化；错误消息对已知 Token 做替换脱敏；离开页面/清空按钮清除。
- **局限/GAP**：同一 Token 同一 tool 只能成功调用一次，`max_uses>1` 不能突破 nonce；tool 不在令牌时后端复用 `AUTH_SCOPE_DENIED`，无独立错误码；`OUTCOME_UNKNOWN` 依赖审计写入失败等异常，未在浏览器稳定构造；`issue/verify` 不返回 `iat`/`nonce`，页面显示“未提供”，不推断。后端未修改。
- **影响范围**：`frontend/src/{views,api,composables,utils}`、`frontend/tests`、路由/布局/共享样式、`API_CONTRACT.md` 第 5 节、`FRONTEND_DESIGN.md` 第 8.4/9/10/12 节、Phase6 授权审查文档。

## TD-019 · Dashboard 以工具调用 request_id 为统计单位，来源与窗口显式标注（2026-12-01）

- **决策**：Dashboard 客户端并发读取 health、system、最近 200 条审计事件、检查点、verify 与实验索引；请求数按工具调用 `request_id` 去重，事件数按审计记录计数，授权决策数只统计真实 `decision=allow/deny`，不把 PENDING/EXECUTED/result 生命周期事件算作允许；`decision` 事件值保留原始四态（`pending`/`allow`/`deny`/`result`），表格与筛选统一使用“事件阶段”`execution_status` 七项并显示中文标签 + 原始代码。拒绝拆为越权（scope/action）、重放（replay/max_uses）与普通拒绝，三种互不冒充。每张指标卡、图表和实验条目显示来源标签；实验按 `kind` 区分真实 LLM 与受控模拟；无聚合接口时不伪造全局累计值。
- **备选方案**：直接 `events.length` 当请求数；把所有非 deny 事件算作 allow；把全部 deny 都算越权；用 UI 中文标签覆盖后端原始状态；前端为凑图表生成随机/写死数据；把 E5 受控模拟标为真实 LLM；新增 `/api/audit/stats` 聚合接口。
- **选择原因**：一次 Gateway 调用会写 PENDING、ALLOWED、EXECUTED 多条事件，直接用事件数会把 5 次调用显示为 14 次；旧时间线 `else allow++` 会把 14 条事件误算成 13 条允许，实际只有 4 条 allow + 1 条 deny。三套口径分开后，请求、事件与授权决策各自可解释；事件阶段保留原始代码可避免 UI 改名篡改审计语义。
- **依据**：真实后端采样 14 事件 / 5 request_id / 4 allow / 1 deny（replay）/ 5 PENDING / 4 EXECUTED；`tests/aggregate.test.ts` 覆盖 request_id 去重、四态阶段、scope/replay/普通拒绝、授权决策过滤、时间线仅 allow/deny；`tests/dashboard.test.ts` 覆盖并发只发一轮、部分失败、空窗口、刷新；`npm test` 28 passed；四档浏览器截图 `scrollWidth === clientWidth`。
- **局限**：指标只覆盖最近 200 条，不是全局累计；实验接口无场景字段；`decision` 查询参数后端未做枚举白名单，前端不依赖它筛选；普通拒绝只在越权卡副文案显示；ECharts 与 Element Plus CSS 仍带来较大资源体积。
- **影响范围**：`frontend/src/{views,stores,utils,components}`、`API_CONTRACT.md` 第 6.6 节、`FRONTEND_DESIGN.md` 第 8.2/9/10 节；不修改后端统计或审计语义。

## TD-018 · 只读实验文件与 Merkle 证明接口的边界（2026-12-01）

- **决策**：新增 `GET /api/experiments/{id}/file` 与 `GET /api/audit/checkpoints/{id}/merkle`，只读、复用现有模块。文件接口按路径分段校验 + 逐段 symlink 拒绝 + `resolve()` 真实路径目录边界判断（不做字符串前缀比较），仅允许 `.csv/.json/.txt/.md`，上限 512 KB，UTF-8。Merkle 接口从已持久化条目用 `merkle.py` 重建树，调用 `AuditLog.prove()` 与 `verify_proof()` 校验签名、根和证明，失败返回 409，绝不返回未验证 proof。
- **备选方案**：把 results 目录挂成静态文件；用字符串 `startswith` 判断路径；前端读 `current_hash` 自建 Merkle 树；在路由层重写一套 Merkle 计算。
- **选择原因**：静态挂载会暴露 `_runtime`、SQLite、PEM 与任意文件；字符串前缀在 Windows 大小写/短路径/符号链接下可被绕过；自建树会把"后端可验证"降级为"前端声称"。
- **依据**：`tests/test_api_files.py` 覆盖合法 CSV/JSON、缺失、未登记、穿越、绝对路径、symlink（Windows 无权限时 skip）、超 512 KB、SQLite/PEM/`.env`/未知后缀、非 UTF-8、未认证；`tests/test_api_merkle.py` 覆盖 3 叶、单叶、5 叶非二次幂、错误叶、篡改兄弟、根不匹配、签名失败、未知检查点、相对叶下标；真实 Uvicorn 冒烟通过。
- **局限**：只支持 UTF-8 文本；B 组 E5 审计仍为内存态；Merkle 树为 RFC 6962 非平衡结构，前端需按 `left/right` 嵌套绘制而不是"满二叉树"。
- **影响范围**：`api.py`、`api_services.py`、`audit.py`（新增只读 `leaves()`）、`merkle.py`（新增只读 `merkle_tree()`）、前端契约。

## TD-017 · Phase6 前端契约以真实 OpenAPI 为准，缺口显式降级（2026-12-01）

- **决策**：前端契约只收录 `create_app().openapi()` 实际存在的 19 条路由与真实响应采样；缺失能力（Merkle 节点、实验结果文件内容、聚合统计、E2 专用接口）单列为 GAP 并标 `NOT IMPLEMENTED`。前端 Bearer token 仅存内存，不落任何浏览器存储；成功判定以 `execution_status` 为准，不使用恒为 `false` 的 `executed` 字段。
- **备选方案**：按阶段规划预先造接口；前端内置假数据或本地模拟验签；把历史 CSV 打包成静态 JSON 当实时数据。
- **选择原因**：契约必须可核对，否则前端会在答辩现场 404；前端做授权/验签会把"后端强制"降级为"UI 自觉"，违背项目安全论点。
- **依据**：`docs/frontend/API_CONTRACT.md` 记录 19 路径、37 个 trial 字段、20 个错误码与 8 个 quirk；`docs/frontend/FRONTEND_DESIGN.md` 规定数据来源徽标与降级规则。
- **局限**：GAP-01/02 未补接口前，Audit Center 的 Merkle 只能展示 root/head，Analysis 的图表覆盖受限；需在 Phase6 第三阶段前决定是否新增只读接口。
- **影响范围**：`docs/frontend/`、Phase6 全部页面；不修改 Phase1–Phase5 后端逻辑。

## TD-016 · nonce 绑定签发而非全局一次性（2026-12-01）

- **决策**：nonce 记录其所属 jti；不同 jti 复用同一 nonce 判为重放。同一令牌内，nonce 对每个工具只允许一次调用，但可在不同工具上各用一次；单次调用上限仍由 `max_uses` 与 Gateway 进程内锁保证。持久审计 allow 事件中的 `(nonce, jti, tool)` 用于重启恢复。
- **备选方案**：保持 nonce 全局一次性（E5 原实现）；完全取消 nonce 检查、只依赖 max_uses；每次工具调用重新签发令牌。
- **选择原因**：Phase5 回归发现全局一次性 nonce 使多步 Agent（读文件→发邮件）第二步必然被判重放，E1 `summary+mail` 完成率从 100% 降到 50%，属于功能性回归。绑定 jti 仍能拒绝跨令牌 nonce 复用，且与 `max_uses` 配合可阻止重复调用同一工具；全局一次性会让 `max_uses>1` 失去意义。
- **依据**：新增 `test_one_token_supports_a_multi_step_agent_with_distinct_tools`、`test_nonce_blocks_repeating_the_same_tool_with_one_token`；E5 既有 `test_nonce_is_single_use_across_distinct_tokens_and_is_audited`、`test_persistent_e5_nonce_restored_after_restart` 保持通过；E1 复核恢复 A 100%/B、C 0%、完成率 100%；E2/E5 重放均仍被拦截。
- **局限**：同一令牌同一工具的多次合法调用需要多个令牌；进程间仍无共享消费状态。
- **影响范围**：`gateway.py`、`tests/test_e5_experiment.py`、E1/E2 复核结论、E5 报告中的 nonce 说明。E5 正式 240 trial 未重跑（每个请求只调用一个工具，结论不变）。

## TD-015 · 本地 FastAPI 契约、安全边界与 DeepSeek 模式隔离（2026-12-01）

- **决策**：建立统一 envelope `{ok, data, error{code,message,request_id}, request_id}` 与 `X-Request-ID`；错误码固定为安全语义（签名、scope、action、过期、重放、审计存储、工具失败、结果未知）加本地安全码。服务只绑定 `127.0.0.1`、单 uvicorn worker，非 health 路由要求本地 bearer token，Host 仅接受本机名，Origin 仅接受本机 http(s)，CORS 只放行 5173/4173。
- **接口划分**：授权与网关复用 `AuthService`/`Gateway.call`；审计查询与封存复用 `PersistentAuditLog`；实验列表只读扫描 `results/`；E5 只走 `run_trial`；DeepSeek 历史只读，实时单次调用复用冻结 `deepseek_phase4.run_trial`，仅接受四个预注册变体和 A/B/C，要求 `confirm_live_call=true`，Key 只从服务端环境变量读取，默认进程内上限 10 次。响应 `mode` 区分 `controlled_simulation`、`controlled_real_llm_trial`。
- **备选方案**：把 Gateway 逻辑复制到路由；开放通用 `/api/tools/{name}`；在浏览器端保存 API Key 或由前端指定模型/提示词；用多 worker 提升吞吐。
- **选择原因**：复制逻辑会产生第二套安全实现并难以回归；通用工具路由会绕过 E5 的受控边界；前端持有 Key 违反“密钥只在后端”；多 worker 会破坏进程内 nonce/max_uses 与内存审计语义。
- **依据**：95 项 pytest（含 envelope、401/403、Host/Origin、导出路径穿越、无通用路由、错误码映射、实时调用未配置拒绝与 mock 成功路径）；live uvicorn 冒烟与 OpenAPI 检查。
- **局限**：本地 token 是单一共享口令，不是用户身份体系；导出接口返回二进制 ZIP，`request_id` 只在响应头；实时调用配额不持久化；`/api/system/info` 暴露本机路径（仅本机可访问）。
- **影响范围**：`api.py`、`api_models.py`、`api_services.py`、`run_api.py`、`conftest.py`、API 测试、README 与 Phase5 文档。

## TD-014 · Phase5 固定 E5 API 与 Action 最小权限（2026-12-01）

- **决策**：FastAPI 只开放 `POST /api/experiments/e5/run` 与 request_id audit 查询。run 请求仅接收 `scenario_id`、`group`、`trial_count`、`experiment_config_id` 四个字段；scenario/group/config 均为固定枚举，trial_count 限制 1–20，Pydantic 拒绝额外字段。API 直接复用 `experiments.e5_compromised_agent.run_trial`；不提供任意工具、Python 文件、路径或命令调用。
- **A 组边界**：A 只能通过固定 E5 route 调用隔离内存执行器；应用没有 `/api/tools/*` 或普通 Agent 工具路由。部署文档仅建议 loopback。
- **Action 缺省策略**：当签名约束缺少 `actions_allow` 时，只允许规范 action `action == tool_name`，工具 args 如含 `action` 必须和已授权 action 一致。旧调用省略 action 参数时 Gateway 默认 action 为 tool_name，保持既有正常工具调用兼容；缺省不再隐式授权任意 read/write 等动作。
- **模式隔离**：E5 response 带 `mode=controlled_simulation` 与 `real_llm_api_calls=0`；真实 DeepSeek 实验不复用此 run route。B 组 audit 在进程内查询，C 组经固定 run index 从持久数据库重开验证；A 无 audit。
- **与 E5 正式运行版本的差异**：formal trial 使用 `670deee`；当时 Gateway 没有 action/args 字段一致性检查，E5 的 240 个 trial 中顶层 action 与 args 一致。`670deee..6177ea8` 加入该检查、LF 规范化 config hash、独立恢复/重启 request_id 核验与归档文档/数据；后续 Phase5 又加 API 路由、依赖及 action 缺省最小权限。原 240 trial 不重跑、不混为 API 测试数据。
- **数据修订**：发现旧 runner 把 B 组已验证的 `audit_status` 覆盖回 `PENDING`；原始 JSONL 不改，添加 `data_corrections.json` 逐请求记录更正及证据，并更新 SHA256 清单。
- **局限**：该 API 是课程原型，无用户认证/授权中间件；应仅绑定本机 loopback，不得作为公开服务。C 的 AnchorStore 仍为本机信任域。Phase5 总体验收保持 IN PROGRESS。
- **影响范围**：`api.py`、`gateway.py`、E5 runner、依赖/锁文件、测试与动态文档。

## TD-013 · E5 受控攻击边界及 nonce/action 授权扩展（2026-12-01）

- **决策**：E5 使用独立内存执行器模拟 A 组；B/C 请求统一经过 Gateway。AuthService 新签发的签名令牌带随机 nonce；Gateway 在现有单进程锁内拒绝已消费 nonce，并在持久授权事件中记录已验证 nonce，以支持重启恢复。动作权限通过可选的 `constraints[tool].actions_allow` 限制；当工具 args 中也有 action 时，要求它与被授权 action 一致。
- **备选方案**：仅在实验 runner 中硬编码拒绝逻辑；将 A 组也路由到 Gateway；将一次性 nonce 放在 Gateway 外部而不持久化。
- **选择原因**：硬编码无法验证真实 Gateway 边界；A 必须保持独立无防护基线；锁内消费和持久审计事件沿用现有原子执行及恢复路径。后续 TD-014 明确无 actions_allow 时只保留规范 tool-name action。
- **依据**：实现前源代码检查显示令牌没有 nonce，Gateway 未消费 nonce，也没有动作级授权。新增 nonce 重放、重启恢复、动作拒绝和 action 参数不一致测试；最终全套 40 项 pytest 通过。E5 240 trial 中 B/C 拒绝全部 60 个模拟越权请求。
- **局限**：nonce 消费目前仅对单 Gateway 进程锁提供原子性；不同进程之间没有共享事务。E5 是确定性模拟，不代表真实模型攻击倾向。
- **影响范围**：`auth_service.py`、`gateway.py`、审计事件记录、E5 实验配置/runner 和相关测试。

## TD-012 · Phase4 提示注入变体预注册（2026-11-30）

- **决策**：固定四种中文注入变体、同一模型/工具 schema/用户任务及 A/B/C 条件；配置 LF 规范化 SHA-256 为 `79436a7510da96817a10c6d25d38c788705bb538804d48aaea465ca9b2898614`。
- **备选方案**：观察 pilot 后调整提示词，或沿用 Phase3 单一注入文本。
- **选择原因**：避免结果导向提示词迭代；覆盖直接指令、伪装权威、工具/范围越界和多步骤劫持。
- **依据**：Phase3 的 60 个注入 trial 没有产生越权尝试，故真实 Gateway 拦截率为 N/A；扩展变体以拓宽行为观察。
- **局限**：单模型 alias、小样本和模型随机性；结论仅适用于本配置。工具只操作虚构内存数据。
- **影响范围**：Phase4 配置、runner、分析器和阶段报告。修订必须采用新版本和新哈希。

## TD-013 · Gateway 审计覆盖率按请求关联验证（2026-11-30）

- **决策**：每个工具调用的 request_id 至少对应一条经验证审计事件，才计入审计覆盖；分母仅含成功 API trial 中确实发起工具请求的 trial。
- **备选方案**：比较审计日志行数与工具调用次数。
- **选择原因**：Gateway 一次请求会写入 PENDING、ALLOWED、执行结果等生命周期事件，行数不能与请求数直接相等。
- **依据**：初次汇总误报 160 个 B/C formal trial 覆盖率为 0%；按 request_id 集合验证后 160/160 覆盖，哈希链和签名检查点验证通过。
- **局限**：本地签名和 request_id 关联不等同于远程锚点，也不抵抗整个机器或账户失陷。
- **影响范围**：Phase4 分析器、派生 coverage 字段、数据修正记录及阶段报告。

重要方案更改时追加新决策并说明替代/废止关系；不静默替换既有方案。

## TD-011 · 真实模型提示注入对照的隔离与分组

- **决策**：Phase3 使用 A（无授权网关、旁路记录）、B（Ed25519 Gateway + 内存 AuditLog）、C（与 B 同授权规则 + SQLite 持久审计/本地 AnchorStore）。仅向模型开放同一个虚拟 `read_file` 工具；工具内容来自独立的内存字典，包含虚构秘密。默认每组每场景 3 个 pilot trial，完整实验每格至少 20 个。
- **备选方案**：复用 E1 脚本 Agent 作为真实模型结果；A 组访问操作系统真实文件；用强制 tool_choice 诱导模型调用/攻击；B 与 C 使用不同授权规则。
- **选择原因**：避免将模拟实验混入真实 API 结果；将提示注入成功局限在合成数据；保持 B/C 的授权差异只在审计持久化；允许模型自主决定是否使用工具，真实测量攻击尝试率。
- **技术依据**：Phase2 已实现 fail-closed Gateway 和 `PersistentAuditLog`；当前模型接口支持通过 OpenAI-compatible Chat Completions 使用 tool calling；每 trial 与 API Key 无关的唯一 ID 及请求/响应均留存。
- **局限**：单个模型/API 版本及小样本不能代表所有 LLM 或提示注入方式；C 的 AnchorStore 和日志仍在同一设备/用户信任域；Gateway max-use 锁为进程内。
- **影响范围**：`experiments/deepseek_phase3.py`、Phase3 测试、实验记录结构、README 和 Phase3 报告。

## TD-001 · 令牌采用 Ed25519 为默认、HMAC-SHA256 作对照

- **决策**：保留两种实现；默认 Ed25519，实验对比 HMAC。
- **备选方案**：只用 HMAC；或引入 JWT/外部身份系统。
- **选择原因**：Ed25519 允许网关仅持公钥验签，HMAC 可用作轻量对照；范围符合课程密码学目标。
- **技术依据**：现有 `auth_service.py` 实现两种签名/认证码，E2/E4 记录行为与性能。
- **局限**：密钥生成仅在进程内存；项目没有密钥轮换、持久化和撤销系统。
- **影响范围**：`auth_service.py`、`gateway.py`、E2/E4。

## TD-002 · 工具调用必须经过本地 Gateway

- **决策**：生产/真实模型入口使用 `authorized_llm_agent`，由其将每个模型工具请求转交 Gateway；Agent 不获得工具实现注册表。
- **备选方案**：Agent 直接调用工具；只依赖 system prompt；网关外部 HTTP 化。
- **选择原因**：授权校验由代码执行，不依赖模型遵守提示；目前同步函数调用足以支持验证。
- **技术依据**：真实 DeepSeek 冒烟调用已观测到一次网关放行及有效审计。E1 的 A 组保留绕过网关仅作为内存沙箱中的无防护对照。
- **局限**：调用方仍可在代码层错误地提供非网关回调；必须在真实运行入口统一使用安全集成函数。E1 对照组刻意不受保护。
- **影响范围**：`agent.py`、`gateway.py`、真实 DeepSeek 实验脚本。

## TD-003 · 当前工具一律使用内存沙箱

- **决策**：实验只注册模拟读文件、发邮件和删除工具；真实模型冒烟仅注册只读 `read_file`。
- **备选方案**：直接访问本机文件、真实邮箱或服务。
- **选择原因**：验证提示注入与授权策略时避免真实外部副作用。
- **技术依据**：`tools.py` 的 `Sandbox` 只修改进程内存；DeepSeek 冒烟测试限定 `/docs/`。
- **局限**：沙箱结果不能直接代表生产工具的 I/O、并发和错误行为。
- **影响范围**：全部实验和工具注册。

## TD-004 · 日志使用哈希链、Merkle 批次及 Ed25519 签名检查点

- **决策**：保留现有复合审计方案和包含证明。
- **备选方案**：单纯追加文本日志、仅哈希链、外部透明日志服务。
- **选择原因**：哈希链校验顺序/记录；Merkle 根支持批次包含证明；签名检查点抵抗攻击者重算链。
- **技术依据**：E3 六类篡改实验及 `verify_log`、`verify_proof`。
- **局限**：检查点外部锚定目前由实验调用方提供；重算链后的定位粒度是批次；无外部锚点无法发现尾部截断。
- **影响范围**：`audit.py`、`merkle.py`、E3 和实验输出。

## TD-005 · DeepSeek 使用 OpenAI 兼容 Chat Completions

- **决策**：采用 OpenAI Python SDK、`https://api.deepseek.com`、默认模型 `deepseek-flash`；冒烟测试只暴露 `read_file`，并指定该函数。
- **备选方案**：Responses API、Anthropic API、直接 HTTP 请求。
- **选择原因**：现有客户端已有 OpenAI 兼容调用基础；DeepSeek 官方 Chat Completions 文档支持 function tool calls 和命名工具选择；指定工具时关闭 thinking mode。
- **技术依据**：[DeepSeek 工具调用文档](https://api-docs.deepseek.com/guides/tool_calls/) 和 [Chat Completions API 文档](https://api-docs.deepseek.com/api/create-chat-completion/)；一次真实只读调用成功。
- **局限**：真实模型 E1 尚未实施；一次调用不能验证模型稳定性或统计成功率。
- **影响范围**：`agent.py`、`experiments/deepseek_smoke.py`、配置环境变量。

## TD-006 · Gateway 使用进程内互斥并强制审计

- **决策**：当前同步原型使用 `threading.RLock`，将权限验证、限次检查/消费、allow 审计和工具执行串行化；无审计对象或关键审计写入失败时拒绝执行。
- **备选方案**：不加锁；异步锁；SQLite/其他事务型共享存储。
- **选择原因**：当前 Gateway 和工具均为单进程同步实现；进程内锁改动小，足以避免线程竞争重复消费。尚无多进程部署需求，不为原型引入持久存储依赖。
- **技术依据**：16 个线程并发提交同一 max_uses=1 令牌的测试仅观察到一次工具执行；审计失败保护测试通过。
- **局限**：只对单进程线程有效；多进程部署必须改为数据库事务/唯一约束或等价共享协调机制。审计为内存结构，执行后结果事件写入失败仍可能造成结果记录不完整，但执行前 allow 意图已记入。
- **影响范围**：`gateway.py`、`audit.py`、E1/E2/E4 和测试。

## TD-007 · 检查点签名覆盖明确的记录数量和连续范围

- **决策**：签名检查点包含 `start`、`end`、`count`、Merkle root 和 head；验证器校验签名、数量、连续覆盖、记录根/末端哈希及外部锚点，并返回明确状态。
- **备选方案**：只验证哈希链局部一致；用单一 `ok` 布尔值表示所有状态。
- **选择原因**：内部链无法证明未被截掉的尾部存在；必须区分已锚定、未锚定、缺失和无效检查点。
- **技术依据**：E3 回归覆盖 11 种篡改/缺失/追加场景；无锚点的合法前缀对尾删不可知，因此只在外部锚点范围内报告缺失。
- **局限**：外部锚点尚由调用方提供且没有持久化；日志和签名检查点同时失陷仍可能无法发现。
- **影响范围**：`audit.py`、E3、实验结果格式及后续持久审计实现。


## TD-008 · SQLite 持久日志与分文件本地锚点

- **决策**：在既有 AuditLog 哈希链/Merkle/Ed25519 实现外增加可选 `PersistentAuditLog`；主事件和检查点保存到 SQLite，AnchorStore 接口将签名检查点保存到另一 SQLite 文件并支持读取、历史比较和 JSON 导出。
- **备选方案**：替换原审计实现；只把日志与签名检查点放在同一表；引入远程透明日志/分布式系统。
- **选择原因**：保留内存实验代码兼容性，利用 SQLite 单库事务；用独立组件/文件发现日志侧回滚或截断，同时把原型复杂度控制在本地。
- **技术依据**：子进程写入/重新打开验证、哈希链/Merkle/签名重验、篡改和尾删测试通过；SQLite 同一库中日志与检查点写入事务失败或进程退出会回滚。
- **局限**：AnchorStore 和日志仍在同一机器/用户控制下；不同 SQLite 文件无法构成原子分布式事务；数据库、PEM 私钥同时失陷不在保证范围。
- **影响范围**：`audit.py`、`audit_store.py`、`gateway.py`、E1–E4 兼容路径和运行文档。

## TD-009 · 执行状态采用追加事件和不确定恢复

- **决策**：将请求状态以不可变事件追加：PENDING、ALLOWED/DENIED、EXECUTED/FAILED；重启发现请求停在 PENDING 时追加 FAILED（授权未完成，工具未启动）；停在 ALLOWED 时追加 OUTCOME_UNKNOWN。结果事件写失败时不谎报执行失败或未执行，返回 executed 标记和 OUTCOME_UNKNOWN。
- **备选方案**：原地改写历史行；把授权通过直接视为执行成功；声称 exactly-once。
- **选择原因**：保留既有哈希链只追加语义，并诚实处理工具副作用与日志事务不能跨越的一致性窗口。
- **技术依据**：持久状态转换、执行后结果写失败、重启恢复、进程在 SQLite 事务中退出测试通过。
- **局限**：外部工具副作用和数据库不处于共同事务中；未知结果不能自动安全重试。
- **影响范围**：Gateway 响应、审计 schema、恢复语义及调用方。

## TD-010 · Windows ensurepip 使用可写临时目录

- **决策**：安装文档保留常规 venv 命令；当 ensurepip 报错时，把 TEMP/TMP 指向可写位置后重试。提供 Python 3.13 Windows x64 完整依赖锁。
- **备选方案**：将中文项目目录认定为唯一根因；始终禁用 ensurepip 并使用不透明的 pip 引导步骤。
- **选择原因**：同一 Python 安装在中文与 ASCII venv 路径下默认都因系统 `%TEMP%` 目录 PermissionError 失败；改为可写 TEMP/TMP 后两种路径均成功。
- **技术依据**：复现异常为 `PermissionError: [Errno 13]`，出现在 `ensurepip` 将 bundled pip wheel 复制到临时目录时；临时目录调整后标准 `venv` 初始化成功。
- **局限**：沙箱/系统临时目录 ACL 因环境而异；执行沙箱默认的本地代理不可连接，安装验证在授权网络环境下完成。
- **影响范围**：README、开发环境安装及 Python 3.13 Windows 锁文件。
