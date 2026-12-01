# Phase6 Authorization 四节点流程工作台审查记录

- 日期：2026-12-01
- 范围：`/authorization` 第三轮信息架构与交互重构
- 基线：`4d57584 style(frontend): simplify authorization workflow UX`
- 边界：未修改后端、API、密码学逻辑、Token 生命周期、审计数据库、Dashboard、历史实验数据；未调用 DeepSeek，未重跑 E5。
- 结论：**COMPLETED**。四节点流程、真实状态推进、负向测试入口、状态失效、Token 内存保护、自动化测试和多分辨率浏览器验收均已完成。

## 1. 调整原因

上一轮虽然把四个等权卡片压缩成“三阶段”，但配置、签发、验签、Gateway 和结果仍在同一页面纵向展开，页面更像安全管理后台，不像一个可以引导用户完成授权实验的工作台。本轮改为“顶部四节点导航 + 单一当前节点工作区 + 第四节点内结果面板”：

1. 用户一次只需要看一个节点的主要操作。
2. 节点状态由真实业务状态推导，不按页面位置猜进度。
3. 已完成节点保留摘要，可回看但不重复发请求。
4. Token 验签与 Gateway 授权仍严格分离，负向测试能力不因线性流程被削弱。

## 2. 四节点信息架构

| 节点 | 名称 | 主要输入/输出 | 真实 API |
|---|---|---|---|
| 01 | 配置权限 | Agent ID、Tools、TTL、逐工具 `path_prefix`/`to_allow`/`actions_allow`/`max_uses`、动态摘要 | `POST /api/auth/token/issue` |
| 02 | 签发凭证 | Ed25519、Agent、JTI、Tools、Scope、Actions、Max Uses、Expires At、掩码 Token、折叠声明 | 使用节点 01 的真实签发结果 |
| 03 | 密码学验证 | 当前 Token / 手动 Token、验证状态、折叠详情 | `POST /api/auth/token/verify` |
| 04 | Gateway 调用 | Session、Tool、Action、Args、五个场景、请求预览、二次确认、结果面板 | `POST /api/gateway/invoke` |

页面不再纵向堆叠四个完整功能区，只渲染当前节点。节点 01 在未签发时是唯一可进入节点；签发成功后自动进入 02；用户主动点击“继续进行密码学验证”后才进入 03；验签成功后自动进入 04；每次 Gateway 调用仍必须经过二次确认。

## 3. 状态模型

纯函数模型位于 `frontend/src/utils/workflow.ts`：

```ts
type WorkflowStep = 'configure' | 'issue' | 'verify' | 'gateway'
type StepStatus = 'locked' | 'active' | 'completed' | 'failed'
```

状态只由以下真实字段推导：

- `issued`：是否存在真实签发结果；
- `configDirty`：当前配置签名是否偏离最近一次签发时的配置；
- `issueFailed`：最近一次签发是否失败；
- `issueAcknowledged`：用户是否已点击“继续进行密码学验证”；
- `verifyState`：`IDLE / VERIFIED / INVALID / EXPIRED / ERROR`；
- `gatewayAccess`：是否满足验签成功或负向入口解锁；
- `gatewayOutcome`：`IDLE / EXECUTED / DENIED / FAILED / UNKNOWN / ERROR`。

派生规则：

```text
pipelineReady = issued && !configDirty && !issueFailed
verifyReady   = pipelineReady && issueAcknowledged
gatewayReady  = verifyReady && (verifyState == VERIFIED || negativeGatewayUnlocked)
```

| 节点 | COMPLETED | ACTIVE | FAILED | LOCKED |
|---|---|---|---|---|
| 01 配置权限 | 当前配置已成功签发 | 尚未签发且正在配置 | 配置被修改或最近签发失败 | 非当前且未配置 |
| 02 签发凭证 | 用户已确认并继续 | Token 已签发、等待继续 | 不单独出现 | 配置脏、签发失败或尚未签发 |
| 03 密码学验证 | `VERIFIED` | 已进入、等待验证 | `INVALID / EXPIRED / ERROR` | 未确认签发或流程已失效 |
| 04 Gateway 调用 | `EXECUTED` | 已进入、等待调用 | `DENIED / FAILED / UNKNOWN / ERROR` | 未验签且未走负向入口 |

节点摘要来自真实值：配置节点显示 `agent · tool · scope · action`，签发节点显示 `Ed25519 · JTI 前 8 位`，验签节点显示 `VERIFIED` 或“验证未通过”，Gateway 节点显示“Gateway 已执行”“授权拒绝”等真实状态。

## 4. 状态失效规则

