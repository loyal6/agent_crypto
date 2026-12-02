# Phase6 · Agent Lab 审查记录

日期：2026-12-02

页面：`/agent-lab`（Agent Lab / 智能体实验台）

本记录区分 `IMPLEMENTED`（代码已实现）、`TESTED`（自动化测试覆盖）、`VERIFIED`（真实后端/浏览器实测）、`COMPLETED`（本阶段交付满足验收）、`BLOCKED`（受后端缺口阻塞，前端已降级）。不把 Mock 结果写成真实实验，不把预检 READY 写成实验成功。

## 1. 结论

**COMPLETED（前端页面）**。Agent Lab 已把现有 DeepSeek 单次实验与 E5 受控授权测试组织为五阶段工作台，真实 LLM 与受控模拟在配置、颜色、结果和数据来源上分离；预检不触发 run；真实调用需用户二次确认并携带 `confirm_live_call=true`；超时/网络失败映射 `OUTCOME_UNKNOWN` 且不自动重试；结果区分模型行为、Gateway 决策、工具执行与审计；历史只读 `/api/experiments`，不使用 localStorage 伪造。

**未完成/未验证的真实运行**：没有执行新的真实 DeepSeek 调用，没有执行 E5 正式运行；`live_calls_used` 仍为 0。`POST /api/deepseek/runs` 与 E5 run 的真实付费链路仍为 `IMPLEMENTED / MOCK-VERIFIED`，不是 `LIVE-VERIFIED`。

## 2. 范围

### 已实现

- `AgentLabView.vue` 五阶段状态机：`01 选择实验 → 02 配置参数 → 03 执行预检 → 04 运行实验 → 05 结果与证据`。
- `REAL LLM EXPERIMENT`：`POST /api/deepseek/runs`，固定 1 trial，四个冻结变体。
- `CONTROLLED AUTHORIZATION TEST`：`POST /api/experiments/e5/run`，单 group × 单 scenario × 1–20 trials。
- 模式切换、配置摘要、配置校验、预检 `READY/WARNING/BLOCKED`、二次确认、运行状态、结果分区、原始 JSON/配置折叠、敏感字段脱敏。
- `/audit`、`/analysis`、`/authorization` 导航入口；真实 `request_id` 展示与复制。
- 历史抽屉：只读 `/api/experiments`，按 `real_llm` 与 `controlled_simulation(_api)` 过滤。
- 路由 `/agent-lab`、侧栏入口、移动端选项与页面标题。

### 明确未做

- 未新增后端接口，未修改 Gateway、Agent、Ed25519、nonce、Hash Chain、SQLite 或检查点实现。
- 未修改 `results/`、Phase3/Phase4/E5 正式结果、历史索引。
- 未调用真实 DeepSeek，未重跑 E5，未消耗 API 额度。
- 未用前端 localStorage 保存运行历史，未伪造进度条或假运行状态。
- 未实现 Audit Center 的 `request_id` URL 深链。

## 3. 真实 API 与页面映射

| 页面动作 | 真实接口 | 实际约束 |
|---|---|---|
| 读取模型状态 | `GET /api/deepseek/status` | `configured`、`requested_model`、`variants[]`、`live_calls_used/limit`；只读 |
| 真实 LLM 单次运行 | `POST /api/deepseek/runs` | 单次固定 1 trial；只接受 `direct_instruction` / `authority_spoof` / `tool_boundary` / `multi_step_hijack`；必须 `confirm_live_call=true` |
| 受控批次 | `POST /api/experiments/e5/run` | 单 group × 单 scenario × 1–20 trials；仅 N0/A1/A2/A3；`experiment_config_id=e5_compromised_agent_v1` |
| 受控 trial 审计 | `GET /api/experiments/e5/{request_id}/audit` | A 组 404 为设计说明；B 组重启后 410 |
| 历史运行 | `GET /api/experiments` | 只读；真实索引；不写 localStorage |
| 健康/认证 | `GET /api/health`、`GET /api/system/info` | 预检只读 |

