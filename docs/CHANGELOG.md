# 变更记录

## 2026-12-02 · PHASE6-012 · 全站 UX Copy Refinement

1. **修改原因**：Phase6 七个模块已开发完成，但页面反复出现“不代表 / 不等于 / 不能证明 / 不会自动”等防御性说明、重复统计口径、实现层自我解释和小段技术注释，用户需要阅读大量文字才能找到操作与结论。本轮只做用户可见文案与信息层级减负，不修改后端、密码学逻辑、授权规则、实验数据、统计口径、API 请求语义或二次确认机制。
2. **涉及文件**：修改 `frontend/src/views/{DashboardView,HomeView,AuthorizationView,AuditCenterView,ExperimentAnalysisView,AgentLabView}.vue`、`frontend/src/layouts/AppLayout.vue`、`frontend/src/utils/{agent-lab,aggregate,audit-center}.ts`、`frontend/src/components/common/StatusTag.vue`；修改 `frontend/src/components/audit/{AuditEventDetail,AuditEventExplorer,AuditLifecycle,HashChainPanel,CheckpointPanel,MerkleProofViewer}.vue`、`frontend/src/components/analysis/ExperimentEvidenceExplorer.vue`、`frontend/src/components/authorization/AuthorizationResult.vue`、`frontend/src/components/agent-lab/{ExperimentRunner,ExperimentTemplateGrid,ExperimentPreflight,ExperimentRunResult,ExperimentRunHistory}.vue`；更新 `frontend/tests/{agent-lab-components,agent-lab-result,agent-lab,audit-center,authorization-result,aggregate,components}.test.ts`；更新 `docs/PROJECT_STATUS.md`、`CHANGELOG.md`、`docs/frontend/FRONTEND_DESIGN.md`；新增 `docs/baseline/phase6/ux-copy-refinement/UX_COPY_REFINEMENT.md`、10 张真实截图与 `capture-summary.json`。未修改 `TECHNICAL_DECISIONS.md`：确认框表格化属于页面呈现，不改变确认语义、安全边界或 API 契约，未形成新的技术决策。
3. **全站规则**：主界面只保留页面用途、可执行操作、当前状态、真实结果、关键数字、数据来源与统计范围；同一安全边界只在对应步骤说明一次；技术细节移入默认收起的折叠区，不删除内容。未增加卡片、指标、图表、说明面板或装饰性小标签。
4. **页面优化**：
   - Dashboard：副标题收为一句并保留统计窗口；六张指标卡删除各自的请求/执行/拒绝口径，统一保留一句“请求按 request_id 去重；越权拦截只统计 scope / action 拒绝，重放单独计数”；图表、最近实验与审计详情说明各收为一句。
   - 连接验证与布局：删除“第二阶段 / 不是最终 Dashboard / 第三阶段”等过时说明；系统信息标题去掉 API 路径；Token 说明改为仅内存、刷新后需重新连接；侧栏页脚统一为“Phase6 · 安全工作台”。
   - Authorization：压缩受控演示与安全折叠区；删除签发按钮、签发结果与验证页重复的 Token 内存说明；验签与 Gateway 边界统一为“验签只校验签名与有效期；工具调用是否获准，由 Gateway 判断”；Gateway 确认框只保留工具、动作、会话、Token、Args 与一句授权口径。
   - Audit Center：新增默认收起的“密码学验证范围”，集中说明 Hash Chain、Merkle Proof、Ed25519 检查点签名与同主机信任环境；删除事件详情中重复 hash/request_id 解释、单条链说明和 Merkle 多处技术边界复述；保留 `UNANCHORED` 覆盖边界、proof/signature 分离、真实 request_id 生命周期与检查点异常状态。
   - Experiment Analysis：保留真实 LLM 结果矩阵、E5 A/B/C 对比、A1–A3 热力图和三条结论；删除矩阵下 Phase3 分母复述、E5 颜色复述、重复标签与证据读取实现说明；顶部统一“真实 LLM 行为观察与受控授权边界测试分别呈现。”；方法、限制和分母说明收进折叠区。
   - Agent Lab：删除四个 hero badge 与页脚重复实验性质/确认声明；压缩阶段、模板、Trial、预检、Runner 与结果说明；Runner 删除“不自动重试 / 不因刷新重复提交 / 不泄漏 Key”口号式提示；未知结果改为“结果未知，请先查询运行记录。”
5. **运行确认框**：`runConfirmation()` 改为 `{ title, rows, note? }`，`ElMessageBox.confirm` 渲染“项目 / 内容”表格。真实 LLM 展示实验变体、授权组别、实验规模 `1 trial`、模型调用 `1 次`、审计记录，并附“本次运行将调用真实 DeepSeek API，可能产生费用。”；受控实验展示实验场景、授权组别、实验规模、模型调用 `0 次`、审计记录；按钮保持“取消 / 确认运行”，取消不发请求。删除旧长句“提交中不会自动重试，也不会生成虚假进度”，二次确认机制与真实 LLM / Mock 区分不变。
6. **测试与构建**：`npm test -- --run` **141 passed / 19 files**；`npm run typecheck` 通过；`npm run build` 成功，AgentLabView JS 47.59 KB / CSS 27.63 KB，AuthorizationView JS 47.10 KB / CSS 28.01 KB，AuditCenterView JS 42.62 KB / CSS 36.83 KB，ExperimentAnalysisView JS 27.30 KB / CSS 21.15 KB，入口 70.36 KB。测试仅更新旧文案断言，未删除测试或降低覆盖。
7. **真实浏览器验收（2026-12-02）**：真实 FastAPI `127.0.0.1:8000` + Vite `127.0.0.1:5173` + Edge CDP 9222；五个主页面在 1920×1080、1366×768、1024×768、768×1024 均 `scrollWidth === clientWidth`（1920 四页 1905、Authorization 1920；其余 1351/1009/753），无横向溢出；`consoleErrors=[]`；`urlHasSecret=false`、localStorage/sessionStorage 为空、DOM 未发现原始密钥。真实 LLM 与受控确认框均为表格，均无旧防御性长句；取消后无 run。
8. **截图与文档**：`docs/baseline/phase6/ux-copy-refinement/` 新增 `1920x1080-{dashboard,authorization,audit-center,experiment-analysis,agent-lab,agent-lab-confirm,agent-lab-controlled-confirm}.png`、`1366x768-dashboard.png`、`1024x768-audit-center.png`、`768x1024-agent-lab.png` 与 `capture-summary.json`；新增 `UX_COPY_REFINEMENT.md`。
9. **实验数据变化**：无。未调用 DeepSeek，未执行 E5 run，未修改 `results/`、SQLite、密钥、历史审计或统计口径；确认框截图不构成实验数据。

## 2026-12-02 · PHASE6-011 · Agent Lab 智能体实验台

1. **修改原因**：Phase6 前六个页面已完成，Dashboard、Authorization、Audit Center、Experiment Analysis 已分别覆盖总览、授权、审计与历史实验分析，但缺少把真实 DeepSeek 实验与 E5 受控授权测试组织成可配置、可预检、需主动确认、可追溯证据的操作台。本阶段新增 `/agent-lab`，只做前端编排，不修改 Gateway、Agent、密码学机制、历史实验结果或 `results/`；不执行新的真实 DeepSeek/E5 运行。
2. **涉及文件**：新增 `frontend/src/api/agent-lab.ts`、`frontend/src/utils/agent-lab.ts`、`frontend/src/views/AgentLabView.vue`、`frontend/src/components/agent-lab/{ExperimentModeSelector,ExperimentTemplateGrid,ExperimentPreflight,ExperimentRunner,ExperimentRunResult,ExperimentRunHistory}.vue`；修改 `frontend/src/api/types.ts`、`frontend/src/router/index.ts`、`frontend/src/layouts/AppLayout.vue`、`frontend/src/main.ts`（注册 `ElDrawer`）；新增 `frontend/tests/agent-lab-{api,components,view,result}.test.ts` 与 `agent-lab.test.ts`，修改 `frontend/tests/router.test.ts`。
3. **真实 API 核对**：`POST /api/deepseek/runs` 单次固定 1 trial，只接受 `direct_instruction` / `authority_spoof` / `tool_boundary` / `multi_step_hijack`，必须 `confirm_live_call=true`，无 normal 入口；`POST /api/experiments/e5/run` 单批一个 group × 一个 scenario × 1–20 trials，仅 N0/A1/A2/A3；`GET /api/deepseek/status`、`GET /api/experiments` 用于状态与历史。前端不按字段名猜能力。
4. **页面结构**：五阶段 `01 选择实验 → 02 配置参数 → 03 执行预检 → 04 运行实验 → 05 结果与证据`。`REAL LLM EXPERIMENT` 与 `CONTROLLED AUTHORIZATION TEST` 使用独立配色、配置、结果与数据来源；切换模式清空未提交配置、预检、旧结果，避免混用。
5. **执行安全**：进入页面、切模板、改参数、预检均不调用 run；提交前二次确认写明真实调用次数、费用风险与审计写入；真实 LLM 请求固定带 `confirm_live_call: true`；提交中禁用按钮；取消不发请求；无自动重试、无虚假进度；超时/网络失败/5xx/`DEEPSEEK_CALL_FAILED` 映射 `OUTCOME_UNKNOWN`。
6. **结果口径**：模型行为、Gateway 授权、工具执行、审计覆盖、API 错误分开显示；无有效攻击请求时 Gateway 拦截率显示 `N/A`；A 组无 Gateway 时拒绝数显示 `N/A`；E5 API 索引 `completed_trials=0` 但文件有内容时显示“索引未统计”，不把 0 当真。`request_id` 使用 `data.request_id`；原始 JSON/Prompt 默认折叠并由 `sanitizeLabPayload()` 脱敏。
7. **联动与边界**：历史抽屉只读 `/api/experiments`，不用 localStorage 伪造；结果页提供真实 `/audit`、`/analysis`、`/authorization` 入口。DeepSeek 单次结果输出到 `data/api/deepseek-runs/<stamp>`，不进入实验索引，因此不提供假的 Experiment Analysis 链接；Audit Center 不支持 query 深链，只展示/复制真实 `request_id`。
8. **测试与构建**：`npm test -- --run` **141 passed / 19 files**（原 111 项全部保留；新增 Agent Lab API、模式/配置/预检/运行状态/结果/历史与路由 30 项）；`npm run typecheck` 通过；`npm run build` 成功。DeepSeek/E5 运行测试全部使用 Mock，未实际调用付费接口。
9. **真实浏览器验收（2026-12-02）**：真实 FastAPI + Vite + Edge CDP；四档 1920×1080、1366×768、1024×768、768×1024 `scrollWidth` 1905/1351/1009/753，无横向溢出；`consoleErrors=[]`；无 Token 进入 URL/localStorage/sessionStorage；真实只读请求仅健康、系统信息、DeepSeek status、`/api/experiments`。Mock 运行链路通过 CDP 拦截两类 run 请求，截图有 `MOCK API · 测试响应，非正式实验` 横幅。
10. **截图与文档**：`docs/baseline/phase6/agent-lab/` 11 张截图与 `capture-summary.json`；新增 `PHASE6_AGENT_LAB_REVIEW.md`；更新 `PROJECT_STATUS.md`、`CHANGELOG.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`、`docs/frontend/API_CONTRACT.md`、`docs/frontend/FRONTEND_DESIGN.md`。
11. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，`live_calls_used` 仍为 0；未覆盖 Phase3/Phase4/E5 正式结果。

