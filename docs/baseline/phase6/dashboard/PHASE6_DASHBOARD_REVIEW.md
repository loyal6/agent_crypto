# Phase6 第三阶段报告 · Dashboard 系统总览

日期：2026-12-01
状态：COMPLETED（Dashboard 单页验收）
范围：仅 Dashboard；Agent Lab、Authorization、Audit Center、Experiment Analysis 未开发。

## 1. 交付摘要

- 新增登录后默认页 `/dashboard`；`/connection` 保留连接验证页。
- 六个指标卡、两个 ECharts 图、安全事件时间线、最近实验、事件详情弹窗。
- 所有数据来自运行中的 FastAPI（Uvicorn 单进程，`127.0.0.1:8000`）与真实 SQLite 审计库，不使用 mock 数据、随机数或写死数组。
- 请求数按工具调用 `request_id` 去重；生命周期事件数不等于请求数。
- 真实 LLM、受控模拟、历史归档、API 实时、NOT LIVE-VERIFIED 使用统一来源标签。
- 深色科技风；1920×1080、1366×768、1024×768、768×900 四档截图走查。
- 未修改后端密码学模块，未调用 DeepSeek API，未新增/重跑 E5 trial，未修改 Phase1–E5 历史数据。

## 2. 实际使用的接口

| 区块 | 接口 | 说明 |
| --- | --- | --- |
| 后端状态/版本 | `GET /api/health` | 真实 Uvicorn 返回 `status=ok`、`version=0.2.0`、`uptime_seconds` |
| 系统/审计环境 | `GET /api/system/info` | Python、platform、git_commit、profile、audit.entries/status |
| 事件窗口 | `GET /api/audit/events?limit=200&offset=0` | 真实审计事件，按时间倒序 |
| 检查点 | `GET /api/audit/checkpoints` | 签名检查点数量 |
| 完整性 | `POST /api/audit/verify`，body `{}` | 返回 `VERIFIED`、`covered_end/total` |
| 最近实验 | `GET /api/experiments` | 16 条历史索引，按 `kind` 区分来源 |

未新增后端聚合接口；GAP-03 仍以“最近 200 条 + 明确窗口”处理。

## 3. 真实运行采样

2026-12-01 16:00 左右，启动 `python run_api.py` 后由浏览器登录读取：

```json
{
  "events_total": 14,
  "events_returned": 14,
  "unique_request_ids": 5,
  "allow_decisions": 4,
  "deny_decisions": 1,
  "pending_events": 5,
  "executed": 4,
  "unauthorized_blocked": 0,
  "replay_blocked": 1,
  "checkpoints": 4,
  "verify": {"status": "VERIFIED", "covered_end": 14, "total": 14},
  "experiments": 16
}
```

说明：

- 14 条事件对应 5 次工具调用；其中 4 条真实 allow、1 条真实 deny（`nonce replay`）、5 条 PENDING、4 条 EXECUTED。授权决策时间线只画 5 条 allow/deny，不把 PENDING/EXECUTED 算作允许。
- 当前窗口没有 scope/action 越权拒绝，因此“越权拦截”为 0，这是真实值，不是占位。
- 审计状态来自 verify 响应，不用事件状态推断。
- 实验列表包含 `real_llm` 与 `controlled_simulation(_api)`；E5 数据未标成真实 DeepSeek。

## 4. 页面实现

### 4.1 系统运行状态

六格状态条：后端状态、API 连接耗时、审计存储、检查点状态、运行环境、代码版本。API 连接耗时在浏览器侧并发测量并标注“浏览器侧并发耗时”；接口未提供的字段显示“不可用”。

### 4.2 指标卡