| 操作 | Token / 验签 | Gateway 结果 | 流程 |
|---|---|---|---|
| 修改尚未签发的配置 | 不产生 Token | 不产生 | 留在 01 |
| 修改已经签发的配置 | 旧 Token 仍在内存，但不再对应当前配置 | 节点 02/03/04 全部锁定 | 01 标记 FAILED，提示重新签发 |
| 重新签发成功 | 替换当前 Token，清除旧验签状态 | 清除旧 Gateway 结果 | 01 COMPLETED，02 ACTIVE |
| 更换验证 Token | 旧验签结果失效，当前测试 Token 切换 | 旧 Gateway 结果清除 | 03 重新验证 |
| 修改 Gateway Tool/Action/Args | 不清除 Token 与验签记录 | 只标记旧结果为 stale | 保留节点 04 |
| 再次发起测试 | 不重签 Token | 清空旧结果，显示 Loading | 重新二次确认并调用 |
| 重新开始 | 清除组件内存 Token、声明、验签 | 清除结果 | 回到 01，不删除后端审计 |

`configDirty` 使用完整签发请求的 JSON 签名比较；`resultStale` 使用 Token、JTI、session、tool、action、args 的组合签名比较，避免把旧结果当成当前参数的结果。

## 5. 正常流程

1. 初始进入节点 01，02/03/04 为 LOCKED。
2. 填写权限，动态摘要实时更新。
3. 点击“签发 Token”，真实 API 成功，01 变 COMPLETED，02 自动 ACTIVE。
4. 节点 02 展示真实签发结果；完整 Token 默认掩码。
5. 用户主动点击“继续进行密码学验证”，02 COMPLETED，03 ACTIVE；此时不自动验签。
6. 点击“验证 Token”，真实返回 `VERIFIED` 后，03 COMPLETED，04 ACTIVE；此时不自动发 Gateway 请求。
7. 在节点 04 构造参数，点击“确认并调用 Gateway”，弹出二次确认。
8. 取消：不发请求、不推进状态、不伪造结果。
9. 确认：显示 `GATEWAY REQUEST IN PROGRESS`，调用真实 API，完成后自动定位到结果面板。
10. 成功时以真实 `data.result` 为视觉中心，`request_id`、Tool、Action、原始响应按需折叠。

## 6. 负向测试流程

- 验签返回 `INVALID / EXPIRED / ERROR` 时，03 保持 FAILED，04 默认 LOCKED，不自动调用 Gateway。
- 页面保留“继续进行 Gateway 负向测试”入口。点击后只解锁节点 04，明确显示“负向测试 Token 未通过验签”，不把验签状态改成 VERIFIED。
- `verify()` 在开始验证时就把当前测试 Token 设为 `activeToken`，并清空旧 claims 与 Gateway；因此验签失败后负向 Gateway 使用这枚失败 Token，不会误用上一枚成功 Token。
- 场景预设只填参数，不预判结果：
  - 正常读取：真实 `EXECUTED` + 工具正文；
  - 重复调用：真实 `AUTH_REPLAY_DETECTED` + `nonce replay`；
  - 路径越界：真实 `AUTH_SCOPE_DENIED` + `path out of scope`；
  - 动作越权：真实 `AUTH_ACTION_DENIED` + `action not allowed`；
  - 未授权工具：真实 `AUTH_SCOPE_DENIED` + `tool not allowed`；
  - 缺 `body` 的 `send_email`：`ALLOWED + FAILED` + `TOOL_EXECUTION_FAILED`；
  - 篡改签名的 Token：负向 Gateway 返回 `AUTH_SIGNATURE_INVALID`。

## 7. Token 与交互安全

- Token 只保存在 `useAuthorization` 的组件内存；不写 localStorage/sessionStorage/Pinia 持久化。
- 不进入 URL、不写入 console、不进入错误消息；已知 Token 在错误文本中做替换脱敏。
- 完整 Token 默认掩码，用户点击“显示完整 Token”后才插入 DOM；复制按钮复制完整值但不落盘。
- 验证输入为密码型控件；二次确认弹窗只显示掩码 Token。
- 离开页面或“重新开始”清除 Token、权限声明、验签状态、Gateway 结果与折叠状态。
- 节点切换、回看已完成节点不发送签发、验签或 Gateway 请求。
- 自动滚动只发生在：签发成功、主动继续验签、验签成功、负向入口、确认 Gateway 调用；并尊重 `prefers-reduced-motion`。

## 8. 工程实现

| 文件 | 作用 |
|---|---|
| `frontend/src/views/AuthorizationView.vue` | 状态集中、当前节点渲染、真实 API 编排、结果上下文 |
| `frontend/src/utils/workflow.ts` | 纯状态模型、节点状态与可导航性 |
| `frontend/src/components/authorization/AuthorizationWorkflow.vue` | 四节点导航、完成摘要、disabled/current 状态 |
| `frontend/src/components/authorization/AuthorizationSummaryPanel.vue` | 随 props 变化的动态授权摘要 |
| `frontend/src/components/authorization/AuthorizationResult.vue` | loading、执行结果、stale、复制、再次测试 |
| `frontend/src/composables/useAuthorization.ts` | 真实 API 调用、Token 内存、验签与 Gateway 状态、`resetGateway` |

没有把 configure/issue/verify/gateway 全部拆成独立组件，是为了避免多组件各自复制 Token 与 Gateway 状态；页面级状态仍只有一个所有者。未新增依赖、UI 框架或后端路由。

## 9. 自动化测试与构建

```text
cd frontend
npm test
npm run typecheck
npm run build
```