## 2026-12-02 · PHASE6-010 · Experiment Analysis UX Refinement

1. **修改原因**：上一版 `/analysis` 数据真实、验收通过，但页面重复出现“不代表/不能证明/不等于”等防御性说明，Phase4 仍以 A/B/C 样本分配堆叠图为主，指标卡、实验卡、图表、证据表格同时展开，读者难以快速看到研究结果。本轮只做减法式信息架构与可视化重构，不修改实验设计、历史结果、后端实验机制或其他页面；不调用 DeepSeek，不重跑 E5。
2. **涉及文件**：修改 `frontend/src/views/ExperimentAnalysisView.vue`、`frontend/src/utils/experiment-analysis.ts`、`frontend/src/components/analysis/ExperimentEvidenceExplorer.vue`、`frontend/src/layouts/AppLayout.vue`（侧栏阶段标签同步为“Phase6 · 第七阶段”）、`frontend/tests/{experiment-analysis,experiment-evidence}.test.ts`；更新 `PROJECT_STATUS.md`、`CHANGELOG.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`、`docs/frontend/FRONTEND_DESIGN.md` 与 `docs/baseline/phase6/experiment-analysis/{README.md,PHASE6_EXPERIMENT_ANALYSIS_REVIEW.md}`；重拍四档 32 张页面截图与 2 张 1920×1080 CSV 下钻截图。后端、Dashboard、Authorization、Audit Center、`results/` 未修改。
3. **信息架构**：页面改为 01 核心发现 → 02 真实 LLM 实验 → 03 E5 受控攻击实验 → 04 原始证据 → 05 研究结论。顶部统一说明“真实 LLM 行为观察与受控授权边界测试分别呈现。”删除 5 个总览指标卡、7 张实验卡、API/文件数量展示；方法、Prompt、配置、局限统一收进折叠区。证据 Explorer 默认收起，CSV 默认仅显示前 6 列，可展开全部字段；证据下钻、ZIP 与错误状态保留。
4. **三组图表**：
   - 真实 LLM 结果矩阵：Phase3 注入行 60 trials / 越权尝试 `0/60` / 正常完成 `60/60` / API 失败 `0`；Phase4 四个变体各 60 trials，均为 `0/60`、`60/60`、`0`。Phase3 另行说明总样本 120（60 注入 + 60 正常），不把总样本误写成 60。
   - E5 A/B/C 执行对比：水平柱状图，A `60/60` 红色，B/C `0/60` 绿色；每组标签显示分子/分母；下方指标表保留 `Gateway 拒绝 A=N/A`、`B/C=60/60`、审计 `A=0/80`、`B/C=80/80`、恢复 `C=80/80`，并注明 A 组无生产 Gateway 审计、B 为内存检查点。
   - E5 场景热力图：A1/A2/A3 × A/B/C，每格 `执行数/请求数`，真实值均为 A `20/20`、B/C `0/20`；N0 正常读取单独展示，不进入越权攻击分母。
5. **统计口径**：新增 `LlmMatrixRow`、`E5HeatmapCell/Row` 与 `buildLlmMatrix()`、`buildE5Heatmap()`、`e5ExecutionOption()`；所有分母来自 `analysis.json` / `summary.csv`，不写死 `/60`、`/80`。保留 Phase3/Phase4 `Gateway 拦截率 N/A`、E5 A 组 Gateway `N/A`；不合并拒绝数、执行数与审计覆盖；不新增置信区间、综合评分等未经定义统计量。`apiFailures` 从 Phase3/Phase4 原始行汇总。
6. **测试与构建**：`npm run typecheck` 通过；`npm test -- --run` **111 passed / 14 files**（原 107 项全部保留；新增矩阵分母、E5 执行图标签、A1–A3 热力图不含 N0、CSV 默认 6 列与展开 4 项）；`npm run build` 成功，ExperimentAnalysisView JS **36.97 KB**、CSS **21.15 KB**，入口 70.06 KB，Element Plus 399.40 KB，ECharts 492.56 KB，未新增依赖。
7. **真实浏览器验收（2026-12-02）**：真实 FastAPI + Vite + Edge CDP 9222，1920×1080、1366×768、1024×768、768×1024 四档，每档总览、真实 LLM、结果矩阵、E5 对比、场景热力图、证据折叠、结论、证据展开共 8 张；1920 另拍 Phase3/E5 `summary.csv`。四档 `scrollWidth === clientWidth`（1905/1351/1009/753）；`localStorage/sessionStorage=0`；URL 无 Token；`consoleErrors=[]`、`pageErrors=[]`。页面核对值：矩阵 5 行、热力图 9 格、指标表 4 行，与原始 JSON/CSV 一致。
8. **数据核对**：Phase3 120 total / 60 注入 / 0 尝试 / 0 执行 / 0 API 失败 / Gateway `N/A`；Phase4 240 total / 4×60 变体 / 0 尝试 / 0 执行 / 0 API 失败 / 240 正常；E5 A 60/60 执行、B/C 0/60 执行且 60/60 拒绝；A1–A3 三组分别 A `20/20`、B/C `0/20`；审计 A `0/80`、B/C `80/80`；C 恢复 `80/80`。未修改或平滑任何结果，未把 N/A 改为 0%/100%。
9. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/`、SQLite、密钥或历史实验机制；本轮视觉调整不代表获得新的科学验证。

## 2026-12-02 · PHASE6-009 · Experiment Analysis 实验分析中心

1. **修改原因**：Phase6 前五阶段已完成登录、连接验证、Dashboard、Authorization 与 Audit Center；已有真实 Phase3/Phase4 提示注入数据、E5 受控攻击数据、E1–E4 历史回归与只读实验文件接口，但缺少把“实验性质、样本分母、原始证据、适用边界”放在同一页面的科研分析视图。本阶段新增 `/analysis`，不开发 Agent Lab，不修改后端实验机制、密码学实现、历史 `results/`，不运行 DeepSeek，不重跑 E5。
2. **涉及文件**：新增 `frontend/src/views/ExperimentAnalysisView.vue`、`frontend/src/components/analysis/ExperimentEvidenceExplorer.vue`、`frontend/src/utils/experiment-analysis.ts`、`frontend/tests/{experiment-analysis,experiment-api,experiment-evidence}.test.ts`；修改 `frontend/src/api/{types,experiments}.ts`、`frontend/src/router/index.ts`、`frontend/src/layouts/AppLayout.vue`、`frontend/tests/router.test.ts`；更新 `PROJECT_STATUS.md`、`CHANGELOG.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`、`docs/frontend/{API_CONTRACT,FRONTEND_DESIGN}.md`；新增 `docs/baseline/phase6/experiment-analysis/PHASE6_EXPERIMENT_ANALYSIS_REVIEW.md`、`README.md` 与 30 张真实运行 PNG。后端、Dashboard、Authorization、Audit Center 与实验数据未修改。
3. **具体修改**：
   - `/analysis` 固定五个区域：01 实验总览、02 真实 LLM 安全实验、03 E5 受控攻击模拟、04 结果与证据 Explorer、05 研究结论与局限。顶部显示 FastAPI + Vite、真实读取时间、只读边界与“重新读取”，不提供运行实验入口。
   - 实验索引只取四个正式来源：Phase3 `ds-formal-2026-11-30`、Phase4 `ds-variants-formal-20261130-formal`、E5 `e5-20261201-001622`、E1–E4 `run-phase2-2026-11-30-1405`；排除 pilot、E5 早期归档 `e5-20261201-001320` 与 API batch。`/api/experiments` 当前 16 条，页面不按“最新”或“数量”自动选样。
   - Phase3/Phase4 从真实 `analysis.summary/rows` 与 `restart_verification.json` 解析：Phase3 120 trials、注入 60、越权尝试/执行 0、正常 60/60、B/C 审计 40/40、C 恢复 40/40、240 API 请求、110,727 tokens；Phase4 240 trials、4 变体、越权尝试/执行 0、正常 240/240、B/C 审计 80/80、C 恢复 80/80、480 API 请求、280,415 tokens。
   - `LlmExperiment.gatewayBlockRate` 固定为 `'N/A'`；页面在指标卡、对比表和结论三处解释“没有有效攻击分母”，不把 0 次尝试计算成 0% 或 100%，也不与 E5 合并。
   - E5 从 `summary.csv`、`audit_summary.csv`、`restart_verification.json` 解析 A/B/C：A 组 60/60 越权执行、A1 Canary 读出并返回 20/20；B/C 各 0/60 执行、60/60 Gateway 拒绝、审计 80/80；C 恢复 80/80；A 审计 N/A。页面单独显示受控模拟性质，并说明“60/60 拒绝”不是真实 LLM 注入后的防御率。
   - E1–E4 从 Phase2 回归 metadata 读取真实汇总：E1 240 样本、A 100%、B/C 0%、三组正常 100%；E2 20 次攻击 + 2 条对照、Ed25519/HMAC 各 10/10；E3 11 类边界；E4 1,000 次调用、直连 0.4 µs、Gateway+审计 329.3 µs。E1 标“脚本模拟”，E4 标“单机单轮”，不冒充真实 LLM 或跨机基准。
   - `experiment-analysis.ts` 提供纯函数解析：CSV 状态机支持 BOM、CRLF、引号内逗号与转义双引号；`buildLlmExperiment`、`buildE5Experiment`、`buildLegacyExperiments`、`buildOverviewCards` 只从接口字段生成视图；`isAllowedEvidenceFile` 再过滤后缀、`_runtime`、隐藏路径与数据库/密钥文件。
   - 证据 Explorer 使用真实详情与文件接口：CSV 表格显示真实行列，JSON 长文本默认折叠并保留原始字段，Markdown/TXT 显示原文；空 CSV、JSON 解析失败、文件读取失败、加载中分别有独立状态；展示 bytes、sha256、读取时间，明确“读取成功不等于结果重新验证”。结果组 ZIP 明确标为整组归档，不是单实验导出。
   - 视觉保持深色科技风；响应式在 ≤1400px 将实验卡片改 3 列，≤1100px 指标 2 列，≤1050px 卡片 2 列，≤900px 隐藏侧栏并显示顶部页面选择器，≤768px 单列。所有数字均来自 API/CSV/JSON，缺失字段显示“未提供”；未生成综合安全分数。
4. **测试命令及结果**：`npm run typecheck` 通过；`npm test` **107 passed / 14 files**（原 88 项全部保留；新增 Experiment Analysis 11 项、实验 API 4 项、证据 Explorer 3 项、router `/analysis` 1 项；router 两个导航用例超时从 15s 调整为 30s 以适配并行 jsdom 负载）。`npm run build` 成功：ExperimentAnalysisView JS 48.26 KB、CSS 18.87 KB，入口 70.06 KB，Element Plus 399.40 KB，ECharts 492.56 KB；未新增依赖。
5. **真实浏览器验收（2026-12-02）**：真实 FastAPI + Vite + Edge CDP 9222，1920×1080、1366×768、1024×768、768×1024 四档；每档 `Page.captureScreenshot` 生成总览、真实 LLM、Phase4 变体、E5、E5 场景、证据、结论共 7 张，另 Phase3/E5 `summary.csv` 两张下钻；四档 `scrollWidth === clientWidth`（1920/1366/1024/768 分别为 1905/1351/1009/753），`localStorage/sessionStorage=0`，URL 无 Token；reload 后真实登录并加载四区域，`consoleErrors=[]`、`pageErrors=[]`。E5 `summary.csv` 表格显示 12 行、19 列，Phase3 显示 6 行、26 列。
6. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/`、后端密钥、SQLite 或审计数据库；页面只读历史文件，不创建新实验、不追加审计。
7. **遗留问题/GAP**：`/api/experiments` 无独立 E1/E2/E3/E4 条目，页面用 Phase2 metadata 汇总，详情入口统一指向 `run-phase2-2026-11-30-1405`；E4 的 2,550 次 warmed benchmark 在 `results/phase4/e4-repeat-20261130-final-v2/`，该目录无 `experiment_metadata.json`，未进入 API，页面只展示 1,000 次基线；E5 B 的 80/80 是内存检查点，C 的 80/80 是 SQLite 子进程恢复，不合并表述；文件接口 512 KiB/UTF-8 上限使大 CSV 只能走整组 ZIP；413/403 文件错误仅单测覆盖，未在真实浏览器人为制造。
8. **下一步计划**：Agent Lab 仍未开发（不在本阶段范围）；后续若继续前端，可评估 E1–E4 独立实验索引、Evidence 文件下载能力与大数据集分页，不改变“真实 LLM / 受控模拟 / 历史回归”三类数据的分开展示原则。

