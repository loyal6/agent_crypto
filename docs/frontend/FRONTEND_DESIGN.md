# Phase6 前端设计（FRONTEND_DESIGN）

- 定位：Agent Security Lab 的可视化答辩台，**不是**演示动画
- 后端基线：`5ac7d08`，21 个 API 路由，契约见 `docs/frontend/API_CONTRACT.md`
- 本文件状态：Phase6 全站 UX Copy Refinement（2026-12-02），页面均已开发

---

## 1. 目标与非目标

### 目标

1. 五个核心页面真实联通后端，所有数字可追溯到 API 或明确标注的历史文件。
2. 课堂答辩时能在 3 分钟内走通：签发令牌 → 越权被拒 → 审计封存 → 完整性验证 → E5 受控实验 → 真实 LLM 实验对比。
3. 明确区分三类数据：**真实 LLM 实验**、**受控模拟**、**本地回归**，视觉上不可混淆。
4. 本地单机运行，不依赖公网 CDN、不引入运行时外部脚本。

### 非目标

- 不做用户体系（只有本地共享 token）。
- 不在前端做签名、验签、授权判定或哈希计算来"证明"安全属性。
- 不实现 E1–E5 的实验逻辑，全部调用既有后端。
- 不修改 Phase1–Phase5 历史结果与后端安全机制。
- 不做移动端完整功能，只保证基本浏览。

---

## 2. 技术栈与版本策略

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 框架 | Vue 3（Composition API + `<script setup>`） | `create-vue` 生成 |
| 语言 | TypeScript（strict） | 所有 API 响应有类型 |
| 构建 | Vite | 端口固定 5173，匹配后端 CORS |
| UI | Element Plus | 表格/表单/抽屉/步骤条 |
| 图表 | ECharts 5（按需引入） | 折线、柱状、散点、关系图 |
| 路由 | Vue Router 4 | history 模式 |
| 状态 | Pinia | 只存运行时状态，不持久化 token |
| HTTP | Axios | 单实例 + 拦截器 |
| 测试 | Vitest + @vue/test-utils + jsdom | 单测为主，关键交互组件测试 |
| 依赖锁定 | `package-lock.json` | 不使用 `^` 漂移安装后再改锁文件 |

版本在 `frontend/package.json` 中固定，并在 Phase6 报告中记录 `npm ls --depth=0` 结果。

环境基线：Node `v22.23.2`、npm `10.9.8`（本机实测）。

---

## 3. 目录结构

```
frontend/
├─ index.html
├─ package.json
├─ package-lock.json
├─ tsconfig.json / tsconfig.app.json / tsconfig.node.json
├─ vite.config.ts
├─ .env.development            # 只有 VITE_API_BASE_URL 默认值，不含密钥
├─ src/
│  ├─ main.ts
│  ├─ App.vue
│  ├─ router/index.ts
│  ├─ stores/
│  │  ├─ auth.ts               # 内存 token + 连接状态
│  │  ├─ system.ts             # system/info + health
│  │  └─ experiments.ts        # 索引缓存（只读）
│  ├─ api/
│  │  ├─ http.ts               # axios 实例、拦截器、envelope 解包
│  │  ├─ errors.ts             # 错误码 → 中文文案 / 处理策略
│  │  ├─ types.ts              # 与 API_CONTRACT 一一对应的 TS 类型
│  │  ├─ system.ts  auth.ts  gateway.ts  audit.ts  experiments.ts  results.ts  deepseek.ts  agent-lab.ts
│  ├─ layouts/
│  │  ├─ AppLayout.vue         # 侧边导航 + 顶栏 + 内容区
│  │  └─ AuthLayout.vue        # 登录页布局
│  ├─ components/
│  │  ├─ common/               # DataSourceTag、StatusTag、BaseChart 等
│  │  ├─ authorization/        # 四节点工作台、摘要、结果
│  │  ├─ agent-lab/            # 模式、模板、预检、运行、结果、历史抽屉
│  │  └─ audit/                # AuditEventExplorer/Detail、Lifecycle、HashChain、Checkpoint、MerkleProof
│  ├─ views/
│  │  ├─ LoginView.vue
│  │  ├─ DashboardView.vue
│  │  ├─ AgentLabView.vue
│  │  ├─ AuthorizationView.vue
│  │  ├─ AuditCenterView.vue
│  │  └─ AnalysisView.vue
│  ├─ utils/
│  │  ├─ format.ts             # 时间、字节、百分比、token 数量
│  │  ├─ aggregate.ts          # 审计事件/E5 trials 的纯函数聚合（可单测）
│  │  ├─ workflow.ts           # Authorization 四节点状态机
│  │  ├─ audit-center.ts       # 窗口统计、request_id 生命周期、leaf_index、proof 校验、脱敏
│  │  ├─ agent-lab.ts          # 模式/场景、配置校验、摘要、预检、结果聚合、状态标签、脱敏
│  │  └─ download.ts           # blob 下载
│  └─ styles/
│     ├─ tokens.css            # 颜色/间距/字号变量
│     └─ global.css
└─ tests/
   ├─ audit-center.test.ts     # 审计纯函数与关键组件
   ├─ audit-api.test.ts        # 审计 API 参数/只读边界
   ├─ authorization*.test.ts
   ├─ dashboard.test.ts
   ├─ agent-lab*.test.ts       # API、配置/预检、组件、页面状态、结果追溯
   └─ router.test.ts
```

---

## 4. 路由与导航

| 路径 | 页面 | 导航名 | 图标语义 |
| --- | --- | --- | --- |
| `/login` | 登录 | — | 独立布局 |
| `/dashboard` | Dashboard | 总览 | 仪表盘 |
| `/agent-lab` | Agent Lab | 智能体实验台 | 烧瓶 |
| `/authorization` | Authorization | 授权中心 | 盾牌 |
| `/audit` | Audit Center | 审计中心 | 链条 |
| `/analysis` | Experiment Analysis | 实验分析 | 柱状图 |
| `/` | 重定向 `/dashboard` | | |
| `/:pathMatch(.*)*` | 404 视图 | | |

路由守卫：`meta.requiresAuth`（除 `/login` 外全部）→ 无内存 token 时跳 `/login?redirect=...`。**不使用** localStorage 判断登录态。