| 卡片 | 口径 | 来源 |
| --- | --- | --- |
| 工具调用请求 | `request_id` 去重 | `/api/audit/events` |
| 执行完成请求 | 同组存在 `EXECUTED` | 同上 |
| 越权拦截 | 同组 deny 且 `scope`/`action` 原因，按请求去重 | 同上 |
| 重放拦截 | 同组 deny 且 `replay`/`max_uses` 原因，按请求去重，不计入越权 | 同上 |
| 普通拒绝 | 同组 deny 但既非重放也非 scope/action，只在越权卡副文案“其他拒绝 N 次另计” | 同上 |
| 审计完整性 | verify `status` + `covered_end/total` | `/api/audit/verify` |
| 签名检查点 | 数组长度 | `/api/audit/checkpoints` |

每卡带来源标签；首卡写明“最近 N / 共 total 条事件”。拒绝分类是前端展示分类，不替代后端授权；三种拒绝互不冒充。

### 4.3 图表

- 最近审计事件阶段分布：按 `execution_status` 事件计数（每条审计记录计 1，含生命周期事件），不做请求去重，口径写在图下。
- 最近授权决策时间线：只取 `decision === 'allow'` 或 `'deny'` 的真实授权决策，按分钟堆叠；`PENDING`、`EXECUTED`、`result` 不进入柱状图。窗口内 5 条决策（通过 4 / 拒绝 1）。
- 空数组时显示 `el-empty`，不初始化无意义图表。

### 4.4 安全事件时间线

列：时间、request_id、Agent、Tool、Action、事件阶段、原因。事件阶段显示中文标签 + 后端原始 `execution_status`，筛选七项：全部阶段、授权处理中 (PENDING)、授权通过 (ALLOWED)、已拒绝 (DENIED)、执行完成 (EXECUTED)、执行失败 (FAILED)、结果未知 (OUTCOME_UNKNOWN)。

事件阶段统一命名：`PENDING` 授权处理中、`ALLOWED` 授权通过、`EXECUTED` 执行完成、`DENIED` 已拒绝。UI 只改展示，不修改后端 `decision` / `execution_status`；详情弹窗仍显示原始值。

点击行打开详情弹窗：展示 seq、Agent、Tool、Action、事件阶段、原始 decision、原始 execution_status、原因、时间、JTI、Scope、args_digest、token_fingerprint、prev_hash/current_hash，并列出同一 `request_id` 的全部生命周期事件（本次 3 条：PENDING → ALLOWED → EXECUTED）。四个长摘要使用等宽字体、独立复制按钮，`word-break` 防撑破。不跳转到未开发页面，不提供修改入口。

### 4.5 最近实验

展示实验编号、类型、阶段、trials、模型/模式、完成时间；类型标签：

- 真实 LLM：`real_llm`
- 受控模拟：`controlled_simulation` / `controlled_simulation_api`
- 本地回归/历史：`local_regression`

`GET /api/experiments` 不返回场景字段，因此页面明确写“场景需进入实验详情查看”，不猜测场景。

### 4.6 状态与错误处理

- 首屏 skeleton；刷新按钮独立 loading；30 秒可见页轮询，store 合并并发请求，避免重复发送。
- 单接口失败：顶部列出接口名 + 错误码，其余区块继续展示。
- 网络不可达：显示“后端连接已断开”，提示检查 `python run_api.py` 与 `127.0.0.1:8000`。
- 未认证访问 `/dashboard` 跳转 `/login?redirect=/dashboard`；401 走 Axios 统一清理内存 token 并回登录。
- 空事件：卡片为 0、图表空态、表格“当前筛选条件下没有事件”。

## 5. 视觉与响应式

- 深色 token：页面 `#0a111d`、卡片 `#111a29`、侧栏 `#070c15`、边框 `#22304a`，Element Plus 深色变量。
- 1920×1080：6 卡一行，2 图并排，事件表与实验两列。
- 1366×768：3 卡×2，2 图，事件表全宽、实验下移，避免表格关键列被遮挡。
- 1024×768：指标 2 列，图表/事件/实验单列；表格横向滚动。
- 768×900：隐藏侧栏，顶栏页面选择器；指标 2 列，页面无横向溢出。
- 辅助说明字号由 11/12px 提升至 12/13px；事件表按内容高度展开并以 700px 封顶滚动，消除面板下方空白；详情长字符串不撑破弹窗。
- Element Plus 由全量注册改为按需注册 25 个组件；ECharts 按需注册 Pie/Bar/Grid/Tooltip/Legend。最终构建：入口 JS 67.85 KB、Element Plus 392.87 KB、ECharts 492.56 KB（拆分 vendor 后无单 chunk >500 KB 警告）；Element Plus CSS 335.96 KB（gzip 46.67 KB）。