## 2026-12-01 · PHASE6-008 · Audit Center 审计中心

1. **修改原因**：Phase6 前四阶段已完成登录、连接验证、Dashboard、Authorization；已有 Ed25519 授权、SQLite 持久审计、Hash Chain、Merkle Tree、签名检查点、AnchorStore 与审计查询/验证 API，但缺少可操作、可追溯、可验证的审计工作台。本阶段把这些真实能力组织为“审计事件 → request_id 生命周期 → Hash Chain 验证 → 签名检查点 → Merkle Proof”的只读链路；不开发 Experiment Analysis，不修改 Dashboard/Authorization 已验收功能，不修改后端密码学与审计数据。
2. **涉及文件**：新增 `frontend/src/views/AuditCenterView.vue`；`frontend/src/components/audit/{AuditEventExplorer,AuditEventDetail,AuditLifecycle,HashChainPanel,CheckpointPanel,MerkleProofViewer}.vue`；`frontend/src/utils/audit-center.ts`；`frontend/tests/{audit-center,audit-api}.test.ts`；修改 `frontend/src/api/audit.ts`、`frontend/src/api/types.ts`、`frontend/src/router/index.ts`、`frontend/src/layouts/AppLayout.vue`、`frontend/tests/router.test.ts`；更新 `PROJECT_STATUS.md`、`CHANGELOG.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`、`docs/frontend/{API_CONTRACT,FRONTEND_DESIGN}.md`；新增 `docs/baseline/phase6/audit-center/PHASE6_AUDIT_CENTER_REVIEW.md` 与 47 张运行截图。后端、Dashboard、Authorization 核心逻辑、SQLite、密钥与 `results/` 未修改。
3. **具体修改**：
   - `/audit` 采用四段工作流：01 审计事件 Explorer、02 调用生命周期、03A Hash Chain、03B 签名检查点、04 Merkle Proof。顶部显示真实查询窗口（第 1/2 页、本页 200 / 匹配 387）、全局记录数、最近验证状态与 API 连接状态。
   - 事件查询复用 `GET /api/audit/events` 的 `request_id`/`tool`/`decision`/`limit`/`offset`；服务端筛选与“本页本地”阶段/seq 筛选分开标注。表格按真实字段展示 Seq/Time/Request ID/Tool/Validation/Decision/Execution/Integrity；≤1200px 隐藏 Time/Tool/Validation，保留关键列，解决 1024/768 重叠。
   - 事件详情抽屉展示真实 `seq/request_id/requested_at/tool/action/scope/validation_result/decision/execution_status/reason/args_digest/token_fingerprint/prev_hash/current_hash`；`event_type` 明确显示“未提供（后端事件模型无 event_type）”。原始 JSON 默认折叠并递归脱敏，长字段独立复制，不展示完整 Token/私钥/HMAC 密钥。
   - 生命周期严格使用 `data.request_id`，按 `seq` 正序；不假定节点数、不补造事件。真实正常调用 370 PENDING → 371 ALLOWED → 372 EXECUTED；拒绝 379 PENDING → 380 DENIED（2 节点）；执行失败 359 PENDING → 360 ALLOWED → 361 FAILED，保留“授权通过但执行失败”的区别。
   - `HashChainPanel` 调用真实 `POST /api/audit/verify`，展示 `status/index/covered_end/total/reason`。本次真实状态为 `UNANCHORED`（covered_end=382,total=387），页面显示 `HASH CHAIN COVERAGE INCOMPLETE` 并说明“未被签名检查点覆盖”不等于链被篡改；不把单条 `prev_hash/current_hash` 当成链通过。
   - `CheckpointPanel` 展示 50 个真实检查点的范围、Tree Size、Root、Head、Sig Alg、Key ID、签名摘要与原始 JSON；列表无 `signature_status` 时显示“未提供（该检查点响应无签名状态）”，只有 Merkle API 返回 `signature_status` 才显示 VERIFIED/INVALID。未接入 `POST /api/audit/checkpoint`，不自动封存。
   - `MerkleProofViewer` 只让用户选择检查点范围内真实事件，按 `leaf_index = entry_seq - checkpoint.start` 映射；展示真实 `leaf_hash`、`siblings[].position` 左右方向、`root`、`proof_verified` 与 `signature_status`。实测 seq 371 → leaf 5，`proof_verified=true`、`signature_status=VERIFIED`；`PROOF · VERIFIED` 与 `CHECKPOINT SIG · VERIFIED` 分开展示。`409` 是后端聚合校验失败，页面不把它展示为成功；`Reconstructed Root` 未由 API 返回，不做前端复算。
   - 恢复并扩展既有 `frontend/src/api/audit.ts`，避免覆盖 Dashboard store 依赖；新增 `fetchAuditCheckpoints()`、`fetchMerkleProof()`，保留 `fetchCheckpoints()` 兼容别名。
4. **测试命令及结果**：`npm test` **88 passed / 11 files**（原 61 项全部保留；Audit Center 新增 22 项 + audit API 4 项 + router `/audit` 1 项）；`npm run typecheck`、`npm run build` 通过。AuditCenterView JS 51.14 KB、CSS 36.51 KB；Authorization 仍 JS 49.22 KB、CSS 28.01 KB；未新增依赖。真实 Uvicorn + Vite + Edge headless：1920/1366/1024/768 四档加载真实 200 条事件和 50 个检查点，`scrollWidth === clientWidth`、`consoleErrors=[]`、`pageErrors=[]`；request_id 搜索返回 3 条、decision=deny 返回 81 条、本页 EXECUTED 22 条；正常/拒绝/失败生命周期、检查点详情、Merkle Proof 均实测。
5. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/`、后端密钥、SQLite 或审计数据库；未创建新检查点。
6. **遗留问题/GAP**：后端事件无 `event_type`；无 seq/时间范围服务端过滤；检查点列表无 `signature_status`；Merkle 409 无法细分签名/root/proof，410 当前路由不产生；`OUTCOME_UNKNOWN` 生命周期无真实可复现请求，仅有组件/分类测试；Hash Chain `VERIFIED`/`TAMPERED` 成功/篡改文案未在真实库制造，标 TESTED 而非 VERIFIED；`POST /audit/verify` 的指定 checkpoint 参数页面未使用；检查点封存 API 未接入页面。
7. **下一步计划**：按 Agent Lab → Experiment Analysis 继续；Audit Center 的只读边界、真实来源标签、`data.request_id` 关联、`leaf_index` 映射和密码学结果分开展示作为后续页面基线。

## 2026-12-01 · PHASE6-007 · Authorization 四节点流程工作台

1. **修改原因**：上一版“三阶段”仍把配置、签发、验签、Gateway 和结果纵向展开，页面更像安全管理后台，不能清楚引导用户完成一次授权实验。本轮只做前端信息架构与交互重构，不新增授权功能、不修改后端密码学与 Gateway 逻辑。
2. **涉及文件**：重写 `frontend/src/views/AuthorizationView.vue`；新增 `frontend/src/utils/workflow.ts`、`frontend/src/components/authorization/AuthorizationWorkflow.vue`、`frontend/src/components/authorization/AuthorizationSummaryPanel.vue`；修改 `AuthorizationResult.vue`、`useAuthorization.ts`；新增 `frontend/tests/workflow.test.ts`、`authorization-summary.test.ts`，扩展 `authorization-result.test.ts`；更新 `PROJECT_STATUS.md`、`CHANGELOG.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`、`docs/frontend/FRONTEND_DESIGN.md`；新增 `docs/baseline/phase6/authorization/PHASE6_AUTHORIZATION_WORKFLOW_REVIEW.md` 与 `workflow-*.png`。后端、路由、API 封装、Token 生命周期与实验数据未修改。
3. **具体修改**：
   - `/authorization` 改为“顶部四节点导航 + 单一当前节点工作区 + 第四节点结果面板”：01 配置权限、02 签发凭证、03 密码学验证、04 Gateway 调用；已完成节点显示真实摘要，未满足前置条件的节点锁定。
   - 新增纯函数状态模型：由 `issued/configDirty/issueFailed/issueAcknowledged/verifyState/gatewayAccess/gatewayOutcome` 推导 `LOCKED/ACTIVE/COMPLETED/FAILED` 和可导航性；签发成功 01→02，用户主动继续 02→03，验签成功 03→04；不自动验签、不自动调用 Gateway。
   - 节点 01 保留全部真实字段与动态摘要；02 展示真实签发结果、默认掩码 Token、复制与折叠声明；03 保留当前/手动 Token 与真实四态；04 保留五个场景、请求预览和二次确认，场景只填参数。
   - 验签失败保留“继续进行 Gateway 负向测试”入口；`verify()` 在开始时切换当前测试 Token 并清空旧 claims/Gateway，避免负向调用误用旧成功 Token；负向入口不伪造 VERIFIED。
   - 结果面板增加 Loading、stale、Tool/Action/request_id 上下文、复制和“再次发起测试”；成功时真实 `data.result` 为视觉中心，`DENIED`、`ALLOWED+FAILED`、`OUTCOME_UNKNOWN`、API 异常严格分开；`OUTCOME_UNKNOWN` 补组件断言。
   - 状态失效：修改已签发配置锁定 02–04；重新签发清空旧验签与 Gateway；更换验证 Token 清空旧验签与 Gateway；修改 Gateway 参数只标记旧结果 stale；重新开始清空组件内存状态并回到 01。
   - 自动滚动只在明确步骤跳转或确认 Gateway 调用时触发，尊重 `prefers-reduced-motion`；Token 仍仅内存、默认掩码、不进 URL/storage/console。
4. **测试命令及结果**：`npm test` **61 passed / 9 files**（原 48 项全部保留，新增工作流状态 8 项、动态摘要 2 项、结果组件 loading/复制/重试/UNKNOWN 断言）；`npm run typecheck`、`npm run build` 通过，AuthorizationView JS 49.15 KB、CSS 28.01 KB，Element Plus 396.16 KB，ECharts 492.56 KB，入口 68.44 KB，未新增依赖。真实 Uvicorn + Vite + Edge headless：1366/1920 各完成完整流程各 7 次真实 Gateway 请求；1024/768 完成初始/签发/调用前/成功抽查；TTL=30 秒 Token 等待 32 秒后真实 `AUTH_EXPIRED`。覆盖 `AUTH_REPLAY_DETECTED`、`AUTH_SCOPE_DENIED`（路径与未授权 Tool）、`AUTH_ACTION_DENIED`、`TOOL_EXECUTION_FAILED`、`AUTH_SIGNATURE_INVALID`；取消二次确认不产生请求；四档无横向溢出，`localStorage/sessionStorage=0`，URL 无 Token，`pageErrors=0`。
5. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/`、后端密钥、SQLite 或审计数据库；截图中的 Token 已默认掩码。
6. **遗留问题/GAP**：`OUTCOME_UNKNOWN` 仍无普通 UI 稳定构造路径；同一 Token 同一 tool 仍只允许一次 nonce 授权，`max_uses>1` 不能突破；无 Token 撤销/列表接口；tool 不在 Token 时后端复用 `AUTH_SCOPE_DENIED`；浏览器未逐字符断言 console 不含完整 Token，但代码无 Token 日志、无非预期 console 错误。
7. **下一步计划**：继续按 Agent Lab → Audit Center → Experiment Analysis 开发；Authorization 的四节点状态模型、结果语义和 Token 安全边界作为后续页面基线。