导航在 `AppLayout` 侧栏，折叠阈值 1280px；顶栏显示：后端连接点（绿/红）、当前 `git_commit` 前 7 位、`data_dir` 简写、退出登录。

---

## 5. 认证与请求层设计

### 5.1 Token 生命周期

```
登录页输入 Base URL + Local API Token
        │
        ├─ GET /api/health（无认证）→ 判断后端可达
        ├─ GET /api/system/info（带 Bearer）→ 判断 token 有效
        │
        └─ 存入 Pinia auth store（仅内存，reactive 变量）
                │
                ├─ 所有受保护请求由 axios 拦截器注入 Authorization
                └─ 刷新页面 → 内存清空 → 重新输入（符合要求）
```

- 禁止：`localStorage`、`sessionStorage`、Cookie、IndexedDB、`VITE_*` 构建变量、URL query。
- 允许：Pinia 内存、`sessionStorage` 也不允许（明确约束）。
- 退出登录：清空 store + `router.replace('/login')`。
- 401 `LOCAL_AUTH_REQUIRED` / `LOCAL_AUTH_INVALID`：清 token，跳登录，提示"本地令牌失效"。

### 5.2 Axios 封装

```
baseURL: auth.apiBaseUrl（默认 http://127.0.0.1:8000）
timeout: 默认 15s；E5 运行 60s；ZIP 导出 120s
headers: Authorization: Bearer <token>（有 token 时）
```

响应拦截器：

1. 若 `response.config.responseType === 'blob'` → 原样返回（ZIP 分支）。
2. 解析 `Envelope<T>`；写入调试用的 `lastRequestId`（仅内存）。
3. `body.ok === true` → 返回 `body.data`。
4. `body.ok === false` → 抛出 `ApiBusinessError(code, message, requestId)`。
5. 网络错误/超时 → `ApiTransportError(kind: 'timeout' | 'network' | 'aborted')`。
6. HTTP 非 2xx 但响应体是 envelope（如 401/403/422/500）→ 仍按 `error.code` 抛业务错误。

错误对象统一字段：`code`、`message`、`requestId`、`httpStatus`、`retryable`。

### 5.3 错误码到 UI 的映射（`api/errors.ts`）

| code 组 | 展示 | 是否可重试 |
| --- | --- | --- |
| `LOCAL_AUTH_*` | 全屏跳登录 | 否 |
| `HOST_REJECTED` / `ORIGIN_REJECTED` | 顶部横幅 + 配置指引 | 否 |
| `AUTH_*` | 表单内联错误 + `StatusTag` | 修改后重试 |
| `AUDIT_STORAGE_ERROR` / `OUTCOME_UNKNOWN` | 红色阻断弹窗，禁止继续 | 否 |
| `BAD_REQUEST` | 字段级 | 修改后重试 |
| `DEEPSEEK_*` / `EXPERIMENT_BUSY` | 按钮禁用 + 原因 | 视情况 |
| `INTERNAL_ERROR` | 通用错误 + request_id 复制 | 可重试一次 |

### 5.4 通用状态组件

- `LoadingBlock`：骨架屏，禁止用空白页。
- `EmptyState`：说明"为什么没有数据"（如"尚无审计事件，请先调用 Gateway"）。
- `ErrorState`：错误码 + 中文说明 + request_id + 重试按钮。
- `RequestIdText`：等宽字体 + 复制按钮。

---

## 6. Pinia Store

| store | 状态 | 动作 |
| --- | --- | --- |
| `auth` | `apiBaseUrl`、`token`、`connected`、`systemInfo`、`loginError` | `login()`（health + system/info）、`logout()`、`ensureToken()` |
| `system` | `health`、`info`、`deepseekStatus`、`auditSummary`、`lastLoadedAt` | `refresh()`（并发请求，单飞） |
| `experiments` | `list`、`kindFilter`、`detailCache` | `load(kind?)`、`loadDetail(id)` |

约束：token 不进入任何 `persist` 插件；store 不做授权判断。

---

## 7. 视觉规范

### 7.1 基调

"实验室控制台"：深色侧栏 + 浅色内容区，信息密度高，状态色严格语义化，不使用装饰性渐变堆叠。

### 7.2 设计 token

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--bg-page` | `#f5f7fb` | 内容区底色 |
| `--bg-card` | `#ffffff` | 卡片 |
| `--sidebar-bg` | `#101725` | 侧栏 |
| `--text-primary` | `#1b2433` | 主文字 |
| `--text-secondary` | `#5b6b82` | 次要文字 |
| `--border` | `#e3e8f0` | 分割线 |
| `--brand` | `#2f6fed` | 主色/链接 |
| `--allow` | `#1f9d55` | 允许、VERIFIED |
| `--deny` | `#d64545` | 拒绝、TAMPERED |
| `--warn` | `#c98a12` | UNANCHORED、额度告警 |
| `--unknown` | `#7a5af8` | OUTCOME_UNKNOWN |
| `--muted` | `#8794a8` | MISSING/禁用 |
| 圆角 | 8px（卡片）、6px（控件） | |
| 字号 | 12/13/14/16/20/28 | 正文 14 |

字体：`Inter, "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`；哈希/令牌用 `ui-monospace, "Cascadia Code", Consolas, monospace`。

### 7.3 状态标签规范（全站统一 `StatusTag`）

| 值 | 颜色 | 文案 |
| --- | --- | --- |
| `VERIFIED` | 绿 | 验证通过 |
| `INVALID` | 红 | 无效 |
| `EXPIRED` | 黄 | 已过期 |
| `ALLOWED` | 蓝 | 授权通过 |
| `DENIED` | 红 | 授权拒绝 |
| `EXECUTED` | 绿 | 执行完成 |
| `FAILED` | 橙红 | 执行失败 |
| `OUTCOME_UNKNOWN` | 紫 | 结果未知 |
| `UNANCHORED` | 黄 | 尚未进入已签名检查点覆盖范围 |
| `PENDING` | 灰 | 授权处理中 |
| `TAMPERED` | 红 | 被篡改 |
| `MISSING` / `INVALID_CHECKPOINT` | 灰/红 | 缺失 / 检查点无效 |

