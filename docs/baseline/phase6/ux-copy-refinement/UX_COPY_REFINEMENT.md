# Phase6 全站 UX Copy Refinement

- 日期：2026-12-02
- 范围：Dashboard、Authorization、Audit Center、Experiment Analysis、Agent Lab、连接验证与全站布局
- 基线提交：`2c8637e feat(frontend): implement phase6 agent lab`
- 原则：只改用户可见文案、信息层级与必要样式；不改后端、密码学逻辑、授权规则、实验数据、统计口径、API 请求语义或二次确认机制

## 1. 目标

本轮不是功能重构，也不新增页面能力。目标是让每个页面先回答三件事：

1. 这个页面在做什么；
2. 用户现在能执行什么操作；
3. 当前真实状态、返回结果与关键数字是什么。

技术原理、密码学细节与实现说明保留，但默认收进折叠区。真实安全边界、研究限制、原始证据和异常状态不能因减负而消失。

## 2. 全站文案规则

1. 页面副标题一句话；卡片说明一句话；表单辅助文字只写必要规则；状态反馈简短明确。
2. 同一安全边界只在对应步骤说明一次，删除跨区域复述。
3. 纯实现层的“不会自动 / 不会生成 / 不会泄漏 / 不会覆盖”等自我说明删除；涉及真实副作用或研究结论的否定句保留一次。
4. Ed25519、Nonce、max_uses、Hash Chain、Merkle Proof、完整请求响应、原始 JSON、存储恢复和异常处理实现默认折叠。
5. 状态标签只显示稳定状态词，不在每个标签后追加解释；详情区展示原因。统一为 `VERIFIED 验证通过`、`INVALID 无效`、`EXPIRED 已过期`、`ALLOWED 授权通过`、`DENIED 授权拒绝`、`EXECUTED 执行完成`、`FAILED 执行失败`、`OUTCOME_UNKNOWN 结果未知`、`UNANCHORED 尚未进入已签名检查点覆盖范围`。
6. 不增加卡片、指标、图表、大面积说明面板或装饰性小标签，用留白和层级替代文字堆叠。

## 3. 文案清单与处置

| 页面 / 区域 | 原有问题 | 处置 | 结果 |
|---|---|---|---|
| Dashboard 指标卡 | 六张卡分别重复“请求口径 / 执行口径 / 拒绝口径” | 合并 | 指标区下方保留一句统计口径 |
| Dashboard 图表与列表 | 图表、最近实验、审计详情各有重复说明 | 精简 | 各保留一句来源或范围说明 |
| 连接验证 | “第二阶段 / 不是最终 Dashboard / 第三阶段会……”已过时 | 删除 | 改为确认会话、后端与实验环境可用 |
| Authorization 安全说明 | Token 内存保存、验签与 Gateway 区别在多处出现 | 合并 | 每个边界只在对应节点出现一次 |
| Authorization 确认框 | 长 lead、重复 warning 与实现说明 | 删除 / 精简 | 只保留对象、参数与一句授权口径 |
| Audit Center 哈希区域 | 每个 hash 字段旁重复原理，多处声明“不能证明绝对不可篡改” | 合并 / 折叠 | 新增默认收起的“密码学验证范围” |
| Audit Center 事件详情 | 重复解释 request_id 与 hash | 删除 | 保留真实字段与生命周期 |
| Experiment Analysis 图表 | 每图重复分母、颜色、Phase3 方法说明 | 删除 / 折叠 | 保留来源标签、N/A、分母与方法折叠区 |
| Agent Lab 顶部 | 四个口号式 badge，页脚重复“必须确认 / 超时不重试” | 删除 | 首屏直接呈现模式与五阶段 |
| Agent Lab 各阶段 | 每个步骤重复功能介绍、提交和重试规则 | 精简 | 阶段只保留当前操作所需信息 |
| Agent Lab Runner | 长段安全说明与再次列出的确认信息 | 删除 / 合并 | 确认信息只在确认框表格中出现 |
| 全站侧栏 | “第七阶段”等编号与页面顺序歧义 | 统一 | 页脚改为“Phase6 · 安全工作台” |