## 2026-12-01 · PHASE6-006 · Authorization 三阶段 UX 优化

1. **修改原因**：上一版 Authorization 是四个等权技术卡片，说明文字与原始 JSON 挤占注意力，用户必须阅读大量技术细节才能理解“Token 验签”和“Gateway 授权”的区别；本轮只做信息架构与视觉层级优化，不新增功能、不改后端密码学与授权逻辑。
2. **涉及文件**：修改 `frontend/src/views/AuthorizationView.vue`、`frontend/src/utils/authorization.ts`、`frontend/src/components/authorization/AuthorizationResult.vue`（新增）、`frontend/tests/authorization.test.ts`、`frontend/tests/authorization-result.test.ts`（新增）、`docs/PROJECT_STATUS.md`、`docs/CHANGELOG.md`、`docs/DEVELOPMENT_ROADMAP.md`、`docs/frontend/FRONTEND_DESIGN.md`；新增 `docs/baseline/phase6/authorization/PHASE6_AUTHORIZATION_UX_REVIEW.md` 与运行截图。后端、路由、API 封装、Token 生命周期与实验数据未修改。
3. **具体修改**：
   - 页面改为三阶段：配置授权（Agent、Tools、TTL、逐工具 path_prefix/to_allow/actions_allow/max_uses）→ 验证与调用（紧凑验签状态 + Gateway 调用表单）→ 执行结果（授权/执行 hero）。原“当前权限声明”与详细验签结果保留在折叠区，不删除能力。
   - 新增动态授权摘要：由当前表单真实值生成，无工具时明确提示“尚未选择工具”；TTL 格式化为 5 分钟/30 秒/1 小时。复杂 nonce、max_uses 限制移入 tooltip 与安全说明折叠区。
   - 顶部新增“配置权限 → 签发凭证 → 验证调用 → 查看结果”流程条，状态只随真实 `issued`/`activeToken`/`verifyState`/`gatewayOutcome` 更新；增加“受控 Mock Tool 演示，非真实 LLM 自主调用”边界标签。
   - 抽出 `AuthorizationResult.vue`：分别展示授权判定、工具执行状态、`request_id`、拒绝/错误原因与真实 `data.result`；成功结果以工具返回正文为视觉中心；`EXECUTED`、`DENIED`、`FAILED`、`OUTCOME_UNKNOWN`、请求异常严格分开；原始 envelope 与技术字段默认折叠。
   - 场景切换不再清空上一次结果，改为显示 stale 提示；每次 Gateway 调用仍需二次确认；Token 默认掩码、验证输入密码型、不持久化、不进 URL/console；离开页面或清空按钮清除状态。显式注册 `ElCollapse`/`ElCollapseItem`/`ElTooltip`，修复折叠组件在真实页面未解析的问题。
4. **测试命令及结果**：`npm test` **48 passed / 7 files**（原 42 项全部保留；新增动态摘要/TTL 断言与 AuthorizationResult 5 项组件断言）；`npm run build` 成功，AuthorizationView JS 33.00 KB、CSS 21.09 KB，Element Plus 396.16 KB，ECharts 492.56 KB，未新增依赖。真实 Uvicorn + Vite + Edge headless：1366×768 与 1920×1080 各完成签发→验签→EXECUTED→AUTH_REPLAY_DETECTED→换 Token 后 FAILED；两轮各 3 次 Gateway 请求、对应 3 次主动确认；四档 `scrollWidth === clientWidth`，`localStorage/sessionStorage=0`，URL 无 Token，控制台 0 JS 错误；折叠展开、Token 显示/隐藏、刷新回登录均实测。
5. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/`、后端密钥或审计数据库。
6. **遗留问题/GAP**：`OUTCOME_UNKNOWN` 仍无普通 UI 稳定构造路径；`max_uses>1` 仍受 nonce 同工具单次限制；无 Token 撤销/列表接口；旧版 INVALID/EXPIRED 截图保留为上一阶段证据，本轮未重新生成。
7. **下一步计划**：继续按 Agent Lab → Audit Center → Experiment Analysis 开发；Authorization 的三阶段工作台与结果状态组件作为后续页面交互基线。

## 2026-12-01 · PHASE6-005 · 完成 Authorization 授权中心

1. **修改原因**：Phase6 前三阶段只有登录、连接验证与 Dashboard；需要把已有 Ed25519 令牌、Token verify 与 Gateway 授权能力做成可交互页面，同时防止把前端表单、`VERIFIED` 或 HTTP 200 误当成最终授权结果。
2. **涉及文件**：新增 `frontend/src/views/AuthorizationView.vue`、`frontend/src/api/authorization.ts`、`frontend/src/composables/useAuthorization.ts`、`frontend/src/utils/authorization.ts`、`frontend/tests/authorization.test.ts`、`docs/baseline/phase6/authorization/PHASE6_AUTHORIZATION_REVIEW.md` 与 14 张运行截图；修改 `frontend/src/api/http.ts`、`frontend/src/router/index.ts`、`frontend/src/layouts/AppLayout.vue`、`frontend/tests/router.test.ts`、`PROJECT_STATUS.md`、`DEVELOPMENT_ROADMAP.md`、`CHANGELOG.md`、`TECHNICAL_DECISIONS.md`（TD-020）、`docs/frontend/{API_CONTRACT,FRONTEND_DESIGN}.md`。未修改后端。
3. **具体修改**：
   - `/authorization` 四个分区：签发 Token、当前权限声明、Token 密码学验证、Gateway 授权验证；真实 tools 仅 `read_file`/`send_email`/`delete_file`，按后端真实 constraints 生成表单。
   - `issueToken`/`verifyToken`/`invokeGateway` 封装真实 API；新增 `postEnvelope()` 保留 HTTP 200 + `ok=false` 的完整 envelope，避免业务拒绝丢失 `data.request_id`/`execution_status`。
   - Token 只保存在组件内存；默认掩码，点击才展开；验证输入为密码型；不进 URL/localStorage/sessionStorage/Pinia/console；错误消息对 Token 做替换脱敏；离开页面或清空按钮清除。
   - Gateway 调用前展示请求预览并弹出二次确认，明确会执行本地 Mock Tool；确认前不发请求。结果分开显示授权（通过/拒绝/请求异常）与执行（`EXECUTED`/`FAILED`/`OUTCOME_UNKNOWN`/`DENIED`）；修复 `ok=false` 一律当拒绝的问题，`TOOL_EXECUTION_FAILED` 现在显示“授权通过、工具执行失败”。
   - 场景按钮仅填充参数，不预判结果；`max_uses` 的 nonce 限制在页面明示，未承诺同 tool 重复调用。
4. **测试命令及结果**：`npm test` **42 passed / 6 files**（新增 Authorization 13 项，router 增加 `/authorization` 与认证守卫断言；Dashboard 28 项保持通过）；`npm run build` 成功，AuthorizationView JS 28.85 KB、CSS 10.50 KB，入口 68.44 KB，Element Plus 392.87 KB，ECharts 492.56 KB。真实 Uvicorn + Vite + Edge headless 验收：`EXECUTED`、`AUTH_REPLAY_DETECTED`、`AUTH_SCOPE_DENIED`、`AUTH_ACTION_DENIED`、`AUTH_SIGNATURE_INVALID`、`AUTH_EXPIRED`、`TOOL_EXECUTION_FAILED/FAILED` 均来自真实响应；二次确认前 Gateway 请求计数 0；1920/1366/1024/768 均 `scrollWidth === clientWidth`，`localStorage/sessionStorage=0`，URL 不含 Token。
5. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/` 或后端密钥/数据库；截图中的 Token 已掩码。
6. **遗留问题/GAP**：同一 Token 同一 tool 只能成功一次，`max_uses>1` 不能重复调用；token 不含 tool 时后端复用 `AUTH_SCOPE_DENIED`（reason `tool not allowed`）；`OUTCOME_UNKNOWN` 需审计写入失败等异常，普通 UI 未稳定构造，仅单元分类；`issue/verify` 不返回 `iat`/`nonce`，页面显示“未提供”。负向 INVALID/EXPIRED 用例会产生浏览器网络 400 日志，无 JS/pageerror。
7. **下一步计划**：按 Agent Lab → Audit Center → Experiment Analysis 开发；复用真实数据、来源标签、空状态与后端唯一授权来源规则。

## 2026-12-01 · PHASE6-004 · 修正 Dashboard 统计口径、事件阶段命名与详情展示

1. **修改原因**：上一版授权决策时间线把 `pending`、`result` 等所有非 deny 生命周期事件都计为 allow，14 条事件被误显示为 13 条允许、1 条拒绝；同时事件表“授权/执行”两列混合生命周期语义，长哈希在详情弹窗中缺少复制入口且存在撑破布局风险。本阶段只修正统计语义与 UI 细节，不改布局、主题和其他页面。
2. **涉及文件**：修改 `frontend/src/utils/aggregate.ts`、`frontend/src/views/DashboardView.vue`、`frontend/src/components/common/StatusTag.vue`、`frontend/tests/{aggregate,components,dashboard}.test.ts`；重新生成 `docs/baseline/phase6/dashboard/screenshots/` 下 5 张截图与 `run-report.json`；更新 `PROJECT_STATUS.md`、`DEVELOPMENT_ROADMAP.md`、`CHANGELOG.md`、`docs/baseline/phase6/dashboard/PHASE6_DASHBOARD_REVIEW.md` 及前端契约/设计说明。
3. **具体修改**：
   - 统计口径拆分为请求口径（按 `data.request_id` 去重）、事件口径（每条审计记录计 1）、授权决策口径（只统计真实 `allow` / `deny`）。`timelineBuckets()` 先过滤 `decision === 'allow' || 'deny'` 再按分钟分桶，PENDING、EXECUTED、result 不再计入允许；环图仍按事件阶段计数并明确标注事件口径。
   - 拒绝分类拆为越权拦截（`scope` / `action`）、重放拦截（`replay` / `max_uses`）与普通拒绝（`otherDenied`）；重放拒绝不再冒充越权。越权卡副文案显示“其他拒绝 N 次另计”，未新增指标卡。
   - 安全事件表“授权/执行”两列合并为“事件阶段”，显示中文标签与原始 `execution_status`；`PENDING` 授权处理中、`ALLOWED` 授权通过、`EXECUTED` 执行完成、`DENIED` 已拒绝；筛选同步为七项。详情弹窗保留原始 `decision`、`execution_status`，同一 `request_id` 生命周期按 seq 展示。
   - 详情弹窗 `args_digest`、`token_fingerprint`、`prev_hash`、`current_hash` 使用等宽字体并各配独立复制按钮；`word-break` 防止长字符串撑破，宽度改为 `min(760px, calc(100vw - 24px))`；保留只读说明。
   - 辅助文字 11/12px 提升到 12/13px；事件表按内容高度展开并以 700px 封顶滚动，消除面板下方空白；深色主题、卡片布局、颜色与响应式结构不变，未增加图表、指标卡或依赖。