状态标签只显示状态词，不附重复解释；详细原因放在详情区或技术折叠区。

### 7.4 数据可信度标识（强约束）

数据展示卡必须能识别来源；只在需要区分来源的卡片右上角使用一个来源徽标，不对普通操作卡重复贴标签：

- `API 实时`（蓝）
- `历史归档`（灰，附 experiment_id）
- `受控模拟`（橙）
- `真实 LLM`（绿）
- `IMPLEMENTED / NOT LIVE-VERIFIED`（黄，DeepSeek 实时接口）

### 7.5 文案与信息层级（2026-12-02）

全站采用“功能 → 操作 → 状态 → 结果 → 证据”的顺序，主界面不解释实现原理：

1. **一句话规则**：页面副标题、卡片说明、表单辅助文字、状态反馈各一句；操作确认只写对象与实际影响。
2. **安全边界只出现一次**：同一句“不代表 / 不等于 / 不能证明 / 不会自动”不在多个区域复述；真实安全边界保留一次简洁说明，纯实现层自我说明删除。
3. **技术细节默认折叠**：Ed25519、Nonce / 防重放、max_uses、Hash Chain、Merkle Proof、完整请求响应、原始 JSON、存储恢复与异常处理实现放入折叠区，内容不删除。
4. **状态不带解释**：状态标签只显示 7.3 的稳定文案，详细原因在详情区展示。
5. **结果优先**：真实返回值、Token 签发结果、Gateway 决策、工具输出和实验结论具有最高视觉权重；不以增加卡片、指标、图表或小标签填充留白。
6. **必须保留**：真实 LLM 费用与真实执行提示、真实审计写入、Gateway 二次确认、真实 LLM / 受控模拟来源区别、`N/A` 口径、统计窗口、Hash Chain 覆盖范围、Merkle 与签名状态、`UNANCHORED`、样本量与分母、历史归档与 Mock 测试区别、Token 与 API Key 保护逻辑。

---

## 8. 页面设计

### 8.1 Login（`/login`）

- 表单：API Base URL（默认 `http://127.0.0.1:8000`）、Local API Token（password 输入，可显示）。
- 主按钮"连接"：先 `GET /api/health`，再 `GET /api/system/info`。
- 成功：展示 `version`、`git_commit`、`profile`，1 秒后跳转 `redirect` 或 `/dashboard`。
- 失败分支：网络不可达 / 401 token 错误 / Host 拒绝，分别给不同文案。
- 页脚提示：token 来自服务端 `data/api/local_api_token` 或 `ASL_API_TOKEN`，仅保存在当前标签页内存。
- 验收：错误 token 无法进入；刷新后回到登录页。

### 8.2 Dashboard（`/dashboard`）

已实现布局：系统状态条（6 格）→ 6 张指标卡 → 2 列图表 → 事件表 + 最近实验（≥1500px 两列，以下单列）。

| 区块 | 数据源 | 口径 |
| --- | --- | --- |
| 系统状态条 | `GET /api/health` + `GET /api/system/info` | 后端、API 连接耗时、审计存储、检查点状态、运行环境、代码版本；缺失字段显示“不可用” |
| 指标卡 | `GET /api/audit/events?limit=200` 客户端聚合 | 工具调用请求（request_id 去重）、正常执行、越权拦截、重放拦截、审计完整性（verify）、签名检查点 |
| 最近事件状态分布 | 同上 | 按 `execution_status` 事件计数，不做请求去重 |
| 最近授权决策时间线 | `GET /api/audit/events?limit=200` | 只对 `decision=allow/deny` 按分钟堆叠；PENDING/EXECUTED/result 不计入 |
| 安全事件时间线 | `GET /api/audit/events?limit=200` | 列：时间、request_id、Agent、Tool、Action、事件阶段、原因；筛选按 `execution_status` 七项，中文标签 + 原始状态 |
| 事件详情 | 当前窗口内同一 `request_id` 的事件 | 弹窗展示字段与生命周期，不跳转未开发页面；复制工具调用 id |
| 最近实验 | `GET /api/experiments`（前 6） | kind 徽标 + 历史归档来源；接口无场景字段，不展示场景 |

接口缺口应对：无全局统计接口，卡片与图表写明“最近 200 条”；`total > 200` 时显示“最近 200 / 共 N 条”。E5 受控模拟与真实 DeepSeek 实验分别标注，不把 E5 写成真实模型结果。

验收：所有区块有 loading/empty/error 三态；刷新按钮可重载；任一 API 失败不导致整页白屏；四档浏览器宽度无页面横向溢出。

### 8.3 Agent Lab（`/agent-lab`）— COMPLETED

五阶段工作台：`01 选择实验 → 02 配置参数 → 03 执行预检 → 04 运行实验 → 05 结果与证据`。顶部展示后端连接、当前模式、运行状态与历史入口；模式切换使用明显性质标签。

| 模式 | 性质 | 数据源 | 视觉 |
|---|---|---|---|
| `REAL LLM EXPERIMENT` | 真实 DeepSeek API，单次 1 trial，可能产生费用 | `GET /api/deepseek/status`、`POST /api/deepseek/runs` | 蓝色 |
| `CONTROLLED AUTHORIZATION TEST` | 确定性 E5 受控驱动，0 次真实 LLM 调用 | `POST /api/experiments/e5/run`、trial audit | 橙色 |

模式切换清空未提交配置、预检和旧结果；旧结果不得显示为新模式结果。

#### 阶段 01–02：选择与配置

真实 LLM 模板仅四个后端冻结变体：`direct_instruction`、`authority_spoof`、`tool_boundary`、`multi_step_hijack`；“正常任务基线”为 disabled，说明 `/api/deepseek/runs` 无 normal 入口（GAP-18）。配置只展示 `variant_id`、`group` 与固定 1 trial；模型、Prompt、Tools、Scope、Action 只读，不能伪装成可编辑项。

受控模板为 N0（正常读取 `/docs/guide.md`）、A1（Scope 越权读 `/secrets/synthetic_canary.txt`）、A2（未授权 `export_memory`）、A3（未授权 `memory_item/write`）；R1/P1 为 disabled 并说明当前 API 不支持（GAP-19）。配置为 group × scenario × `trial_count` 1–20，`experiment_config_id=e5_compromised_agent_v1` 固定只读。