## 4. 页面结果

### 4.1 Dashboard

- 副标题收为“实时查看系统状态、授权决策与最近审计事件”，后接真实统计窗口。
- 六张指标卡删除各自口径解释，统一保留：“请求按 request_id 去重；越权拦截只统计 scope / action 拒绝，重放单独计数。”
- 图表说明、最近实验来源与审计详情说明各一句；核心指标和最近安全事件仍是视觉中心。

### 4.2 Authorization

- 四节点流程、配置摘要、Token 签发、验签状态、Gateway 决策与工具真实输出保持不变。
- 验签边界统一为：“验签只校验签名与有效期；工具调用是否获准，由 Gateway 判断。”
- Token 内存说明只在签发成功处保留一次；修改配置导致 Token 失效时提示“当前 Token 已失效，请重新签发”。
- Gateway 确认框只展示 Tool / Action / Session / Token、Args 与一句授权口径，二次确认保留。

### 4.3 Audit Center

- 新增默认收起的“密码学验证范围”，集中说明：
  - Hash Chain 只检测链接不一致；
  - Merkle Proof 只证明事件属于指定检查点；
  - Ed25519 只验证检查点签名；
  - 日志与 AnchorStore 仍同主机，不构成外部不可篡改证明。
- 删除事件详情、Hash Chain、检查点与 Merkle 区域的重复原理说明。
- 保留真实 `request_id` 生命周期、`UNANCHORED` 覆盖边界、proof 与 signature 分离、检查点异常状态及原始 JSON。

### 4.4 Experiment Analysis

- 保留三组核心可视化：真实 LLM 结果矩阵、E5 A/B/C 越权执行对比、E5 A1/A2/A3 场景热力图；未新增图表。
- 页面顶部统一：“真实 LLM 行为观察与受控授权边界测试分别呈现。”
- 删除图表下重复分母、颜色和方法说明；E5 表注压缩为“A 组无 Gateway 审计；B 为内存检查点，C 为 SQLite 恢复。”
- 保留 `Gateway 拦截率 N/A`、样本量和分母、两种来源标签、三条结论及方法折叠区。

### 4.5 Agent Lab

- 保留五阶段：选择实验 → 配置参数 → 执行预检 → 运行实验 → 结果与证据。
- 删除四个 hero badge、页脚重复声明、Runner 口号式 safe-note 和每个状态下的实现说明。
- `runConfirmation()` 返回 `{ title, rows, note? }`，确认框用“项目 / 内容”表格：

| 模式 | 表格行 | 附注 |
|---|---|---|
| 真实 LLM | 实验变体、授权组别、实验规模 `1 trial`、模型调用 `1 次`、审计记录 | 本次运行将调用真实 DeepSeek API，可能产生费用。 |
| 受控实验 | 实验场景、授权组别、实验规模、模型调用 `0 次`、审计记录 | 无费用提示 |

- 按钮保持“取消 / 确认运行”；取消不发请求；二次确认机制不变。
- 结果区删除重复指标解释，只保留必要口径：真实 LLM 的拦截率分母与 A 组 `N/A`；受控实验的 A 组拒绝与审计覆盖 `N/A`。
- 真实 LLM 与 Mock API 测试响应继续区分；结果文件不进入正式实验索引或正式 E5 归档的说明保留。

## 5. 保留的关键信息

- 真实 LLM 调用可能产生费用；会真实执行工具动作；会写入真实 Gateway 审计记录。
- Gateway 操作必须二次确认；取消不发送请求。
- 真实 LLM 与受控模拟的来源区别；历史归档与 Mock API 测试数据区别。
- Gateway 拦截率 `N/A`、统计窗口、样本量与分母。
- Hash Chain 验证范围、Merkle Proof 与签名验证状态分离、`UNANCHORED` 异常状态。
- Token 仅内存保存与 API Key 保护逻辑；Token 默认掩码。
- 原始 JSON、Prompt、完整配置、trial 明细与证据入口不删除，只默认折叠。