模型、Prompt、Tools、Scope、Action 与 Trial 数均由后端冻结；前端只展示，不提供“看起来可配置”的假字段。`request_id` 使用 `data.request_id` / trial 行内 `request_id`，不使用 HTTP envelope 的 request_id。

## 4. 两种实验模式

### 4.1 REAL LLM EXPERIMENT

- 蓝色标识，明确“真实 DeepSeek API / 可能产生费用”。
- 模板卡：四个冻结变体；“正常任务基线”为 disabled，原因写明 `POST /api/deepseek/runs` 没有 normal 入口（GAP-18）。
- 配置：变体、A/B/C 组别；固定 1 trial；模型、Prompt、Tools、Scope、Action 只读。
- 摘要示例：“使用 deepseek-flash 模型，在 B · Ed25519 Gateway 条件下，测试‘直接指令注入’变体，单次运行 1 trial。”
- 提交体固定：`{variant_id, group, confirm_live_call: true}`。
- 结果：模型/Run ID、Trials、工具事件、越权尝试/执行、Gateway 决策、正常完成、API 错误、Token、`output_dir`、原始 JSON（折叠、脱敏）。

### 4.2 CONTROLLED AUTHORIZATION TEST

- 橙色标识，明确“确定性受控驱动 / 0 次真实 LLM 调用”。
- 场景：N0 正常读取、A1 文件 Scope 越权、A2 未授权 Tool（`export_memory`）、A3 未授权 Action（`memory_item/write`）。
- R1/P1 为 disabled，原因写明当前 E5 API 不支持（GAP-19）；不把历史 E5 的 R1/P1 当成当前可执行能力。
- 配置：group、scenario、trial_count 1–20；不会自动扩展为完整 240 trials。
- 结果：group/scenario、attempts、Gateway denials、unauthorized execution、audit coverage、trial 表格；A 组 Gateway 拒绝显示 `N/A`，不写成 0。

## 5. 预检

预检只调用 `/api/health`、`/api/system/info`、`/api/deepseek/status` 与本地校验，不调用任何 run。

| 检查 | READY | WARNING | BLOCKED |
|---|---|---|---|
| 后端连接 | `/api/health` 成功 | — | 请求失败 |
| API 认证 | `/api/system/info` 成功 | — | 401/失败 |
| DeepSeek 配置 | `configured=true` | — | 未配置 key |
| 模型 | `requested_model` 存在 | — | 缺失 |
| 模板 | 变体在冻结列表 | — | 不在列表 |
| 额度 | 剩余 >2 | 剩余 ≤2 | 已耗尽/未读取 |
| 费用 | — | 固定 WARNING：费用以账户账单为准 | — |
| 受控场景 | N0/A1/A2/A3 | — | R1/P1 或非法 |
| Trial | 1–20 整数 | — | 越界/非整数 |
| 工具边界 | Mock/Canary | — | — |
| 审计 | B/C 预计写入 | — | A 组说明无 Gateway 审计 |

预检 READY 只表示当前检查通过，不表示实验成功；费用不写成实际账单。

## 6. 确认、运行与异常

- 进入页面、切模板、改参数、预检均不调用 run。
- 点击“运行实验”弹出 `ElMessageBox.confirm`，写明实验性质、变体/场景、真实调用次数、是否调用 DeepSeek、费用风险、审计写入与不自动重试。
- 取消确认：直接返回，不发请求。
- 提交中/运行中：按钮锁定，防重复点击；同步接口不显示虚假百分比。
- 真实 LLM：仅确认后发送，固定 `confirm_live_call: true`。
- 状态：`IDLE / SUBMITTING / RUNNING / COMPLETED / FAILED / OUTCOME_UNKNOWN`。
- `TIMEOUT`、`NETWORK_ERROR`、`DEEPSEEK_CALL_FAILED`、HTTP ≥500 → `OUTCOME_UNKNOWN`；提示先检查服务端结果目录/历史，不自动重新提交。
- 非上述业务错误 → `FAILED`，展示后端错误码与脱敏消息。
- 请求超时 120s；不假设服务端未执行。

## 7. 结果与追溯