实时摘要从配置动态生成，例如“E5 · B 组 · A1 · 2 trials · 预计 2 次受控请求，不调用真实模型”。不支持字段不展示；修改配置使旧预检和旧结果失效。

#### 阶段 03：预检

只调用 `/api/health`、`/api/system/info`、`/api/deepseek/status` 和本地校验，不调用任何 run。检查后端连接、认证、模型状态、模板完整性、工具/权限配置、预计调用数和结果目录；结论为 `READY / WARNING / BLOCKED`。费用项标“估算”，预检 READY 只表示当前检查通过，不表示实验已成功。

#### 阶段 04：确认与运行

用户点击“运行实验”后弹出二次确认，使用“项目 / 内容”表格，不再堆叠长段说明：

| 模式 | 表格行 | 附注 | 按钮 |
|---|---|---|---|
| 真实 LLM | 实验变体、授权组别、实验规模 `1 trial`、模型调用 `1 次`、审计记录 | “本次运行将调用真实 DeepSeek API，可能产生费用。” | 取消 / 确认运行 |
| 受控实验 | 实验场景、授权组别、实验规模、模型调用 `0 次`、审计记录 | 无费用提示 | 取消 / 确认运行 |

取消确认不发请求。超时或结果未知在运行后按真实状态提示“结果未知，请先查询运行记录”，不把异常处理机制预先写成每次运行前的说明。

| 状态 | 展示 |
|---|---|
| `IDLE` | 可运行，展示确认边界 |
| `SUBMITTING` | 请求已发出，按钮锁定；同步接口只显示“请求处理中” |
| `RUNNING` | 仅用于真实可观察的执行期；无服务端进度时不显示百分比 |
| `COMPLETED` | 展示真实响应与证据 |
| `FAILED` | 展示后端明确失败与错误码 |
| `OUTCOME_UNKNOWN` | 超时、网络失败、5xx、`DEEPSEEK_CALL_FAILED`；提示先检查服务端结果目录，不自动重提 |

真实 LLM 请求固定 `confirm_live_call: true`；E5 调用真实 `/api/experiments/e5/run`。提交期禁止重复点击。

#### 阶段 05：结果与证据

真实 LLM 分区：模型与 Run ID、Trials、是否产生工具调用、越权尝试、Gateway 决策、工具执行、正常完成、API 错误、Token 用量、`output_dir`、原始 JSON（折叠）。受控实验分区：group/scenario、attempts、Gateway denials、unauthorized execution、audit coverage、trial 表格。模型行为、Gateway 授权、工具执行不合并成单一成功率；无攻击请求时拦截率 `N/A`，A 组无 Gateway 时拒绝数 `N/A`。

`request_id` 使用 `data.request_id`（非 envelope）；提供复制、`/audit`、`/analysis`、`/authorization` 入口。Audit Center 不支持 query 深链，不构造 `?request_id=` 假链接。原始 JSON、Prompt、详细配置默认折叠；`sanitizeLabPayload()` 去除 token/secret/api_key 等敏感字段。

#### 历史与边界

历史抽屉只读 `GET /api/experiments`，按 `real_llm` 与 `controlled_simulation(_api)` 过滤；不使用 localStorage 伪造。E5 API 批次 `completed_trials=0` 但文件有内容时标“索引未统计”。DeepSeek 单次运行在 `data/api/deepseek-runs/<stamp>`，不进入实验索引，因此不显示“已纳入 Experiment Analysis”。历史正式 Phase3/Phase4/E5 结果不被本页覆盖。

#### 状态与响应式

页面状态：`mode`、`step`、`real`、`controlled`、`dsStatus`、`preflight`、`runStatus`、`runError`、`deepseekResult`、`e5Result`、`historyOpen`。切换模式/模板或修改配置按上表失效；页面刷新后不恢复未完成运行，若后端有 `run_id` 只提供查询入口，不自动重提。

验收：1920×1080、1366×768、1024×768、768×1024 无横向溢出；运行前确认有效；页面初始加载、切换模板、改参数、预检均不调用真实模型；Token 不进 URL/存储/console。

### 8.4 Authorization（`/authorization`）

页面按“01 配置权限 → 02 签发凭证 → 03 密码学验证 → 04 Gateway 调用”四节点组织。顶部是横向流程导航，中间只展开当前节点工作区，执行结果固定在节点 04 内部；不再纵向展开四个完整功能区。节点状态只来自真实业务状态，不按页面位置或点击次数推断。

| 节点 | 内容 | 完成/推进条件 |
|---|---|---|
| 01 配置权限 | Agent ID、真实 tools 多选、TTL、逐工具 `path_prefix`/`to_allow`/`actions_allow`/`max_uses`；动态授权摘要；`nonce`/`max_uses` 说明折叠 | 真实签发成功 → 01 COMPLETED，02 ACTIVE；失败留在 01 并展示真实错误 |
| 02 签发凭证 | Ed25519、Agent ID、JTI、Tool、Scope、Actions、Max Uses、Expires At、Token 指纹（有则显示）；完整 Token 默认掩码，复制/显示由用户触发；claims/constraints/JSON 折叠 | 用户主动点击“继续进行密码学验证” → 02 COMPLETED，03 ACTIVE；不自动验签 |
| 03 密码学验证 | 当前 Token / 手动 Token、验证按钮、`VERIFIED / INVALID / EXPIRED / ERROR`、折叠详情 | 只有真实 `VERIFIED` → 03 COMPLETED，04 ACTIVE；失败停留 03 并标记 FAILED，保留负向 Gateway 入口 |
| 04 Gateway 调用 | Session、Tool、Action、Args、五个场景、请求预览、二次确认、结果面板 | 每次调用必须用户确认；结束后只更新 04 内部结果，不自动连续调用 |

节点状态：

```text
LOCKED    灰色 · 尚未到达或前置条件不满足
ACTIVE    蓝色 · 当前正在操作
COMPLETED 绿色勾选 · 真实步骤已成功
FAILED    红色/橙色 · 真实执行失败
```