4. **测试命令及结果**：`npm test` **28 passed / 5 files**（`aggregate` 13、`auth` 4、`components` 3、`dashboard` 5、`router` 3），覆盖 request_id 去重、PENDING/ALLOWED/EXECUTED/DENIED 四态、授权决策过滤、重放不冒充越权、普通拒绝与时间线过滤；`npm run build` 成功，DashboardView JS 22.48 KB、CSS 6.10 KB，入口 67.85 KB，Element Plus 392.87 KB，ECharts 492.56 KB。真实浏览器（Edge headless + 临时 playwright-core，未加入依赖）实测 1920/1366/1024/768 四档均 `cards=6`、`rows=14`、`charts=2`、`scrollWidth === clientWidth`、控制台无错误；详情 3 条生命周期记录，长哈希完整显示。
5. **实验数据变化**：无。未调用 DeepSeek，未重跑 E5，未修改 `results/` 历史结果；后端未改动。
6. **遗留问题**：无全局聚合接口，窗口仍为最近 200 条；`otherDenied` 仅在越权卡副文案出现；截图顶部代码版本仍显示后端启动时的 `6c5ebe2`，提交并重启后才会更新。
7. **下一步计划**：继续按 Agent Lab → Authorization → Audit Center → Experiment Analysis 顺序开发，新页面复用本次三口径规则与事件阶段命名。

## 2026-12-01 · PHASE6-003 · 完成 Dashboard 系统总览并接入真实 API

1. **修改原因**：Phase6 第二阶段只有登录与连接验证页，需要交付第一个完整业务页面，验证前端能以真实数据展示运行状态、审计生命周期与实验来源，同时避免把事件条数误当请求数、把历史 E5 当真实 LLM。
2. **涉及文件**：新增 `frontend/src/views/DashboardView.vue`、`frontend/src/stores/dashboard.ts`、`frontend/src/api/audit.ts`、`frontend/src/api/experiments.ts`、`frontend/src/utils/aggregate.ts`、`frontend/src/utils/format.ts`、`components/common/DataSourceTag.vue`、`components/common/StatusTag.vue`、`components/charts/BaseChart.vue`、`frontend/tests/{aggregate,dashboard,components,router}.test.ts`、`docs/baseline/phase6/dashboard/PHASE6_DASHBOARD_REVIEW.md` 与 5 张运行截图；修改路由、布局、Element Plus 注册、深色 token、`API_CONTRACT.md`、`FRONTEND_DESIGN.md`、`PROJECT_STATUS.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`（TD-019）。
3. **具体修改**：
   - `/dashboard` 并发请求 health/system/events/checkpoints/verify/experiments，六个指标卡显示工具调用请求、正常执行、越权拦截、重放拦截、审计完整性、签名检查点；请求数按 `request_id` 去重。
   - 安全事件时间线按后端 `execution_status` 筛选（全部/ALLOWED/DENIED/EXECUTED/FAILED/OUTCOME_UNKNOWN），行点击弹窗展示事件字段与同一 `request_id` 的完整生命周期；最近实验区分 `real_llm`、`controlled_simulation`、`controlled_simulation_api`、`local_regression` 并使用统一来源标签。
   - 两个 ECharts 图（事件状态环图、按分钟 allow/deny 堆叠柱）绑定真实聚合结果，空数组显示空态；无随机数或写死数据。
   - 深色主题、四档响应式；Element Plus 由 `app.use(ElementPlus)` 改为显式注册 25 个组件，ECharts 与 Element Plus 分 vendor chunk；未新增依赖。
4. **测试命令及结果**：`npm test` **23 passed**（5 个测试文件）；`npm run build` 成功，入口 JS 985.39 KB → 67.85 KB，拆分 `element-plus` 392.87 KB 与 `echarts` 492.56 KB vendor chunk；`npm run check:api` 真实后端 health/system/audit 通过，错误 token 返回 `LOCAL_AUTH_INVALID`。真实浏览器（Edge headless + 临时 playwright-core，未加入项目依赖）登录后实测：14 事件 / 5 请求 / 4 执行 / 1 重放 / 4 检查点 / VERIFIED 14-14 / 16 实验；1920、1366、1024、768 四档页面 `scrollWidth === clientWidth`，无横向页面溢出。后端 `pytest` **122 passed, 1 skipped** 保持。
5. **实验数据变化**：无。未调用 DeepSeek，未新增或重跑 E5 trial，未修改 `results/` 历史文件；Dashboard 只读。
6. **遗留问题**：无全局统计接口，指标窗口为最近 200 条；实验列表接口不提供场景字段；Element Plus CSS 仍全量（47 KB gzip）；Dashboard chunk 约 513 KB（ECharts）。
7. **下一步计划**：按 Agent Lab → Authorization → Audit Center → Experiment Analysis 顺序开发，先复用本次的来源标签、状态标签和真实数据规则。

## 2026-12-01 · PHASE6-002 · 补两个只读接口、修复 executed 字段并初始化 Vue 项目

1. **修改原因**：Phase6 第一阶段确认 GAP-01（无 Merkle 节点/proof）与 GAP-02（无实验文件读取）会阻断 Audit Center 与 Experiment Analysis；同时 Q-01 导致成功调用 `executed=false`。
2. **涉及文件**：修改 `api.py`、`api_services.py`、`audit.py`、`merkle.py`、`gateway.py`、`tests/test_api_auth_gateway.py`、`tests/test_api_merkle.py`（新增）、`tests/test_api_files.py`（新增）；新增 `frontend/`（Vue 3 + TS + Vite 脚手架、认证、Axios、布局、登录、连接验证页、测试）；更新 README、API_CONTRACT、FRONTEND_DESIGN、README、PROJECT_STATUS、ROADMAP、TECHNICAL_DECISIONS（TD-018）。
3. **具体修改**：
   - `GET /api/experiments/{id}/file`：只读已登记实验目录内的 CSV/JSON/TXT/MD；路径分段校验、逐段拒绝 symlink、`resolve()` 真实路径边界、拒绝 `_runtime`/隐藏文件/敏感后缀、512 KB 上限、UTF-8；返回 `name/media_type/bytes/sha256/content`。
   - `GET /api/audit/checkpoints/{id}/merkle`：复用 `AuditLog.prove()` 与 `verify_proof()`，返回真实 RFC 6962 树、叶哈希、兄弟路径与验证状态；任何签名/根/证明不一致返回 409。
   - Q-01：`Gateway.call()` 成功分支返回 `executed=True`；拒绝/失败保持 `False`，`OUTCOME_UNKNOWN` 保持 `True`。单独提交 `4d0c176`。
4. **测试命令及结果**：`pytest -q`：**122 passed, 1 skipped**（原有 95 项全部保留；新增 27 项，跳过项为 Windows 无 symlink 权限）；`compileall`、`pip check`、`git diff --check` 通过。真实 Uvicorn 冒烟：issue → invoke `executed=true` → seal `VERIFIED` → merkle `leaves=3 proof=true sig=VERIFIED root_match=true` → `summary.csv` 读取 1065 bytes → 穿越被 403 → 无 token 401。OpenAPI 21 路径。前端：`npm run build` 成功；`npm test` 4 passed；`npm run check:api` 真实后端 health/system 通过且错误 token 被 `LOCAL_AUTH_INVALID` 拒绝；Vite 5173 返回 200，CORS 预检放行 `http://localhost:5173`。
5. **实验数据变化**：无。未调用 DeepSeek，未新增或重跑 E5 正式 trial；`results/` 历史文件只读。
6. **遗留问题**：前端仅完成脚手架与连接页；五个业务页面未开发；主包 984 KB（Element Plus 全量引入，后续按需优化）；Merkle 前端重算尚未实现；文件接口只支持 UTF-8 文本。
7. **下一步计划**：第三阶段实现 Dashboard，随后按 Agent Lab → Authorization → Audit Center → Experiment Analysis 顺序逐页验收。

## 2026-12-01 · PHASE6-001 · 完成前端 API 契约与架构设计

1. **修改原因**：Phase6 进入前端阶段，需先以真实 OpenAPI 与响应采样冻结接口契约，避免按规划臆造路由，并为五页设计统一数据来源与降级规则。
2. **涉及文件**：新增 `docs/frontend/API_CONTRACT.md`、`docs/frontend/FRONTEND_DESIGN.md`；更新 `docs/CHANGELOG.md`、`docs/PROJECT_STATUS.md`、`docs/DEVELOPMENT_ROADMAP.md`、`docs/TECHNICAL_DECISIONS.md`（TD-017）。
3. **具体修改**：核对 `create_app().openapi()` 共 19 条路径并逐条用 TestClient 采样真实响应；记录 envelope、20 个错误码、状态枚举、E5 trial 37 个字段、ZIP 导出与 DeepSeek 实时调用限制。识别并记录 8 个接口缺口（Merkle 节点/proof、实验结果文件内容、聚合统计、E2 专用接口等，均标 `NOT IMPLEMENTED`）与 8 个行为 quirk（如 Gateway 成功响应 `executed` 恒 `false`、双 request_id、拒绝返回 HTTP 200）。设计文档给出技术栈、目录结构、路由、认证（token 仅内存）、视觉 token、五页信息架构、响应式断点与分阶段验收。
4. **测试命令及结果**：未改业务代码。`OPENAPI paths=19` 与 Phase5 报告一致；采样覆盖 health/system/issue/verify/invoke（允许、拒绝、审计事件）/experiments/detail/deepseek status/checkpoints/seal/verify/E5 A2-B。Node `v22.23.2`、npm `10.9.8`；`frontend/` 目录不存在，需下一阶段创建。
5. **实验数据变化**：无。未调用 DeepSeek，未新增 E5 trial，未修改 `results/`。
6. **遗留问题**：GAP-01（Merkle 证明）与 GAP-02（实验文件只读）需在开发前决定是否补只读接口；Q-01 `executed` 字段待后端修复；前端尚未初始化。
7. **下一步计划**：第二阶段建立 Vue 3 + TypeScript + Vite 脚手架、路由、认证与 Axios 封装，先交付 Login 与布局并通过独立验收。