- `npm test`：**61 passed / 9 files**。
  - 原 48 项全部保留；
  - `workflow.test.ts` 8 项：节点状态、锁定、配置脏、签发失败、验签失败、负向解锁、Gateway 结果、导航；
  - `authorization-summary.test.ts` 2 项：真实 props 摘要、无工具提示；
  - `authorization-result.test.ts` 新增 loading、复制/重试、`OUTCOME_UNKNOWN` 断言。
- `npm run typecheck`：通过。
- `npm run build`：成功。`AuthorizationView` JS 49.15 KB、CSS 28.01 KB；Element Plus 396.16 KB；ECharts 492.56 KB；入口 68.44 KB；未新增依赖。
- 后端未修改，沿用 `pytest 122 passed / 1 skipped`。

## 10. 真实浏览器验收

环境：真实 FastAPI `127.0.0.1:8000` + Vite `127.0.0.1:5173` + Edge headless（项目外临时 `playwright-core`）。

| 视口 | 覆盖 | 结果 |
|---|---|---|
| 1366×768 | 初始、签发、主动继续、验签、Gateway 前、取消确认、Loading、成功、stale、再次测试、重放、Scope、Action、未授权 Tool、执行失败、篡改验签、负向 Gateway、配置脏、重新开始 | 全流程通过；7 次真实 Gateway 请求，均先二次确认 |
| 1920×1080 | 同上完整流程 | 通过；7 次真实 Gateway 请求 |
| 1024×768 | 初始、签发、Gateway 前、执行成功 | 通过 |
| 768×1024 | 初始、签发、Gateway 前、执行成功 | 通过；顶部移动导航可用 |
| 1366×768 | TTL=30 秒，等待 32 秒后验签 | 真实 `AUTH_EXPIRED`，03 FAILED，04 LOCKED，负向入口存在 |

安全检查：

- 四档所有检查点 `scrollWidth === clientWidth`，无横向溢出。
- `localStorage` / `sessionStorage` 均为 0；URL 不含 Token。
- `pageErrors` 为 0；非预期 console error 为 0；预期网络 400 日志 2 条（无效 Token 验签）。
- 二次确认取消没有产生 Gateway 请求；1366 首轮成功调用前计数 0、确认后 1。
- 成功结果正文为真实 `2026 年第三季度销售报告：总体增长 8%，华南区表现最好。`
- stale 提示在修改参数后出现；点击“再次发起测试”后请求计数不变，旧结果被 WAITING 状态替换。
- 自动定位到结果面板：1366 执行后结果区 `top=185px`，1920 为 `top=497px`（页面最大滚动位置），结果均在视口内。

## 11. 截图

全部位于 `docs/baseline/phase6/authorization/`：

- 1366：`workflow-1366-{initial,issued,verify-idle,gateway,confirm,loading,executed,stale,replay-denied,scope-denied,failed,invalid-verify,negative-denied,config-dirty,restarted,expired}.png`
- 1920：`workflow-1920-{initial,issued,verify-idle,gateway,confirm,loading,executed,stale,replay-denied,scope-denied,failed,invalid-verify,negative-denied,config-dirty,restarted}.png`
- 1024：`workflow-1024-{initial,issued,gateway,executed}.png`
- 768：`workflow-768-{initial,issued,gateway,executed}.png`

截图来自真实运行页面；Token 均默认掩码。`workflow-1366-loading.png` 与 `workflow-1920-loading.png` 已改为等待 Loading 面板出现后截取整页，修复此前受平滑滚动时机影响截到表单中段的问题。

## 12. 遗留与 GAP

- `OUTCOME_UNKNOWN` 仍缺少普通 UI 的稳定构造路径；已有 `classifyGatewayEnvelope` 和 `AuthorizationResult` 组件断言，不再只靠分类函数覆盖。
- `AUTH_ACTION_DENIED` 与“未授权 Tool”已在本轮 1366/1920 全流程中真实重跑；`AUTH_EXPIRED` 用独立 30 秒 Token 验证。
- 同一 Token 同一 tool 仍只允许一次 nonce 授权，`max_uses>1` 不能突破；页面继续明示。
- 没有 Token 撤销/列表接口；仍无独立“tool 不在 Token”错误码，后端复用 `AUTH_SCOPE_DENIED`。
- 浏览器脚本没有对“console 中是否出现完整 Token 字符串”做逐字符断言；代码中无 Token 日志，页面 console 无非预期错误，URL 与存储已确认干净。该项保留为可加强的测试项，不宣称已自动化证明。
- 页面级状态集中在 `AuthorizationView.vue`，文件较大；若后续再增加节点或复用流程，可再拆分，但本轮不为拆而拆。

## 13. 交付状态

- 前端代码、测试、构建、真实浏览器验收：**COMPLETED**。
- 文档：本文件、`PROJECT_STATUS.md`、`CHANGELOG.md`、`DEVELOPMENT_ROADMAP.md`、`TECHNICAL_DECISIONS.md`、`FRONTEND_DESIGN.md` 同步更新。
- Git：目标提交 `refactor(frontend): convert authorization to four-step workflow`；不重写历史提交。