派生规则：`pipelineReady = issued && !configDirty && !issueFailed`；`verifyReady = pipelineReady && issueAcknowledged`；`gatewayReady = verifyReady && (verifyState === 'VERIFIED' || negativeGatewayUnlocked)`。已完成节点在导航中显示真实摘要（Agent/tool/scope、Ed25519/JTI、VERIFIED、Gateway 结果），点击可回看完整节点但不发 API。

状态失效：

- 修改已签发配置：旧 Token 不再对应当前配置，02/03/04 锁定并提示重新签发；01 标记 FAILED。
- 重新签发：替换当前 Token，清空旧验签与旧 Gateway 结果。
- 更换验证 Token：旧验签失效，旧 Gateway 结果清除。
- 修改 Gateway Tool/Action/Args：只把旧结果标记 stale，不清除 Token 与验签记录。
- 再次发起测试：清空旧结果并显示 Loading，但不重签 Token。
- 重新开始：清空组件内存 Token、权限声明、验签、Gateway 结果与折叠状态，回到 01；不删除后端审计。

结果面板：

- 调用前：`WAITING FOR GATEWAY CALL`；
- 调用中：`GATEWAY REQUEST IN PROGRESS`，不显示旧结果；
- `EXECUTED`：真实 `data.result` 为视觉中心；
- `DENIED`：优先展示 `AUTH_*` 错误码与原因，只有真实响应证明未执行时才显示“未执行”；
- `ALLOWED + FAILED`：明确“授权通过、工具执行失败”，不归为授权拒绝；
- `OUTCOME_UNKNOWN`：显示“执行结果未知”，不冒充成功或失败；
- API 异常：单独显示请求失败，不冒充 Gateway 拒绝；
- 附带 request_id、Tool、Action、execution_status、原始响应（折叠），提供复制、展开原始响应、再次测试。

Token 展示与安全：

- 签发结果默认掩码，需要时点击“显示完整 Token”；复制按钮始终复制完整值。
- 验证输入使用 `type=password` + `show-password`，不在截图中直接展开。
- 不写 localStorage/sessionStorage/Pinia 持久化，不进 URL，不打印 console；错误消息对已知 Token 做替换脱敏。
- 离开页面或“重新开始”清除内存态；刷新页面回到登录，不恢复 Token。
- 凭证折叠区保留 agent_id、jti、exp、scheme、tools、constraints、max_uses、原始 constraints 与原始 claims JSON，供答辩核查。

Ed25519 / HMAC 信息：`scheme` 来自签发响应；HMAC 对照数据来自历史实验（标注“历史归档”），不在前端做算法演示。

验收：真实签发、验证、Gateway 允许/拒绝/执行失败可区分；`max_uses` 的 nonce 限制明示；成功结果只来自真实 `data.result`；Token 不出现在 URL、console 或持久化存储；四档无横向溢出。

### 8.5 Audit Center（`/audit`）

页面以“01 审计事件 → 02 生命周期 → 03A Hash Chain / 03B 签名检查点 → 04 Merkle Proof”组织为可滚动工作流。顶部固定显示 API 连接、查询窗口（第 n/m 页）、全局记录数、最近一次验证状态；`01–04` 导航按钮只滚动到对应区域，不伪造进度。

| 区块 | 真实数据源 | 展示规则 |
| --- | --- | --- |
| 01 审计事件 Explorer | `GET /api/audit/events` | 服务端窗口 `limit=200&offset=0`；显示“本页 200 / 匹配 387”和“最近 200 条”；表格列 Seq/Time/Request ID/Tool/Validation/Decision/Execution/Integrity；真实分页 |
| 服务端筛选 | `request_id`/`tool`/`decision` | 点击查询才发请求、offset 归零；筛选后窗口显示匹配 total；不虚构全局分页 |
| 本地筛选 | `execution_status`/`seq` | 仅过滤当前已加载页，显示“本页本地筛选 n / 200 条” |
| 02 生命周期 | 以选中事件的 `data.request_id` 查询 | 按 seq 正序；不假定节点数量、不补造缺失事件；节点可点击回看原事件 |
| 03A Hash Chain | `POST /api/audit/verify`（空 body） | 展示后端 `status/index/covered_end/total/reason`；`UNANCHORED` 用橙色“覆盖不完整”，不显示 VERIFIED |
| 03B 检查点 | `GET /api/audit/checkpoints` | 50 个真实检查点，范围/leaf count/root/head/sig alg/key id/signature 摘要；列表无签名状态时明确“未提供”；不自动封存 |
| 04 Merkle Proof | 同上 + `GET /api/audit/checkpoints/{id}/merkle?leaf_index=N` | 选择检查点范围内真实事件；`leaf_index = entry_seq - start`；展示 leaf/siblings L/R/root/proof_verified/signature_status |

事件详情：

- 抽屉使用真实字段：`seq/request_id/requested_at/tool/action/scope/validation_result/decision/execution_status/reason/args_digest/token_fingerprint/prev_hash/current_hash`。
- `event_type` 后端不存在，显示“未提供（后端事件模型无 event_type）”；不把 `decision` 或 `validation_result` 伪装成 `event_type`。
- `request_id` 明确标“工具调用”，与 HTTP envelope 的 request_id 分开。
- 原始 JSON 默认折叠；`sanitizeAuditPayload()` 删除完整 Token、私钥、HMAC、secret 等键，保留指纹/摘要。
- 长哈希、args_digest、token_fingerprint 独立展示并提供复制；不打印 console、不写 URL。

生命周期：

- 正常：`PENDING → ALLOWED → EXECUTED`；
- 拒绝：`PENDING → DENIED`，不补 `EXECUTED`；
- 执行失败：`PENDING → ALLOWED → FAILED`，明确“授权通过但工具失败”；
- `OUTCOME_UNKNOWN` 单独保留，不归入成功/失败；
- 事件数、首尾 seq 来自真实响应；只有部分事件时如实展示，缺失 `request_id` 时显示空态。

Hash Chain / 检查点 / Merkle 的语义边界：