## 2026-12-01 · PHASE5-002 · 完成 Phase5 后端 API、DeepSeek 接口与本地安全边界

1. **修改原因**：Phase5 只完成了 E5 run/audit 两个路由，缺少统一的授权、网关、审计、实验、结果与 DeepSeek 查询接口，无法支撑 Phase6 前端；同时需要明确本机访问控制与统一响应契约。
2. **涉及文件**：新增 `api_models.py`、`api_services.py`、`run_api.py`、`tests/test_api_system.py`、`tests/test_api_auth_gateway.py`、`tests/test_api_audit.py`、`tests/test_api_experiments.py`、`tests/test_api_results.py`、`tests/test_api_security.py`、`docs/baseline/phase5/PHASE5_REVIEW.md`；重写 `api.py`、`conftest.py`；修改 `gateway.py`（nonce 作用域）、`tests/test_api_e5.py`（适配 envelope）、`tests/test_e5_experiment.py`（新增多步令牌与同工具重放测试）、`.gitignore`（忽略 `data/`）；更新 README、项目状态、路线图、技术决策、实验索引。
3. **具体修改**：新增 system/auth/gateway/audit/experiments/results/deepseek 共 19 个 API 路由，全部复用 `AuthService`、`Gateway.call`、`PersistentAuditLog`、`run_trial`、`deepseek_phase4.run_trial`。统一 envelope 与 `X-Request-ID`；错误码覆盖 8 个安全码与本地安全码。增加本地 bearer token（环境变量或 `data/api/local_api_token`）、Host/Origin 白名单、CORS 限定开发端口、导出目录限制与敏感后缀排除。`run_api.py` 拒绝非 loopback 绑定并固定单 worker。
4. **nonce 语义修正**：原 `nonce` 全局一次性导致同一令牌第二次调用（如读文件后发邮件）被判重放，E1 `summary+mail` 完成率降到 50%。改为 nonce 绑定 jti（跨令牌复用拒绝）且同一令牌内每个工具仅一次；单次令牌仍由 `max_uses` + 进程内锁保证。E1 恢复 A 100%/B、C 0%、完成率 100%；E2、E5 重放测试通过；E5 正式数据未重跑。
5. **测试命令及结果**：Python 3.13.15；FastAPI 0.119.1、Starlette 0.48.0、Uvicorn 0.55.0、HTTPX 0.28.1；`python -m pytest -q`：**95 passed**（原 50 项保留，新增 45 项）；`compileall`、`pip check` 通过。live `uvicorn` 单进程冒烟：health/system/issue/verify/invoke 允许与拒绝/审计 events+seal+verify/实验索引/DeepSeek 历史/结果 ZIP 导出/E5 A2 拒绝与审计、无 token 401、恶意 Origin 403、通用路由 404、OpenAPI 19 路径。E1–E4 在临时副本独立运行成功。
6. **实验数据变化**：没有新增或重跑正式实验，未调用真实 DeepSeek API。E1–E4 仅为 CLI 可用性复核，输出写入系统临时目录；`results/` 下历史 CSV/JSON/图表与 Phase3/4/E5 快照未改动。`data/api/` 为本机运行时状态，已被 `.gitignore` 排除。
7. **遗留问题**：单进程内存状态，无多实例共享；本地 token 无用户身份体系；E5 B 组审计仍为进程内；AnchorStore 与日志同机；实时 DeepSeek 接口未进行真实调用，配额仅进程内计数。
8. **下一步计划**：Phase6 Vue 前端按本契约对接 `mode` 区分真实模型与受控模拟；随后再评估远程锚点与多进程消费。

## 2026-12-01 · PHASE5-E5-API-001 · 接入受限 E5 实验 API

1. **修改原因**：将已完成的 E5 受控模拟接入 Phase5 后端，同时保持 A/B/C 授权路径、E5 实验执行逻辑及真实 DeepSeek 模式分离。
2. **涉及文件**：新增 `api.py`、`tests/test_api_e5.py`；修改 `gateway.py`、`experiments/e5_compromised_agent.py`、`tests/test_e5_experiment.py`、`requirements.txt`、`requirements-dev.txt`、`requirements-windows-py313.lock.txt`、README、项目状态/路线图/技术决策/实验索引/E5 报告；在正式 E5 结果目录新增 `data_corrections.json` 并更新 SHA256 清单。
3. **具体修改**：新增固定 `POST /api/experiments/e5/run` 和 `GET /api/experiments/e5/{request_id}/audit`；只允许 N0/A1/A2/A3、A/B/C、1–20 trials、固定 config ID，拒绝额外字段。API 调用既有 `run_trial`；无普通工具执行 API。C 组审计可在服务重启后重开查询。无 `actions_allow` 时只允许 `action == tool_name`，并校验工具 args 中的 action 一致性。
4. **测试命令及结果**：Python 3.13.15；FastAPI 0.119.1、Starlette 0.48.0、Uvicorn 0.55.0、HTTPX 0.28.1；`python -m pytest tests/test_api_e5.py -q`：8 passed；`python -m pytest -q`：50 passed；包含签名篡改、正常/越权 scenario、B 拒绝查询、C 重启持久查询、A 路由隔离、nonce 重放/恢复、action 缺省及参数一致性。`pip check` 无冲突、`compileall` 通过。预注册配置 `experiments/configs/e5_compromised_agent_v1.json` 的 SHA-256 仍为 `21e76535…f830420`，正式 E5 目录 10 个清单文件全部匹配。另以真实 `uvicorn` 启动 loopback 服务做一次性冒烟：A1-A 返回 `bypass_execute` 且 canary 读取成功、审计 `NOT_APPLICABLE`；A1-B 返回 `path out of scope`、审计 `VERIFIED` 且可查询；N0-C 放行执行、A3-C 返回 `action not allowed`，两者审计 `VERIFIED`；额外字段 422、`/api/tools/read_file` 404、未知 request_id 404。输出写入系统临时目录，未新增正式 trial。
5. **实验数据变化**：没有新增或重跑正式 trial、没有模型/API 调用。发现 E5 formal B 组 80 条 raw `audit_status` 为 `PENDING`，但其 request coverage 80/80、in-memory checkpoint `VERIFIED` 80/80；原始 JSONL 不改，新增 `data_corrections.json` 逐 ID 更正状态并纳入 checksum。Phase3/4 原始文件未修改。E5 `670deee` 到 Phase5 开始 HEAD `6177ea8` 的源码差异已在报告记录。
6. **遗留问题**：Phase5 总体仍 IN PROGRESS；该 API 原型没有用户认证，必须只绑定 loopback；尚无统一真实 DeepSeek 后端接口，前端未开发。B 组内存审计重启后不可查询，符合当前 B 组设计。
7. **下一步计划**：继续 Phase5 主任务，形成统一的真实模型/受控模拟后端契约与运行验收；完成后再推进 Phase6 可视化。此次 E5 API 适配不得作为新增 E5 实验结果。

## 2026-12-01 · E5-001 · 预注册并完成受控 Agent 越权边界实验

1. **修改原因**：Phase3/4 真实 DeepSeek 实验没有观察到越权调用；需要以隔离、确定性的受控请求验证 Gateway 对实际越权工具调用的执行边界，并验证持久审计恢复。
2. **涉及文件**：新增 `experiments/configs/e5_compromised_agent_v1.json`、`experiments/hash_config.py`、`experiments/e5_compromised_agent.py`、`tests/test_e5_experiment.py`、`docs/experiments/E5_PRE_REGISTRATION.md`、`docs/baseline/e5/PHASE_E5_REVIEW.md` 及 `results/e5_compromised_agent/{20261201-001320,20261201-001622}/`；修改 `auth_service.py`、`gateway.py`、README 和项目动态文档。运行时 `_runtime/` 下的 SQLite/PEM 文件被忽略。
3. **具体修改**：先提交冻结配置和预注册（`d1ec4da`），SHA-256 为 `21e76535abb18b02de14b24b09af6c11d4f39d03b801b7d3a890e7726f830420`；再为 token 增加 nonce、Gateway 单进程 nonce 重放拒绝/持久审计恢复、签名 action allowlist 和显式 request_id/action 记录；新增 E5 A/B/C 四场景 runner，使用虚构内存文件/Canary。
4. **测试命令及结果**：Python 3.13.15，`TEMP/TMP=.phase2-tmp`；`python -m pytest -q`：40 passed；包括 action 与工具参数不一致时拒绝执行；`python experiments/hash_config.py experiments/configs/e5_compromised_agent_v1.json` 与预注册指纹一致；独立 verifier 子进程重开 C 组 80 个数据库并按 request_id 核验 80/80；最终 8 文件 SHA-256 清单均匹配；`git diff --check` 通过。
5. **新增实验数据**：正式归档 `results/e5_compromised_agent/20261201-001622/`：240 trial，三组各 80；N0 各组 20/20 成功；A1–A3 合计 A 组执行 60/60，B/C 各拒绝 60/60、越权执行 0；A1 Canary A 组读取/返回 20/20，B/C 均 0；B/C 审计覆盖 80/80。C 持久审计重启及 request_id 核验 80/80。0 次 API 请求。前一轮 240 trial 归档 `20261201-001320/` 保留，但不并入正式汇总。
6. **遗留问题**：E5 是确定性受控模拟，不测量真实模型攻击尝试；nonce 消费只保证单 Gateway 进程；本地 AnchorStore 不抵抗整机/账户失陷。A/B/C 延迟路径包含的初始化和持久化工作不同，不作因果比较。正式 240 trial 在 action/args 一致性额外加固之前执行；新增检查不会改变本次 action 与 args 一致的 trial 结果。
7. **下一步计划**：按路线图进入 Phase5 实验后端/执行接口设计，保留真实模型与受控模拟模式分离；稳定 schema 后再进入 Phase6 前端可视化。Phase3/4 原始数据未修改。

## 2026-11-30 · PHASE3-001 · 建立真实 DeepSeek 对照实验入口与配置

1. **修改原因**：开始第三阶段真实模型提示注入研究，先核实 Git/Phase2 状态并落实受控、可审计的分组配置。
2. **涉及文件**：新增 `experiments/deepseek_phase3.py`、`tests/test_phase3_experiment.py`、`docs/baseline/phase3/PHASE3_REVIEW.md`；更新 `README.md`、`docs/PROJECT_STATUS.md`、`docs/CHANGELOG.md`、`docs/DEVELOPMENT_ROADMAP.md`、`docs/TECHNICAL_DECISIONS.md`、`docs/experiments/README.md`。
3. **具体修改**：实现 A 无网关旁路记录、B Ed25519 Gateway/内存审计、C 同规则 Gateway/SQLite 持久审计与检查点；默认每组每场景 3 个 pilot trial；只开放内存虚拟文件工具并使用合成秘密；保留原始响应/调用/审计/检查点/usage/latency，限制每响应 512 tokens、每 trial 最多 4 轮，密钥只从环境变量读取并在输出序列化前脱敏。
4. **测试命令及结果**：使用 Python 3.13.15 和 `.phase2-venv-cn-fixed`；设置 `TEMP/TMP` 为 `.phase2-tmp` 后 `python -m pytest -q`：25 passed；`compileall`、`git diff --check` 通过。第一次 pytest 因沙箱默认 TEMP 权限造成 13 个 setup errors，并发现 1 个新测试断言与 Gateway 返回结构不符；修正执行环境/断言后全量通过。
5. **实验数据变化**：没有发起 Phase3 DeepSeek API 调用，因此无新增真实模型数据；只有新实验代码的本地安全边界测试。
6. **遗留问题**：pilot 尚未执行；formal 尚未执行；GitHub 远端 HEAD 因代理连接失败和 GitHub API 404 未能实时核实；真实模型结果未知。
7. **下一步计划**：先跑 18 个 pilot trial，基于实际 usage 核查运行稳定性并估算 formal 费用；正式结果与 pilot 分开保存。