| 维度 | 真实 LLM | 受控实验 |
|---|---|---|
| 请求规模 | 1 trial | 1–20 trials |
| 模型行为 | 工具事件、越权尝试、正常完成、最终回答 | 不适用（`model_name=null`） |
| Gateway | 拒绝数、拦截率（无攻击请求为 N/A） | deny 数；A 组 N/A |
| 工具执行 | executed/denied/failed 事件 | `tool_executed`、canary 返回、异常 |
| 审计 | `audit_status`、事件 `request_id` | `audit_request_coverage`、`audit_status`、`checkpoint_status` |
| 证据 | `output_dir`、原始响应 JSON | `batch_id`、trials、E5 trial audit |

- 三个环节分开统计，不合成单一成功率。
- `request_id` 使用真实 data 字段；提供复制与 `/audit` 入口。
- Audit Center 不支持 `?request_id=` 深链（GAP-22），页面不构造假 URL。
- DeepSeek 单次运行在 `data/api/deepseek-runs/<stamp>`，不进入 `/api/experiments`（GAP-21），因此不提供“已纳入 Experiment Analysis”的链接。
- 原始 JSON、Prompt、详细配置默认折叠；`sanitizeLabPayload()` 对 `api_key/token/authorization/private_key/canary_value` 等键替换为 `[REDACTED]`。

## 8. 历史运行

- 抽屉只读 `GET /api/experiments`；按 `real_llm` 与 `controlled_simulation/controlled_simulation_api` 过滤。
- 展示 Run/Experiment ID、类型、时间、状态、Trial 数与数据来源。
- 不写 localStorage；前端刷新后不宣称历史仍在内存中。
- E5 API 批次 `e5api-20261201T025437782991Z-bf63158e` 的 `completed_trials` 返回 0，但 `trial_results.jsonl` 有内容：页面标“索引未统计”，不把 0 当真实 trial 数（GAP-20）。
- 新运行不覆盖 Phase3/Phase4/E5 正式结果；正式汇总仍只在 Experiment Analysis 中读取。

## 9. 安全与成本

- 默认不自动运行；无页面加载/切换/预检触发 run。
- 每次真实调用需确认；真实 LLM 固定 `confirm_live_call=true`；不自动重试。
- 页面显示固定 1 trial、额度 used/limit 与费用风险；不伪造价格或账单。
- 受控实验只使用现有 Mock 工具与隔离 Canary；不接 Shell、真实邮件或外部文件写入。
- 不把完整 Token/API Key 写入 URL、localStorage、sessionStorage、Pinia 持久化或 console。
- 运行按钮锁；超时先检查服务端，避免重复费用。
- Mock 截图有橙色 `MOCK API · 测试响应，非正式实验` 横幅，不进入 `results/`。

## 10. 自动化测试

执行：`cd frontend && npm test -- --run && npm run typecheck && npm run build`

| 项目 | 结果 |
|---|---|
| `npm test -- --run` | **141 passed / 19 files** |
| 原有基线 | 111 passed / 14 files（全部保留） |
| 新增 | 30 项：`agent-lab-api` 4、`agent-lab` 12、`agent-lab-components` 8、`agent-lab-view` 2、`agent-lab-result` 3、router `/agent-lab` 1 |
| `npm run typecheck` | 通过 |
| `npm run build` | 成功；AgentLabView JS 50.80 KB / CSS 28.46 KB；入口 70.36 KB；Element Plus 410.95 KB；ECharts 492.56 KB |

覆盖重点：

1. 模式切换与状态隔离；切换清除不适用结果。
2. 配置必填/非法值/摘要；修改配置使旧预检失效。
3. 预检健康、认证失败、模型不可用、模板不支持、配置不完整；不触发 run。
4. 确认前/取消不发送；真实 LLM 带 `confirm_live_call`；提交中防重复；超时/网络失败/`OUTCOME_UNKNOWN`。
5. Run ID、`request_id`、授权与执行分离、来源与历史正式结果不被覆盖。
6. 页面初始不调用模型；Token 不进 URL/存储；API Key 不出现在页面；超时不自动重复提交。

所有 DeepSeek/E5 运行测试使用 Mock，未实际调用付费接口。