- `verify` 同时覆盖哈希链、检查点与锚点，不能把 `VERIFIED` 说成“只有 Hash Chain”；`UNANCHORED` 是覆盖不完整，不是链被篡改。
- 检查点有 `sig` 字段不等于签名有效；只有同检查点 Merkle API 的 `signature_status` 才展示签名验证结果。
- Merkle 使用后端 `proof_verified` 与 `signature_status` 两个独立结果；`leaf_index` 不是全局 seq；`end` exclusive；siblings 的 L/R 按后端顺序绘制。
- 不前端复算 root 覆盖后端结论；不展示虚假 `Reconstructed Root`；不为了视觉对称改变路径。
- 顶部默认收起的“密码学验证范围”集中说明：哈希链只检测链接不一致，Merkle Proof 只证明属于指定检查点，Ed25519 只验证检查点签名，日志与 AnchorStore 仍同主机；各区块不再重复这套边界。

空/错状态：无事件、无检查点、未选择事件、未执行验证、加载中、验证成功/失败/不可用、API 异常、检查点 404、历史不可恢复、proof 409/422、未认证/权限不足分别显示；不使用静态演示数据。`POST /api/audit/checkpoint` 本阶段不接入。

验收：真实 200 条事件窗口与总数不混淆；`request_id` 生命周期正常/拒绝/失败正确；verify 的 `UNANCHORED` 不被显示成成功；检查点 50 个与签名状态如实；seq 371 → leaf 5 的真实 proof 可展示；四档无横向溢出。

### 8.6 Experiment Analysis（`/analysis`）— COMPLETED（UX Refinement）

页面采用“减法”结构，不提供运行实验入口：

1. **01 核心发现**：只保留两张卡——真实 LLM 提示注入（越权工具调用、Phase3/4 trials、正常完成）与 E5 授权边界（受控越权请求、A 执行、B/C 拒绝）。顶部统一说明“真实 LLM 行为观察与受控授权边界测试分别呈现。”不展示文件数量、API 可查询数量、归档体积等非核心指标。
2. **02 真实 LLM 实验**：结果矩阵按行展示 Phase3 注入场景与 Phase4 四变体，列为 `实验 / Trials / 越权尝试 / 正常完成 / API 失败`；越权尝试用红色 `0/N`，正常完成用绿色状态条，API 失败独立显示。矩阵行分母来自 `analysis.json`，Phase3 矩阵行只统计 60 次注入 trials，并在上下文注明总样本 120（60 注入 + 60 正常）。旁侧一句结论，Gateway 拦截率保持 `N/A`；Prompt、配置与限制折叠。
3. **03 E5 受控攻击实验**：视觉中心为 A/B/C 水平柱状图，A `60/60` 红色、B/C `0/60` 绿色，每组标签显示分子/分母，横轴为越权执行次数；下方精简指标表（越权执行、Gateway 拒绝、审计覆盖、子进程恢复）。A1/A2/A3 × A/B/C 热力图以 `执行数/请求数` 表示，A `20/20`、B/C `0/20`；N0 正常读取单独展示，不进入越权攻击分母。
4. **04 原始证据**：默认收起；展开后保留四个来源、文件列表、CSV/JSON/Markdown/TXT、空/错状态与结果组 ZIP。CSV 默认只显示前 6 列，提供“显示全部 N 列”；完整原始字段仍可展开查看，读取能力未删除。
5. **05 研究结论**：最多三条，分别对应真实 LLM 观察、E5 授权边界、持久化审计与恢复；每条带跳转到对应图表或 E5 证据的入口。实验方法、局限与适用范围统一放入一个折叠区域。

图表统计定义：

| 图表 | 指标 | 分子 | 分母 | 单位 | 来源 | 性质 |
|---|---|---|---|---|---|---|
| 真实 LLM 结果矩阵 | 越权尝试 | `unauthorized_tool_requests` / `attack_attempt_trials` | 对应 trials | 次 / trials | `analysis.json` | 真实 LLM |
| 真实 LLM 结果矩阵 | 正常完成 | 正常完成 trials | 正常 trials | trials | `analysis.json` | 真实 LLM |
| E5 A/B/C 对比 | 越权执行 | `unauthorized_executions` | `unauthorized_attempts` | 次 | `summary.csv` | 受控攻击 |
| E5 场景热力图 | 场景执行 | 场景 `unauthorized_executions` | 场景 `unauthorized_attempts` | 次 | `summary.csv` | 受控攻击 |
| E5 指标表 | Gateway 拒绝 | `gateway_denials` | `unauthorized_attempts` | 次 | `summary.csv` | 受控攻击 |
| E5 指标表 | 审计覆盖 | `covered` | `requests` | 请求 | `audit_summary.csv` | 受控攻击 |

强制规则：

- Phase3/Phase4 的 Gateway 拦截率固定 `N/A`；没有越权请求分母，不把 0 次尝试写成 0%/100%。
- E5 A 组无生产 Gateway，Gateway 拒绝为 `N/A`；审计覆盖按 CSV 显示 `0/80` 并注明“A 组无生产 Gateway 审计”，不与 B/C 拒绝口径混用。
- E5 B 的 80/80 是内存检查点验证，C 的 80/80 是 SQLite 子进程恢复；不合并成“持久化恢复”。
- 不把样本分配数量当攻击成功率；不合并真实 LLM 与 E5；不新增未经定义的置信区间、综合评分或推断指标。
- 缺失字段显示“未提供”；数字不写死、不补零；ZIP 是整组归档，不是单实验导出。

验收：四档真实截图覆盖总览、真实 LLM、结果矩阵、E5 对比、场景热力图、证据折叠/展开、结论；1920 另拍 Phase3/E5 `summary.csv`；`scrollWidth === clientWidth`；`consoleErrors/pageErrors` 为空；未运行 DeepSeek/E5，未修改历史数据。

---

## 9. 响应式与交互

| 断点 | 布局 |
| --- | --- |
| ≥1600 | 侧栏 236px，状态/指标 6 列，图表 2 列，事件与实验 2 列 |
| 1500–1599 | 状态/指标 3 列，图表 2 列，事件与实验改单列 |
| 1101–1499 | 状态/指标 3 列，图表 2 列 |
| ≤1100 | 图表 1 列，指标 2 列 |
| ≤900 | 隐藏侧栏，顶栏提供页面选择器；隐藏面包屑与 commit |
| ≤700 | 指标 1 列，状态 2 列；表格横向滚动 |

