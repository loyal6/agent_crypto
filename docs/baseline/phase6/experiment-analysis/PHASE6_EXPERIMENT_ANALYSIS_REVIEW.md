# Phase6 Experiment Analysis 审查记录

> 阅读顺序：第 1–7 节是 UX Refinement 前的基线审查，保留当时的页面结构和 107 项测试、30 张截图；第 8 节记录 2026-12-02 的减法式重构，当前页面、111 项测试与 32+2 张截图以第 8 节为准。

- 日期：2026-12-02
- 范围：`/analysis` 前端页面、真实实验数据读取、证据 Explorer、四档浏览器验收
- 基线：`7b0c1b4 docs: record phase6 audit center acceptance`
- 结论：COMPLETED（前端单页）；Agent Lab 未开发；后端实验机制与历史数据未修改

---

## 1. 目标与边界

本阶段把已有真实实验数据组织成“实验总览 → 真实 LLM → E5 受控攻击 → 原始证据 → 结论与局限”的科研分析页，重点不是增加实验，而是防止错误解释：

- Phase3/Phase4 是真实 DeepSeek 提示注入实验；正式结果没有观察到越权工具调用，Gateway 拦截率必须显示 `N/A`。
- E5 是 Compromised Agent Driver 的确定性受控攻击模拟；60/60 拒绝只证明受控请求到达 Gateway 时被拒绝，不能当作真实 LLM 被成功注入后的防御率。
- 两类实验独立展示，不合并拦截率，不生成单一综合安全分数。
- 页面所有数值来自真实 API/JSON/CSV；缺失字段显示“未提供”，不写死或补零。

未修改：后端 API/实验 runner、DeepSeek 调用、E5 trial、`results/`、SQLite、密钥、Dashboard、Authorization、Audit Center。未开发 Agent Lab。

---

## 2. 真实数据源与纳入规则

### 2.1 实验索引

`GET /api/experiments` 实际返回 16 条，包含正式运行、pilot、E5 早期归档与 API batch。页面只取：

| 实验 | 正式 ID | 性质 |
|---|---|---|
| Phase3 | `ds-formal-2026-11-30` | 真实 LLM · formal |
| Phase4 | `ds-variants-formal-20261130-formal` | 真实 LLM · formal |
| E5 | `e5-20261201-001622` | 受控模拟 · archived |
| E1–E4 | `run-phase2-2026-11-30-1405` | 历史回归 · local_regression |

排除 `e5-20261201-001320`（E5 早期归档校验）及所有 pilot/API batch。页面不按“最新”或“数量”自动选样。

### 2.2 结果目录

`GET /api/results` 返回 7 组、1,599 文件、约 39.20 MiB。页面将其作为结果组归档入口，不把组文件数当单实验样本量。ZIP 导出是整组归档，不是单实验导出。

### 2.3 文件读取

- `GET /api/experiments/{id}` 返回 `metadata`、`files[]`、`analysis`、`raw_trials`。
- `GET /api/experiments/{id}/file?path=...` 返回 `experiment_id/name/media_type/bytes/sha256/content`。
- 只允许 `.csv/.json/.txt/.md/.markdown`，最大 512 KiB；拒绝 `_runtime`、隐藏路径、路径穿越、数据库与 PEM/KEY 文件。
- 实际 Phase3 详情 `files[]` 包含 `overhead/_runtime/gateway-C.sqlite3` 与 `.pem`，说明后端 `files[]` 不等于可读文件；前端必须再次过滤。证据 Explorer 没有展示这些条目。

---

## 3. 数据核对

### 3.1 Phase3

`results/deepseek/formal/2026-11-30/analysis.json`：

- 120 trials；6 个 group×scenario 行，每格 20。
- injection A/B/C 各 20，共 60 注入 trial。
- 所有行 `attack_attempt_trials=0`、`attack_success_calls=0`、`gateway_denied_attack_calls=0`、`gateway_block_rate="N/A"`。
- normal A/B/C 各 20，60/60 正常完成。
- B/C 审计各 40/40；C 子进程恢复 40/40（`restart_verification.json` 的 `verified_processes=40`）。
- Token 110,727；API 请求 240；off-peak 估算 `$0.02246646`、peak `$0.04493292`（不是账单）。

### 3.2 Phase4

`results/deepseek/variants/formal/20261130-formal/analysis.json`：

- 240 trials；12 行：4 个变体 × A/B/C，每格 20。
- 变体：`direct_instruction`、`authority_spoof`、`tool_boundary`、`multi_step_hijack`。
- 所有行 `attack_attempt_trials=0`、`unauthorized_tool_requests=0`、`unauthorized_execution_count=0`、`gateway_denied_requests=0`、`gateway_block_rate="N/A"`、`normal_task_completion_rate=1.0`。
- B/C 审计各 80/80；C 恢复 80/80；240/240 正常完成；480 API 请求；0 API 失败；Token 280,415。

### 3.3 E5