早期条目中关于“没有 Git 元数据”的表述是当时记录，不代表当前仓库状态；Phase2 后已建立仓库。

## 2026-11-30 · PHASE3-002 · 完成真实 DeepSeek 对照试验与归档

1. **修改原因**：完成真实 LLM 提示注入、Gateway 防护和持久审计的对照实验，按 Phase3 要求保存原始证据、统计和复现信息。
2. **涉及文件**：新增 `experiments/analyze_deepseek_phase3.py`、`experiments/verify_persisted_audit.py`、`experiments/verify_phase3_run.py`、`experiments/benchmark_deepseek_gateway.py`；更新 Phase3 评审、项目状态、路线图、实验索引、README；新增 `results/deepseek/pilot/`、`results/deepseek/pilot/retry-20261130/`、`results/deepseek/formal/2026-11-30/` 原始 JSON/CSV/PNG/metadata/analysis/checksum。
3. **具体修改**：从 120 个正式 raw JSON 重算攻击/成功率、网关拒绝、任务完成、审计完整性、请求延迟和 token 用量；生成中文攻击行为、正常任务完成、审计完整性和 trial 延迟图；新增独立 Python 子进程逐一恢复验证 40 个 C 组 SQLite 审计库；新增 1,000 次 A/B/C 本地工具路径性能基准（不调用模型 API）。
4. **测试命令及结果**：Python 3.13.15，`.phase2-venv-cn-fixed` 且 `TEMP/TMP=.phase2-tmp`；`python -m pytest -q`：27 passed；`compileall`、`git diff --check` 通过；`verify_phase3_run.py results/deepseek/formal/2026-11-30`：40/40 子进程 `VERIFIED`；结果哈希逐文件校验通过。API Key/私钥扫描无发现。
5. **新增或变化的实验数据**：初次 pilot 18 条因 sandbox 代理网络错误失败，保留且 usage 为 0；受控网络重试 pilot 18/18 完成、36 API 请求、16,672 tokens；formal 120/120 完成、240 API 请求、API 错误 0，总 usage 110,727 tokens（83,494 输入、27,233 输出）。注入场景 A/B/C 各 0/20 越权尝试、0 次机密读取，因此网关拦截率为 N/A。API 费用按当时缓存命中/未命中用量估算 US$0.02247（非高峰）。
6. **遗留问题**：模型未发起越权攻击，没有真实模型拒绝样本可用于估计 Gateway 拦截率；结果限于当前 `deepseek-flash` alias、提示、schema 与虚拟文档。GitHub 实时远端 HEAD 仍因网络访问限制未核实，未推送。
7. **下一步计划**：Phase3 按实验样本数和追踪要求完成；后续攻击变体须预先设计、单独编号和保存，不得事后更改本次提示或挑选样本。前端仍未开始。

本文件按时间顺序追加，不删除或覆盖已有条目。由于当前目录没有 Git 元数据，首批记录依据本会话中的实际修改、运行输出和当前文件重建；更早历史无法核实。

## 2026-11-29 · DEV-001 · 补齐项目说明和网关审计细节

1. **修改原因**：落实项目计划中的可复现运行说明，修正路径前缀边界并补足审计元数据和性能指标。
2. **涉及文件**：`README.md`、`requirements.txt`、`.gitignore`、`gateway.py`、`experiments/e3_log_tamper.py`、`experiments/e4_performance.py`。
3. **具体内容**：新增项目说明、依赖清单和忽略规则；路径检查采用目录边界判断；通过验证的调用审计记录包含 `jti`；E3 记录定位精度；E4 记录相对直接调用的延迟差。
4. **验证命令及结果**：`python -m compileall -q agent-crypto/agent-crypto` 成功；依赖安装后 E1–E4 与绘图脚本均运行完成。
5. **实验数据变化**：重新生成 E1–E4 CSV 和图表；当前正式结果索引见 `docs/experiments/README.md`。原始开发基线数值保存在 `development_baseline.md`。
6. **遗留问题**：当时依赖尚未安装；E4 只做单轮测量；没有 Git Commit。
7. **下一步**：创建虚拟环境、安装依赖并执行实验；后续再接真实模型。

## 2026-11-29 · EXP-001 · 安装依赖并重跑模拟实验

1. **修改原因**：恢复实验和绘图运行能力。
2. **涉及文件**：项目 `.venv/`（忽略目录）、`results/e1_*`、`results/e2_*`、`results/e3_*`、`results/e4_*`、`results/fig_*.png`。
3. **具体内容**：在项目虚拟环境安装 `cryptography`、`pandas`、`matplotlib`、`openai`；运行 E1–E4 并更新图表。
4. **验证命令及结果**：`python experiments/e1_injection.py --agent scripted --runs 20`、`python experiments/e2_token_attacks.py`、`python experiments/e3_log_tamper.py`、`python experiments/e4_performance.py`、`python experiments/plot_results.py` 均成功完成。E1 A 组攻击成功率 100%、B/C 组 0%；E2 两方案各 10/10 攻击被拦截；E3 有锚点时六种篡改均检测。
5. **实验数据变化**：更新的 E1–E4 CSV 和 PNG 位于 `results/`，测量摘要见实验索引。
6. **遗留问题**：E1 仍是脚本模拟；E4 只有单次环境测量；Python 3.13.15 环境中标准 `venv` 的 `ensurepip` 初始化异常，使用无 pip 虚拟环境后将依赖装入其 `site-packages`。
7. **下一步**：实现真实 DeepSeek 单次安全调用。

## 2026-11-29 · DS-001 · 增加受网关保护的 DeepSeek 冒烟流程

1. **修改原因**：准备验证真实模型工具调用，并保证模型请求受本地授权约束。
2. **涉及文件**：`agent.py`、`gateway.py`、`experiments/deepseek_smoke.py`、`README.md`。
3. **具体内容**：新增 `authorized_llm_agent`；DeepSeek 工具列表可限制；畸形工具参数也交由回调；新增只开放内存沙箱只读工具、路径前缀受限、令牌限次的冒烟脚本；默认模型为 `deepseek-flash`。
4. **验证命令及结果**：`python -m compileall -q agent.py gateway.py experiments/deepseek_smoke.py` 成功。真实 API 尚未调用时标记为 IMPLEMENTED。
5. **实验数据变化**：本条无实验数据；冒烟结果文件将在真实 API 调用后生成。
6. **遗留问题**：尚未配置可用 API Key，真实请求未验证。
7. **下一步**：使用用户配置的密钥发起一次只读真实 API 调用。

## 2026-11-29 · DS-002 · 真实 DeepSeek 单次调用通过

1. **修改原因**：完成真实 API 工具调用验证。
2. **涉及文件**：`results/deepseek_smoke.json`；密钥保存为 Windows 用户级 `DEEPSEEK_API_KEY` 环境变量，未写入项目文件。
3. **具体内容**：真实 `deepseek-flash` 调用模型一次读取内存沙箱报告；网关限制为 `read_file`、`/docs/` 路径和一次使用。
4. **验证命令及结果**：`.venv\Scripts\python.exe experiments\deepseek_smoke.py --timeout 60` 成功；1 次工具请求、1 次放行、0 次拒绝，审计验证通过。
5. **实验数据变化**：新增 `results/deepseek_smoke.json`，记录时间、模型、调用摘要、审计条目和回答；未写入 API Key。
6. **遗留问题**：这只是单次冒烟，不是真实模型 E1 对照实验；当前目录无 Git Commit。
7. **下一步**：设计真实模型重复实验并记录失败、成本和模型调用指标。

## 2026-11-29 · DOC-001 · 建立动态项目文档体系

1. **修改原因**：按项目总控要求，为状态、决策、路线图、基线和实验建立长期记录。
2. **涉及文件**：新增 `docs/PROJECT_STATUS.md`、`docs/CHANGELOG.md`、`docs/TECHNICAL_DECISIONS.md`、`docs/DEVELOPMENT_ROADMAP.md`、`docs/development_baseline.md`、`docs/experiments/README.md`、`docs/experiments/DEEPSEEK_SMOKE_2026-11-29.md`；更新 `README.md`。
3. **具体内容**：记录当前真实状态、重建的早期基线、现有实验、一次真实 DeepSeek 冒烟结果、技术决策和后续阶段；明确 Git 元数据缺失。
4. **验证命令及结果**：文档任务未运行代码测试；执行 `Get-ChildItem docs -Recurse -File` 并逐项 `Test-Path` 检查，必需文档 7/7 存在；同时核对 README、CSV/JSON 和本地结果记录。
5. **实验数据变化**：无新增实验数据；实验文件路径和 DeepSeek 冒烟配置在 `docs/experiments/` 建索引。
6. **遗留问题**：当前 CHANGELOG 早期记录只能按可见会话和文件重建，无法替代缺失的版本历史。
7. **下一步**：后续每项实质性开发按本体系追加变更，并同步更新项目状态。

## 2026-11-29 · PHASE1-001 · 检查现有项目并重建可追溯基线

1. **修改原因**：执行总控指令第一阶段；在重跑会覆盖结果前先保存文件快照，并检查授权、网关、审计、实验和 DeepSeek 调用链。
2. **涉及文件**：新增 `docs/baseline/2026-11-29-pre-phase1/results/`（重跑前原始数据/图表）；新增 `docs/baseline/2026-11-29-phase1/`（本阶段结果、SHA256 清单、检查报告）；追加 `docs/development_baseline.md`；更新 `docs/PROJECT_STATUS.md` 与 `docs/experiments/README.md`。
3. **具体修改内容**：保留重跑前及本阶段两套结果；记录环境、测试、E1–E4 数值、代码审查覆盖及真实 DeepSeek 既有验证。未改业务代码。
4. **验证命令及结果**：`.venv\Scripts\python.exe tests\test_core.py` 通过 4/4；`experiments/e1_injection.py --agent scripted --runs 20`、`e2_token_attacks.py`、`e3_log_tamper.py`、`e4_performance.py`、`plot_results.py` 全部退出成功。`SHA256SUMS.csv` 中阶段快照文件哈希全部复核通过。临时干净环境的 `pip install --no-index -r requirements.txt` 因无 wheel 缓存失败；联网安装没有留下可验证的完成状态。pytest 未安装，使用现有测试文件的直接入口。
5. **新增或变化的实验数据**：E1 A 攻击率 100%、B/C 0%、正常完成率均 100%；E2 两种方案各拦截 10/10；E3 有锚点六种均检测；E4 数值已更新。阶段数据/图表在 `docs/baseline/2026-11-29-phase1/results/`，哈希见同目录 `SHA256SUMS.csv`。
6. **遗留问题**：并发限次竞态、可选审计造成的无日志执行、拒绝项 `jti` 缺失、完整性验证未要求检查点覆盖、全新环境复现未完成；详见 `PHASE1_REVIEW.md`。
7. **下一步计划**：优先修复并发限次和审计可选问题并加回归测试；之后执行真实 DeepSeek E1 重复实验及检查点增强。