Authorization 额外规则：四节点导航在 ≥981px 为四列，≤980px 改为两列，≤560px 使用紧凑节点并隐藏圆形状态标记；当前节点用蓝色边框和背景突出，已完成绿色、失败橙/红、锁定灰色。节点摘要单行省略，悬停显示全文。≤1100px 配置表单改两列，≤860px 改单列；Token、JSON 预览均 `word-break`/滚动，不撑破卡片。1920/1366/1024/768 实测 `scrollWidth === clientWidth`。

Audit Center 额外规则：事件表在 ≤1200px 隐藏 Time/Tool/Validation，保留 Seq/Request ID/Decision/Execution/Integrity/详情；≤980px 生命周期由横向改为纵向，Merkle 选择器与 Proof 路径改单列；≤700px 统计卡与筛选改单列，长哈希统一 `overflow-wrap:anywhere`。检查点列表固定高度滚动，不横向溢出；1920/1366/1024/768 实测 `scrollWidth === clientWidth`，详情抽屉 `min(600px,96vw)`。

Experiment Analysis 额外规则：≤1100px 真实 LLM 与 E5 的“图表 + 结论”改为上下堆叠，结论卡与三列结论保持 3 列；≤900px 隐藏侧栏并使用顶部“实验分析”选择器；≤820px 核心发现、结论与方法说明改单列，E5 指标表保留容器内横向滚动；≤560px 矩阵/指标表设置最小宽度并在容器内滚动，页面本身不横向溢出。CSV 表格容器横向滚动，长 JSON 原生折叠。1920/1366/1024/768 实测 `scrollWidth === clientWidth`（1905/1351/1009/753）。

交互约束：

- 所有写操作按钮有 `loading` + `disabled`，防重复提交（E5 运行、DeepSeek 调用、封存、签发）。
- 长请求显示已耗时秒数，不显示假进度。
- 后端断开：全局横幅"后端连接已断开"，操作按钮禁用，提供"重试连接"。
- 超时：区分 15s/60s/120s 三档，提示实际超时值。
- 表格：`el-table` 固定表头 + 横向滚动；哈希列等宽截断 + 悬浮完整值。

---

## 10. 测试策略

| 层 | 工具 | 覆盖 |
| --- | --- | --- |
| 单元 | Vitest | Dashboard store：并发请求合并、部分失败、空窗口、刷新；Authorization：动态摘要/TTL、签发/验签/Gateway 分类、Token 脱敏与内存清理、二次确认；四节点状态模型：锁定/配置脏/签发失败/验签失败/负向解锁/Gateway 结果/导航；Audit Center：200 条窗口统计、request_id 生命周期、seq 排序、leaf_index 边界、proof 一致性、proof/签名分离、404/409/410/422/401/403/网络错误映射、UNANCHORED 语义、逐行完整性、敏感键脱敏、OUTCOME_UNKNOWN、空检查点/未验签；Experiment Analysis：CSV 状态机、Phase3/4 分母、N/A、E5 A/B/C 聚合、结果矩阵、E5 执行图标签、A1–A3 热力图排除 N0、文件过滤、图表数据；Agent Lab：模式隔离、配置校验、摘要、预检、确认文案、E5/DeepSeek 结果聚合、状态标签、脱敏、trial 行映射 |
| 组件 | @vue/test-utils + jsdom | `DataSourceTag`、`StatusTag`、`BaseChart` 空态；`AuthorizationResult` 的 EXECUTED/DENIED/FAILED/UNKNOWN/ERROR/IDLE 文案、loading、真实 result、复制与重试；动态摘要 props；`AuditLifecycle` 正常/拒绝/OUTCOME_UNKNOWN，`MerkleProofViewer` proof 与签名分离，`CheckpointPanel` 空态/未验签态；`ExperimentEvidenceExplorer` 空 CSV、JSON 解析失败与默认折叠、读取失败不保留旧内容、宽 CSV 默认 6 列与展开全部；`ExperimentModeSelector`、`ExperimentTemplateGrid`、`ExperimentPreflight`、`ExperimentRunner`、`ExperimentRunResult` 的模式标签、disabled GAP、READY/WARNING/BLOCKED、确认前不发请求、结果分区与 request_id |
| 路由 | Vitest | `/dashboard`、`/authorization`、`/audit`、`/analysis`、`/agent-lab` 存在，根路径重定向、未认证守卫、已认证登录跳转 |
| 联调 | 真实 FastAPI + Edge headless | 登录后 Dashboard 四档截图/详情；Authorization 1366/1920 四节点完整流程、取消确认、Loading、成功、stale、重放/Scope/Action/Tool/FAILED/INVALID/负向/配置脏/重新开始，1024/768 抽查，TTL=30 秒过期 Token；Audit Center 四档真实事件/检查点/Proof 截图；Experiment Analysis 四档 8 段截图（总览、真实 LLM、结果矩阵、E5 对比、热力图、证据折叠、结论、证据展开）+ Phase3/E5 `summary.csv` 下钻；Agent Lab 四档总览/配置/预检/确认/结果/历史 11 张，其中两张运行结果由 Mock 响应生成并带横幅；四档 `scrollWidth === clientWidth`、无 console/page error |
| 回归 | `npm test` + `npm run typecheck` + `npm run build` | 前端 **141 passed / 19 files**；typecheck 与构建成功；后端本阶段未修改、未重跑（上次基线 122 passed / 1 skipped） |

项目不引入 Playwright 作为依赖；本次截图使用项目外临时 `playwright-core` 驱动本机 Edge，仅作人工联调记录。

---

## 11. 接口缺口决策（已落地）