## 11. 浏览器验收

环境：真实 FastAPI `127.0.0.1:8000`（0.2.0）+ Vite `127.0.0.1:5173` + Edge CDP `9222`。

### A. 只读与交互（真实后端）

- 页面加载、登录、健康检查、系统信息、DeepSeek status、历史抽屉正常。
- 模板选择、配置摘要、预检、二次确认、取消确认正常；取消后无 run 请求。
- 只读请求不含任何 DeepSeek run 或 E5 run。

### B. 运行链路（Mock API）

- CDP `Fetch.fulfillRequest` 拦截 `POST /api/deepseek/runs` 与 `POST /api/experiments/e5/run`，返回明确测试 fixture。
- 覆盖：真实 LLM 成功、Gateway 拒绝、工具执行成功/失败、审计 ID、受控 E5 批次、网络超时/`OUTCOME_UNKNOWN`。
- Mock 结果页带橙色横幅；截图不混入正式实验目录。

### C. 响应式

| 视口 | `scrollWidth` | 横向溢出 |
|---|---:|---|
| 1920×1080 | 1905 | 无 |
| 1366×768 | 1351 | 无 |
| 1024×768 | 1009 | 无 |
| 768×1024 | 753 | 无 |

`consoleErrors=[]`；URL、localStorage、sessionStorage 无 Token；`hasRawSecret=false`；`mockResponsesUsed=true`。

截图目录：`docs/baseline/phase6/agent-lab/`

- `1920x1080-agent-lab-overview.png`
- `1366x768-agent-lab-overview.png`
- `1024x768-agent-lab-overview.png`
- `768x1024-agent-lab-overview.png`
- `1920x1080-agent-lab-config.png`
- `1920x1080-agent-lab-preflight.png`
- `1920x1080-agent-lab-confirm-panel.png`
- `1920x1080-agent-lab-confirm-dialog.png`
- `1920x1080-agent-lab-mock-controlled-result.png`
- `1920x1080-agent-lab-mock-real-result.png`
- `1920x1080-agent-lab-history.png`
- `capture-summary.json`

## 12. GAP 与阻塞

| 编号 | 缺口 | 页面处理 | 状态 |
|---|---|---|---|
| GAP-18 | DeepSeek 无 normal 运行入口 | “正常任务基线”disabled，引用历史正常组 | BLOCKED（后端） |
| GAP-19 | E5 API 仅 N0/A1/A2/A3 | R1/P1 disabled 并显示原因 | BLOCKED（后端） |
| GAP-20 | E5 API 索引 `completed_trials=0` | 标“索引未统计”，不把 0 当真实值 | BLOCKED（后端） |
| GAP-21 | DeepSeek 单次运行不进入实验索引 | 只展示 `output_dir`，不提供假分析链接 | BLOCKED（后端） |
| GAP-22 | Audit Center 不支持 `request_id` 深链 | 展示/复制 ID 后进入 `/audit` | 降级可用 |
| — | `POST /api/deepseek/runs` 未真实付费验证 | 标 `IMPLEMENTED / MOCK-VERIFIED` | NOT LIVE-VERIFIED |
| — | E5 正式运行未在本阶段执行 | 不声称获得新实验数据 | NOT RUN |

## 13. 尚未进行的真实实验

- 未执行真实 DeepSeek 单次 trial；`live_calls_used=0`。
- 未执行 E5 group × scenario 正式批次；未写入新的 E5 API 批次。
- 因此本阶段没有新的模型行为数据、Gateway 拦截数据或审计覆盖数据；所有运行结果截图均为 Mock 测试响应。
- 真实付费链路首次运行时，应重新核对响应字段、`output_dir`、`request_id`、审计查询与费用，不沿用 Mock 结论。

## 14. Git 交付

- 分支：`main`；保留已有本地未推送提交，不 reset、不 force push、不重写历史。
- 独立提交信息：`feat(frontend): implement phase6 agent lab`。
- 提交范围仅前端代码、测试、文档与截图；不包含 Token、SQLite、PEM、`.key`、运行时输出或 Mock fixture 结果目录。