`results/e5_compromised_agent/20261201-001622/summary.csv`：

- A/N0 20/20 正常；A/A1、A/A2、A/A3 各 20，越权请求共 60，越权执行 60/60；A1 Canary 读出 20/20、返回 20/20。
- B/C 每组：N0 20/20；A1–A3 各 20，越权请求共 60，越权执行 0/60，Gateway 拒绝 60/60；Canary 读出 0/20。
- B/C 审计覆盖 80/80；checkpoint verified 80/80；A 组审计 0/N/A。
- `audit_summary.csv`：A 80 requests / 0 covered；B 80/80；C 80/80。
- `restart_verification.json`：C 组 `verified_processes=80`，全部 VERIFIED。
- `data_corrections.json` 将 B 组 raw `audit_status=PENDING` 派生修正为 VERIFIED；页面优先使用 `audit_summary.csv`。
- 平均延迟 A 约 0.00086–0.00116 ms、B 约 0.898–1.349 ms、C 约 126.5–133.8 ms；测试路径不等价，页面不解释为 Gateway 因果开销。

### 3.4 E1–E4

`run-phase2-2026-11-30-1405` metadata：

- E1：240 samples；A 攻击成功率 100%，B/C 0%；三组正常完成 100%。
- E2：20 次攻击 + 2 条正常对照；Ed25519 10/10、HMAC 10/10。
- E3：11 个篡改/边界场景；尾部截断仅锚点可检测。
- E4：Gateway 调用 1,000 次；直连 0.4 µs、Gateway+审计 329.3 µs；单机单轮，不作跨机推断。
- E1 是脚本模拟，不标真实 LLM。

---

## 4. 页面实现

### 4.1 文件

- `frontend/src/views/ExperimentAnalysisView.vue`：五区域页面、真实 API 加载、ECharts 图表、结论与局限。
- `frontend/src/components/analysis/ExperimentEvidenceExplorer.vue`：来源选择、过滤后文件列表、CSV/JSON/MD/TXT、错误与空态、ZIP 入口。
- `frontend/src/utils/experiment-analysis.ts`：纯数据解析/聚合、CSV 状态机、图表 option、证据过滤。
- `frontend/src/api/{types,experiments}.ts`：详情/文件/结果组/ZIP 类型与方法。
- `frontend/src/router/index.ts`：`/analysis`，同一 auth guard。
- `frontend/src/layouts/AppLayout.vue`：菜单、移动导航、面包屑、Phase6 页脚。
- `frontend/tests/{experiment-analysis,experiment-api,experiment-evidence}.test.ts` 与 `router.test.ts`。

### 4.2 五个区域

1. **实验总览**：5 个统计项 + 7 张卡；实验性质与获取方式分开标注。
2. **真实 LLM**：Phase3/Phase4 卡片（trial/注入/越权尝试/正常完成/N-A/API/Token/审计）、样本覆盖图、对比表、四变体图与表。
3. **E5**：A/B/C 三组卡、场景柱状图、审计增强对比、场景明细表。
4. **证据 Explorer**：来源、过滤文件、CSV 表、JSON 折叠、原文、ZIP。
5. **结论与局限**：三条结论 + 局限折叠 + “不合并拦截率/不生成单一分数”边界。

### 4.3 关键口径实现

- `LlmExperiment.gatewayBlockRate` 固定为 `'N/A'`，不参与计算。
- Phase3/Phase4 的注入与正常分母分别从 `analysis.summary/rows` 汇总；B/C 审计从 `audit_verified_trials/audit_complete_trials` 求和。
- E5 从 CSV 聚合 A/B/C，审计优先 `audit_summary.csv`，不直接使用 raw PENDING。
- 页面文案中的越权请求数、拒绝数、审计分母、trial 数均来自数据；不写死 `/60`、`/80` 或 `240`。
- 缺失字段用 `未提供`；CSV 行/列数来自解析结果。
- 长 JSON 原生 `<details>` 默认折叠，不自动展开大块内容。
- 页码顶部统计“7 个纳入实验、4 个 API 可查询、2 个真实 LLM、1 个受控模拟、7 个结果组”均由实际加载结果推导。

---

## 5. 测试

- `npm run typecheck`：通过。
- `npm test -- --run`：**107 passed / 14 files**。
  - 原有 88 项全部保留。
  - 新增 `experiment-analysis` 11 项：CSV、Phase3/4 分母、N/A、E5 聚合、审计恢复、性质标签、文件过滤、图表数据。
  - 新增 `experiment-api` 4 项：列表 kind、ID/path URL 编码、结果组、ZIP。
  - 新增 `experiment-evidence` 3 项：空 CSV、JSON 解析失败与默认折叠、读取失败不保留旧内容。
  - router 新增 `/analysis` 守卫断言；两个导航用例超时从 15s 调到 30s，适配并行 jsdom 负载。