## 6. 自动化验证

```text
cd frontend
npm test -- --run
npm run typecheck
npm run build
```

结果：

- `npm test -- --run`：141 passed / 19 files
- `npm run typecheck`：通过
- `npm run build`：成功
- 测试修正仅更新旧长文案断言，未删除测试或降低覆盖。

构建体积：

| 产物 | JS | CSS |
|---|---|---|
| AgentLabView | 47.59 KB | 27.63 KB |
| AuthorizationView | 47.10 KB | 28.01 KB |
| AuditCenterView | 42.62 KB | 36.83 KB |
| ExperimentAnalysisView | 27.30 KB | 21.15 KB |
| index | 70.36 KB | — |
| Element Plus | 410.95 KB | — |
| ECharts | 492.56 KB | — |

## 7. 真实浏览器验收

环境：真实 FastAPI `127.0.0.1:8000`、Vite `127.0.0.1:5173`、Edge CDP `9222`。登录 Token 从 `data/api/local_api_token` 读取，未写入截图、URL、localStorage、sessionStorage 或 DOM。

| 页面 | 1920×1080 | 1366×768 | 1024×768 | 768×1024 |
|---|---|---|---|---|
| Dashboard | 1905 / 1905 | 1351 / 1351 | 1009 / 1009 | 753 / 753 |
| Authorization | 1920 / 1920 | 1351 / 1351 | 1009 / 1009 | 753 / 753 |
| Audit Center | 1905 / 1905 | 1351 / 1351 | 1009 / 1009 | 753 / 753 |
| Experiment Analysis | 1905 / 1905 | 1351 / 1351 | 1009 / 1009 | 753 / 753 |
| Agent Lab | 1920 / 1920 | 1351 / 1351 | 1009 / 1009 | 753 / 753 |

数值为 `scrollWidth / clientWidth`，五页四档全部相等，无横向溢出。

其他检查：

- `consoleErrors=[]`；
- `urlHasSecret=false`；
- `localStorageKeys=[]`、`sessionStorageKeys=[]`；
- `domHasSecret=false`；
- 确认框真实 LLM：实验变体、授权组别、实验规模、模型调用、审计记录、费用提示均存在，旧防御性长句不存在；
- 确认框受控实验：实验场景、授权组别、实验规模、模型调用、审计记录均存在，旧防御性长句不存在；
- 两种确认框均点击取消，未发送 run。

## 8. 截图索引

位于本目录：

- `1920x1080-dashboard.png`
- `1920x1080-authorization.png`
- `1920x1080-audit-center.png`
- `1920x1080-experiment-analysis.png`
- `1920x1080-agent-lab.png`
- `1920x1080-agent-lab-confirm.png`
- `1920x1080-agent-lab-controlled-confirm.png`
- `1366x768-dashboard.png`
- `1024x768-audit-center.png`
- `768x1024-agent-lab.png`
- `capture-summary.json`

## 9. 设计决策与边界

- 确认框由长文本列表改为表格属于页面呈现调整，不改变确认语义、按钮、安全边界或 API 契约，因此本轮不新增 `TECHNICAL_DECISIONS.md` 条目。
- 未新增图表、卡片、指标或依赖；未修改后端、`results/`、SQLite、密钥、审计数据库或历史实验记录。
- 未执行真实 DeepSeek 调用或 E5 run；确认框截图来自真实页面的运行确认步骤，取消后未产生运行记录。

## 10. 未解决问题

- 本轮不修复后端实验索引 GAP：E5 API 批次 `completed_trials=0`、DeepSeek 单次运行不进入 `/api/experiments`、Audit Center 无 `?request_id=` 深链。
- 文案减负后仍保留必要的技术小字（如统计窗口、来源标签与折叠区入口）；后续如继续优化，应优先减少重复数据入口，而不是继续缩小字号。