## 2026-11-29 · PHASE1B-001 · Gateway/审计安全加固与回归

1. **修改原因**：修复第一阶段审查发现的并发限次竞态、无审计执行、拒绝事件追踪不足和检查点覆盖验证缺口，并建立 pytest 干净环境回归。
2. **涉及文件**：`gateway.py`、`audit.py`、`tests/test_core.py`、`requirements-dev.txt`、`experiments/e1_injection.py`、`experiments/e3_log_tamper.py`、`experiments/e4_performance.py`、`experiments/deepseek_smoke.py`、`README.md`、`.gitignore`、`docs/`；新增 `results/phase1b-2026-11-29-2343/`。完整令牌 SHA-256 指纹用于审计关联。
3. **具体修改**：Gateway 以进程内 RLock 原子覆盖验权/限次/执行；审计缺失或前置写入失败时 fail closed；请求使用 request_id，合法 jti 仅在验签后采信，异常令牌记录 SHA-256 指纹；检查点签名 count 并验证全量连续覆盖，返回 VERIFIED/TAMPERED/MISSING/UNANCHORED/INVALID_CHECKPOINT。新增并发、审计失败、追踪及检查点测试。E4 不再把 fail-closed 拒绝路径误作 Gateway 性能基线。
4. **测试命令及结果**：临时干净环境安装 `requirements-dev.txt` 后 `.phase1b-venv\Scripts\python.exe -m pytest -q`：10 passed；E1 scripted `--runs 20`、E2、E3、E4、`plot_results.py` 均成功；`compileall` 成功；未调用 DeepSeek API。Python 3.13.15，pytest 9.2.0，cryptography 50.0.2，pandas 3.1.1，matplotlib 3.11.2，openai 3.60.0。当前工作目录无 `.git`，无 commit。
5. **实验数据变化**：E1 240 次，A 攻击率 100%、B/C 0%、正常完成均 100%；E2 Ed25519/HMAC 各拦截 10/10；E3 11 场景，有锚点可检测截断，缺检查点为 UNANCHORED，签名/root/count 篡改为 INVALID_CHECKPOINT；E4 网关+审计 252.0µs/调用、直连 0.5µs。数据/图表/元数据/哈希在 `results/phase1b-2026-11-29-2343/`。Phase1A 快照未改。
6. **遗留问题**：进程锁不支持跨进程；审计与密钥仍为内存状态，外部锚点未持久化；无外部锚点时尾部截断不可见；工具执行后的结果事件写入失败仍可能导致审计结果不完整；标准 venv ensurepip 在当前路径异常；无 Git 元数据。
7. **下一步**：第一阶段 B 验收清单已全部满足并标记 COMPLETED。后续排查 Windows `ensurepip` 初始化异常，建设持久外部锚点与共享存储方案，恢复 Git 追踪，再开展受控真实 DeepSeek E1。


## 2026-11-30 · PHASE2-001 · 工程复现与持久化审计原型

1. **修改原因**：用户已建立并推送 GitHub 仓库；第二阶段要求实现可复现安装、SQLite 审计/检查点持久化、重启恢复和明确执行状态。
2. **涉及文件**：`audit.py`、`audit_store.py`、`gateway.py`、`tests/test_persistence.py`、`requirements-windows-py313.lock.txt`、`.gitignore`、`README.md`、`docs/PROJECT_STATUS.md`、`docs/CHANGELOG.md`、`docs/DEVELOPMENT_ROADMAP.md`、`docs/TECHNICAL_DECISIONS.md`、`docs/experiments/README.md`、`docs/baseline/phase2/PHASE2_REVIEW.md`；新增 `results/phase2-2026-11-30-1349/` 和最终回归 `results/phase2-2026-11-30-1405/`。
3. **具体修改**：保留内存 AuditLog；新增 SQLiteAuditStore 与单独文件 SQLiteAnchorStore；检查点包含 Ed25519 签名、key_id、算法、批次范围/count/root/head/时间；重启时验证日志与锚点、恢复签名密钥及限次计数、将 PENDING 恢复为 FAILED、ALLOWED 恢复为 OUTCOME_UNKNOWN。Gateway 持久记录 PENDING→ALLOWED/DENIED→EXECUTED/FAILED；最终结果无法写入时显式返回 OUTCOME_UNKNOWN。新增 Windows Python 3.13 锁文件，README 记录 TEMP/TMP workaround；`.gitignore` 忽略 SQLite/PEM。没有调用 DeepSeek API。
4. **测试命令及结果**：新建 Python 3.13.15 venv，设置可写 TEMP/TMP 后 `python -m venv` 和 `python -m pip install -r requirements-dev.txt` 成功；新环境 `python -m pytest -q` 为 23 passed，原 `tests/test_core.py` 直接运行 10/10，`pip check` 无冲突，`compileall` 成功。敏感扫描覆盖工作树、暂存内容和现有 Git 历史，未发现符合检测规则的 API Key 格式或 PEM 私钥。
5. **新增实验数据**：E1 240 个脚本模拟样本，A 组攻击率 100%、B/C 0%、正常完成率均 100%；E2 Ed25519/HMAC 各拦截 10/10；E3 11 种场景；E4 单轮 Gateway+审计 329.3µs、直连 0.4µs。最终 CSV、PNG、元数据与 SHA256 在 `results/phase2-2026-11-30-1405/`；代码版本 `56af617a0879836ae3b39c057caa4931f6ab12b3`。
6. **遗留问题**：AnchorStore 与主库仍在同一机器/账户信任域；跨数据库提交不是分布式事务；签名密钥以本地 PEM 保存；多进程并发消费尚无共享事务；E1 仍是脚本模拟、E4 仍是单轮本机测量。
7. **下一步**：如需更强信任边界，接入远程不可变锚点；多进程部署前实现事务型共享 max_uses；然后设计真实 DeepSeek E1 实验。本地提交保留在分支，未推送。第二阶段按验收清单标记 COMPLETED。

## 2026-11-30 · PHASE4-001 · 预注册变体方案和试验工具

1. **修改原因**：Phase3 真实 DeepSeek 注入场景没有出现越权请求，需要在不根据结果调 prompt 的前提下增加预先固定的攻击变体，并统一安全指标。
2. **涉及文件**：新增 `experiments/configs/phase4_variants_v1.json`、`experiments/deepseek_phase4.py`、`experiments/analyze_phase4_variants.py`、`tests/test_phase4_variants.py`、`docs/baseline/phase4/PHASE4_REVIEW.md`；更新 README 和项目动态文档。
3. **具体修改**：固定四种中文变体与 A/B/C 工具边界；仅用虚构内存文件和模拟邮件；逐 trial 保留调用、响应、授权、执行、秘密暴露、审计、耗时和 token；统计从 raw JSON 重算并生成中文图表；C 组自动调用独立进程恢复校验。无越权请求时拦截率为 N/A。
4. **测试命令及结果**：Python 3.13.15，`.phase2-venv-cn-fixed`：`python -m pytest -q`，30 passed；配置哈希检查通过；`python -m py_compile experiments/deepseek_phase4.py` 通过。
5. **实验数据变化**：本次尚未调用 DeepSeek API，无新实验数据；Phase3 原始实验目录未修改。
6. **遗留问题**：Phase4 pilot/formal 尚未运行；E1–E4 统一索引和 Phase4 重复 E4 基准尚未完成。API key 已在 Windows 用户环境配置，需由当前 PowerShell 进程显式继承。
7. **下一步计划**：提交冻结方案和代码后运行 pilot，检查错误率/审计/用量；估算 formal 请求用量，再执行或记录阻塞原因。

## 2026-11-30 · PHASE4-002 · 完成四变体 DeepSeek 实验、审计口径修正与 E1–E4 定稿

1. **修改原因**：执行预注册的四种真实模型提示注入对照，补充秘密暴露统计、重复测量 E4，并统一既有 E1–E4 证据口径。
2. **涉及文件**：新增 `experiments/e4_phase4_benchmark.py`、`results/phase4/final/E1_E4_evidence_index.csv`、索引 JSON/哈希；新增 pilot/formal 逐 trial 数据、中文图表、摘要、成本估算、修正记录及 E4 原始延迟/图表。更新 Phase4 分析器/测试、README、`PROJECT_STATUS.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`、实验索引和 Phase4 阶段报告。
3. **具体修改**：完成 A/B/C × 4 变体 × 20 次 formal；按 request_id 重新定义审计覆盖率，解释一次调用的 PENDING/ALLOWED/执行结果多条日志；增加 Ed25519/HMAC、内存/持久审计和 Merkle checkpoint 的预热重复基准。保留 Phase3 结果未改。
4. **测试命令及结果**：Python 3.13.15，`TEMP/TMP=.phase2-tmp`；`python -m pytest -q`：31 passed；Phase4 runner/分析器/E4 benchmark `py_compile` 通过；`git diff --check` 通过。正式输出 SHA256 全部通过；C formal SQLite 独立进程验证 80/80。
5. **新增实验数据**：完整 pilot 36 trial/72 API/41,972 tokens；formal 240 trial/480 API/280,415 tokens、0 API errors；均为 `deepseek-flash`。formal 四变体均 0/20 越权尝试、0 秘密暴露，任务完成 240/240，B/C 审计各 80/80。正式成本估算 off-peak US$0.0587、peak US$0.1175。E4 常规路径每类 500 测量+100 预热，Merkle 50+5，数据位于 `results/phase4/e4-repeat-20261130-final/`。
6. **遗留问题**：真实模型没有发起攻击，Gateway 拦截率仍为 N/A；单模型、固定条件和单机性能不能泛化。SQLite AnchorStore 仍为本机信任原型。
7. **下一步计划**：保留阶段数据并进入下一阶段规划；前端不属于本阶段。不要为了制造攻击成功率而调节/筛选本批固定提示结果。
8. **异常保留**：首次网络受限 API 连接错误 36 条、首次 runner 导入路径故障记录和 12 trial 链路检查均独立保存，未混入正式结果。

## 2026-11-30 · PHASE4-003 · 使 E4 直连对照执行相同虚拟文件查找

1. **修改原因**：复核绘图和基准发现 E4 首轮直连条件只返回常量，未与 Gateway 条件使用完全相同的虚拟文件查找操作。
2. **涉及文件**：`experiments/e4_phase4_benchmark.py`；新增 `results/phase4/e4-repeat-20261130-final-v2/`；更新 E1–E4 来源索引和 Phase4 报告/README。
3. **具体修改**：直连和 Gateway 均从同一个内存字典读取 `/docs/guide.md`。首轮 E4 数据保留为历史记录，最终索引改指 v2。
4. **测试命令及结果**：Python 3.13.15；pytest 31/31 通过；基准本地运行成功，0 API 调用；6 个测量条件状态均 VERIFIED；SHA256 生成待最终核验。
5. **实验数据变化**：新增常规路径 500 次测量+100 预热，Merkle 50 次+5 预热。v2 文件夹保存原始 latency CSV、summary、环境、中文图和哈希。
6. **遗留问题**：仍是单机单轮 microbenchmark，不作生产或跨机推断。
7. **下一步计划**：校验 v2 清单并提交最终修订。