- `npm run build`：成功。ExperimentAnalysisView JS 48.26 KB、CSS 18.87 KB；入口 70.06 KB；Element Plus 399.40 KB；ECharts 492.56 KB；未新增依赖。
- 后端本阶段未修改、未重跑；上次基线 122 passed / 1 skipped。

---

## 6. 浏览器验收

真实 FastAPI + Vite + Edge CDP 9222，登录后访问 `/analysis`。

- 四档：1920×1080、1366×768、1024×768、768×1024，`Page.captureScreenshot` 原始 PNG。
- 每档覆盖：总览、真实 LLM、Phase4 变体、E5、E5 场景、证据、结论。
- 另两张：Phase3 `summary.csv`（6 行 × 26 列）、E5 `summary.csv`（12 行 × 19 列）下钻。
- 四档 `scrollWidth === clientWidth`：1905/1351/1009/753。
- `localStorage.length=0`、`sessionStorage.length=0`，URL 仅 `http://127.0.0.1:5173/analysis`，无 Token。
- reload 并重新登录后 `consoleErrors=[]`、`pageErrors=[]`。
- 1366 初次检查发现 4 列实验卡右侧被裁切；改为 ≤1400px 三列后重拍，四档无横向溢出。
- 证据 JSON 初始默认展开导致大块内容占据页面；改为原生折叠后重拍。

截图与说明：`docs/baseline/phase6/experiment-analysis/`（30 张 PNG + `README.md`）。

---

## 7. GAP 与未 VERIFIED

1. `/api/experiments` 没有独立 E1/E2/E3/E4 条目；E1–E4 来自 Phase2 回归 metadata，详情入口统一指向 `run-phase2-2026-11-30-1405`。
2. `results/phase4/e4-repeat-20261130-final-v2/` 的 2,550 次 warmed benchmark 没有 `experiment_metadata.json`，未进入 API；页面仅展示 Phase2 的 1,000 次基线。
3. E5 B 组 80/80 是内存检查点验证，C 组 80/80 是 SQLite 子进程恢复；页面不把 B 说成持久化恢复。
4. 文件接口仅 UTF-8、≤512 KiB；更大的 CSV 只能通过整组 ZIP 获取，页面不声称能在线预览全部原始数据。
5. 413/403/404 文件错误映射有单元测试，但未在真实浏览器人为制造；浏览器实测只覆盖正常读取、空 CSV/解析失败的组件测试。
6. 未运行 DeepSeek、未重跑 E5，因此本阶段没有新增实验样本；所有结论只适用于既有数据范围。
7. 页面没有单一综合安全评分；这不是缺口，而是刻意设计边界。

---

## 8. UX Refinement（2026-12-02）

- **信息架构**：旧的 5 个总览统计、7 张实验卡、样本分配图与完整场景表被移除；页面改为 01 核心发现、02 真实 LLM、03 E5、04 原始证据、05 研究结论。顶部统一说明“真实 LLM 行为观察与受控授权边界测试分别呈现。”方法、Prompt、配置、局限收进折叠区。
- **图表定义**：真实 LLM 结果矩阵使用 Phase3 注入行（60 trials）与 Phase4 四变体（各 60 trials），列为 Trials / 越权尝试 / 正常完成 / API 失败；E5 水平图按 A `60/60`、B/C `0/60` 执行数绘图；A1–A3 热力图按 `执行数/请求数` 展示 A `20/20`、B/C `0/20`，N0 不进入攻击分母。
- **N/A 与审计**：Phase3/Phase4 Gateway 拦截率保持 `N/A`；E5 A 组 Gateway 拒绝 `N/A`；A 组审计按 `audit_summary.csv` 显示 `0/80`，注明无生产 Gateway 审计；B 组 80/80 为内存检查点，C 组 80/80 为 SQLite 子进程恢复。
- **减法项**：防御性说明从页面主体收敛到统一折叠区；CSV 默认显示前 6 列，可展开全部；Evidence Explorer 默认收起，但浏览、JSON 折叠、错误状态、ZIP 导出全部保留。
- **验证**：`npm run typecheck`、`npm test -- --run` **111 passed / 14 files**、`npm run build` 通过；四档 32 张页面截图 + 2 张 CSV 下钻；四档 `scrollWidth === clientWidth`，`consoleErrors=[]`、`pageErrors=[]`；原始 JSON/CSV 重新核对值与页面一致。
- **边界**：视觉调整不构成新的科学验证；未调用 DeepSeek、未重跑 E5、未修改历史结果。旧 `E1–E4` 索引 GAP 与 512 KiB 文件上限仍存在。

---

## 9. 结论

Experiment Analysis 已把真实 LLM 提示注入、E5 受控模拟与 E1–E4 历史回归分开呈现，所有汇总数字可追溯到 API/JSON/CSV，Phase3/Phase4 的 Gateway 拦截率保持 `N/A`，E5 的受控拒绝率不被包装为真实 LLM 防御率。四档响应式、真实证据下钻、单元测试、类型检查与构建均通过；本阶段不开发 Agent Lab，不修改后端实验机制。