## 6. 测试

### 6.1 前端

`npm test`：**28 passed / 5 files**

| 文件 | 覆盖 |
| --- | --- |
| `tests/router.test.ts` | `/dashboard` 路由、根重定向、未认证守卫、已认证登录跳转 |
| `tests/dashboard.test.ts` | 系统状态加载、指标计算、并发请求只发一轮、部分接口失败、空窗口、二次刷新 |
| `tests/aggregate.test.ts` | `classifyDeny`、request_id 去重、四态事件阶段、scope/replay/普通拒绝分类、授权决策过滤、时间线只含 allow/deny、状态分布、空时间线 |
| `tests/components.test.ts` | 五种来源标签、四态状态标签、ECharts 空态不初始化 |
| `tests/auth.test.ts` | 原有 4 项 token 内存/清除测试保留 |

`npm run build` 成功；`npm run check:api` 对真实后端通过，错误 token 返回 `LOCAL_AUTH_INVALID`。

### 6.2 后端

- `pytest -q`：**122 passed, 1 skipped**（原有 95 项保留）。
- 本阶段未修改后端代码，未新增后端测试。
- 未调用 DeepSeek API。

### 6.3 真实浏览器联调

在项目外临时目录安装 `playwright-core`，驱动本机 Edge headless，真实填写登录表单并连接 Uvicorn；四档页面均满足 `scrollWidth === clientWidth`，控制台无错误。筛选“已拒绝 (DENIED)”后事件表由 14 行变为 1 行且内容为 `nonce replay`；刷新后更新时间变化；四档截图和详情弹窗见下节。详情显示“事件阶段 / 执行完成 / EXECUTED”“原始 decision=result”“原始 execution_status=EXECUTED”，生命周期 3 条。

## 7. 运行截图

### 1920×1080

![Dashboard 1920](screenshots/dashboard-1920.png)

### 1366×768

![Dashboard 1366](screenshots/dashboard-1366.png)

### 1024×768

![Dashboard 1024](screenshots/dashboard-1024.png)

### 768×900

![Dashboard 768](screenshots/dashboard-768.png)

### 事件详情弹窗（1366）

![事件详情](screenshots/detail-1366.png)

截图原始结果（含每档 `scrollWidth/clientWidth` 与控制台错误）保存在 `screenshots/run-report.json`。截图时后端读取的代码版本为功能提交 `5602ccb`；刷新截图不改变应用代码。

## 8. 遗留问题

1. 无全局累计统计接口；所有指标仅覆盖最近 200 条事件，页面已明示窗口。
2. `GET /api/experiments` 不含场景字段，Dashboard 只展示类型与阶段，场景需详情页补齐。
3. 事件表在 1024/768 宽度需要横向滚动；页面本身无横向溢出。
4. ECharts chunk 492.56 KB，后续可按页面懒加载进一步压缩；Element Plus CSS 仍全量引入。
5. `decision` 查询参数后端未做枚举白名单，前端已不使用它做筛选。
6. 普通拒绝（`otherDenied`）目前只在越权卡副文案显示，未新增独立指标卡；当前真实窗口该值为 0。
7. 本阶段只有人工/单元与真实 HTTP 联调，未引入 E2E 依赖；后续页面增加时再评估。

## 9. 下一步

按路线图开发 Agent Lab → Authorization → Audit Center → Experiment Analysis；复用 `DataSourceTag`、`StatusTag`、`BaseChart` 与“真实数据、明确空态、来源标签”的规则，不跳过测试直接开发页面。