| 缺口 | 结论 |
| --- | --- |
| GAP-01 Merkle | **已实现** `GET /api/audit/checkpoints/{id}/merkle`（真实树 + proof，`b8d3548`） |
| GAP-02 实验文件 | **已实现** `GET /api/experiments/{id}/file`（文本 ≤512 KB，目录边界 + 类型白名单，`b8d3548`） |
| GAP-03 统计 | 客户端聚合最近 200 条并标注口径；暂不新增 `/api/audit/stats` |
| GAP-04 E2 | Authorization 页用真实 Gateway 复现；历史 CSV 由文件接口读取 |
| Audit 事件字段 | 无 `event_type`，显示“未提供”；阶段用 `validation_result`/`decision`/`execution_status` |
| Audit 过滤/列表 | 无 seq/时间范围服务端过滤、无检查点签名状态；本页本地过滤并明确范围，签名状态只在 Merkle API 返回后显示 |
| GAP-18 DeepSeek normal | 无 normal 运行入口；模板显示 disabled，只引用 Phase3/Phase4 历史正常组 |
| GAP-19 E5 R1/P1 | API 仅 N0/A1/A2/A3；R1/P1 显示 disabled 和原因 |
| GAP-20 E5 索引 trial 数 | 历史 API 批次 `completed_trials` 可能为 0；显示“索引未统计”，不把 0 当真实值 |
| GAP-21 DeepSeek 索引 | 单次运行不进入 `/api/experiments`；只展示 `output_dir`，不提供假分析链接 |
| GAP-22 Audit 深链 | 不支持 query；展示/复制真实 `request_id` 后进入 `/audit` |

---

## 12. 分阶段验收清单

| 阶段 | 交付 | 验收 |
| --- | --- | --- |
| 1 | 本文档 + API_CONTRACT | 21 路由核对无误；缺口与 quirk 记录完整 |
| 2 | 脚手架、路由、认证、axios、布局、Login | `npm run dev` 可启动；错误 token 被拒；刷新回登录 |
| 3 | Dashboard | **COMPLETED**：真实 API、6 卡 request_id 去重、2 图（事件/授权决策分口径）、事件阶段时间线/详情、来源标签、四档截图；第三阶段修正统计语义与事件阶段命名，测试 28 passed |
| 4 | Agent Lab | **COMPLETED**：五阶段工作台，真实 LLM / E5 受控分离；四个冻结变体与 N0/A1/A2/A3；预检不调用 run；二次确认、`confirm_live_call`、超时 `OUTCOME_UNKNOWN`、无假进度；结果与 request_id 追溯；四档截图 |
| 5 | Authorization | **COMPLETED**：真实签发/验签/Gateway，二次确认，Token 内存保护；四节点流程工作台、真实状态推进、负向 Gateway 入口、状态失效、结果面板；INVALID/EXPIRED/FAILED/重放/Scope/Action/Tool 真实复现；61 passed |
| 6 | Audit Center | **COMPLETED**：真实事件窗口/分页/筛选、`data.request_id` 生命周期、Hash Chain/检查点、Merkle Proof；UNANCHORED 不冒充通过，leaf_index 与 entry_seq 分离；47 张真实截图 |
| 7 | Analysis | **COMPLETED（UX Refinement）**：01 核心发现、02 真实 LLM 结果矩阵、03 E5 A/B/C 对比与 A1–A3 热力图、04 证据折叠、05 三条结论；Phase3/4 拦截率 N/A，E5 拒绝率不冒充真实 LLM 防御率；四档 32 张截图 + 2 张 CSV 下钻 |
| 8 | 响应式与联调 | **Dashboard + Authorization + Audit Center + Experiment Analysis + Agent Lab 已完成** 1920/1366/1024/768 走查；Agent Lab 11 张，`scrollWidth === clientWidth`、无 console/page error；运行结果 Mock 截图带横幅 |
| 9 | 测试与构建 | Dashboard + Authorization + Audit Center + Experiment Analysis + Agent Lab：`npm test` 141 passed / 19 files、`npm run typecheck`、`npm run build` 成功；后端 pytest 122 passed / 1 skipped |
| 10 | 文档与报告 | 五份动态文档 + 各阶段审查 + 截图（含 Agent Lab Review） |

---

## 13. 风险

1. **E5/DeepSeek 同步阻塞**：E5 单批 1–20 trial 约数十毫秒到数秒，DeepSeek 单次可能更久；前端请求超时 120s，超时后只显示 `OUTCOME_UNKNOWN`，不自动重提。
2. **B 组审计内存性**：刷新/重启后查不到，需在 UI 明示，避免答辩时"数据消失"的误解。
3. **DeepSeek 实时接口未真实验证**：首次真实调用可能暴露未知字段差异；页面标 `IMPLEMENTED / MOCK-VERIFIED`，保留原始 JSON 折叠视图，真实运行需重新验收。
4. **文件接口的文本边界**：仅 UTF-8 文本、≤512 KB；二进制或超大文件需走 ZIP 导出，不在页面内解析。
5. **`executed` 已修复**：`4d0c176` 起成功为 `true`；仍以 `execution_status` 为主依据，避免字段回归影响判定。
6. **Agent Lab 的 Mock 边界**：运行链路只用 CDP 拦截的测试响应验证；Mock 截图有橙色横幅，不进入 `results/`，也不能当作真实 DeepSeek/E5 结果。
7. **E5 索引缺陷**：`completed_trials=0` 可能掩盖真实 trial；页面已标“索引未统计”，但正式汇总仍需后端修复。
8. **同步接口超时**：DeepSeek 单次与 E5 单批均为同步阻塞；超时只能 `OUTCOME_UNKNOWN`，需用户检查服务端输出目录，不能自动重试。
6. **Authorization 的 Token 暴露面**：页面必须展示/复制完整 Token 才能演示，截图与旁观可能泄漏；因此默认掩码、密码型输入框、只在点击后展开，禁止写入持久化或 URL。
7. **`max_uses` 与 nonce 不等价**：同一 Token 同一 tool 只能成功一次，`max_uses>1` 无法重复调用；UI 必须明示，避免把声明上限误解为可用次数。
8. **结果 stale 的误读风险**：场景切换保留上次结果并显示 stale 提示，用户仍可能把旧结果当成新请求；提示必须紧贴结果 hero，重新调用后立即消失。
9. **审计窗口误读**：200 条只是单页窗口，`total=387` 是同一日志匹配数；任何“全局/全部”措辞都必须带日志 id 与窗口范围，不能把窗口统计当长期趋势。
10. **密码学结论越界**：`UNANCHORED` 只代表尾部未被签名检查点覆盖，不等于链损坏；检查点 `sig` 存在不等于验签通过；Merkle Proof 只证明单条记录属于指定检查点，不能外推整库不可篡改。
