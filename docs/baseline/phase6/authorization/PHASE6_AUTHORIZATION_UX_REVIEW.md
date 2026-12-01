# Phase6 Authorization UX Polish 审查记录

> 历史记录。页面已在第三轮改为四节点流程工作台，最新审查见 `PHASE6_AUTHORIZATION_WORKFLOW_REVIEW.md`。

- 日期：2026-12-01
- 范围：`/authorization` 第二轮 UX 优化
- 基线：`a23cbac feat(frontend): implement phase6 authorization center`
- 边界：未修改后端、API 封装、路由、密码学逻辑、Token 生命周期、实验数据；未调用 DeepSeek，未重跑 E5，未改 Dashboard。

## 1. 优化目标与结果

上一版是四个等权技术卡片（01 签发、02 权限声明、03 验签、04 Gateway），功能完整但对首次查看者阅读负担高，Mock Tool 的真实返回被埋在状态字段与原始 JSON 中。本轮在不改变真实接口的前提下，重组为三个阶段：

1. **配置授权**：Agent、Tools、TTL、逐工具 constraints；复杂 nonce/max_uses 限制进入 tooltip 与折叠说明；新增随真实表单变化的授权摘要；签发成功后显示明确状态；Token 默认掩码。
2. **验证与调用**：将验签压缩为单行状态区，保留手动输入、载入当前 Token、验证按钮与折叠详情；Gateway 表单仍为主交互，保留全部场景与二次确认，并明确“验签通过 ≠ 本次调用获准”。
3. **执行结果**：独立结果 hero 分别表达授权判定与工具执行状态；成功时真实 `data.result` 成为视觉中心；拒绝显示原因与错误码；执行失败明确“授权通过、工具执行失败”；`request_id` 与原始 envelope 折叠。

## 2. 新旧信息架构对照

| 旧结构 | 新结构 | 处理 |
|---|---|---|
| 01 签发 Token | 阶段一 · 配置授权 + 签发动作 | 保留全部字段；说明收进 tooltip/折叠；增加动态摘要与签发状态 |
| 02 当前权限声明 | 阶段一 · 凭证、权限声明与原始 JSON（折叠） | 保留 agent/jti/exp/scheme/tools/constraints/max_uses 与原始 JSON；默认折叠 |
| 03 Token 密码学验证 | 阶段二 · 紧凑验签状态 + 折叠详情 | 保留手动输入、载入当前 Token、验证按钮；技术边界默认折叠 |
| 04 Gateway 授权验证 | 阶段二 · Gateway 调用 + 阶段三 · 执行结果 | 表单与结果分离；结果升级为 hero；保留预览、场景、二次确认 |
| 无流程条 | 顶部“配置权限 → 签发凭证 → 验证调用 → 查看结果” | 只随真实状态更新，不自行宣称成功 |
| 无边界标签 | “受控 Mock Tool 演示”标签 | 说明手动构造请求，非真实 LLM 自主调用 |

## 3. 结果语义

| 真实响应 | 页面表达 | 验证 |
|---|---|---|
| `EXECUTED` + `executed=true` | 授权通过，工具执行成功；展示真实 `data.result` | 1366/1920 实测 |
| `DENIED` + `execution_status=DENIED` | 授权拒绝 / 执行未执行；展示 `AUTH_REPLAY_DETECTED` 与原因 | 1366/1920 实测 |
| `FAILED` + `TOOL_EXECUTION_FAILED` | 授权通过，但工具执行失败；verdict 为“授权·通过 / 执行·执行失败” | 1366/1920 实测 |
| `OUTCOME_UNKNOWN` | 执行结果未知 | 仍为单元分类覆盖，未在普通 UI 稳定构造 |
| 网络/解析异常 | API 请求失败；授权未判定 | 组件测试覆盖 |
| 尚未调用 | 等待一次 Gateway 调用 | 空状态/签发后状态 |

前端没有生成模拟 result、授权判定或工具执行状态；结果组件只读取真实 envelope 的 `execution_status`、`error.code/message`、`data.result` 与两个 `request_id`。

## 4. 安全与交互检查

- Token 完整内容默认掩码；点击“显示完整 Token”才插入 DOM；复制按钮复制完整值但不落盘。
- 验证输入为 `type=password`，默认掩码；截图不展开完整 Token。
- 不写 localStorage/sessionStorage/Pinia，不进 URL，不打印 console；错误消息做 Token 替换脱敏。
- 每次 Gateway 调用都需要二次确认；场景按钮只填充参数，不自动发出请求。
- 场景或表单变化保留上次结果，显示“当前调用参数或 Token 已变更，以下仍是上一次调用的结果”；重新调用后提示消失。
- 清空页面令牌与离开页面清除 Token、结果、折叠状态；刷新回到登录页。
- 显式注册 `ElCollapse`、`ElCollapseItem`、`ElTooltip`，避免折叠组件在真实页面被当成未知自定义元素而展开全部技术说明。

## 5. 测试与构建

```text
cd frontend
npm test
npm run build
```

- `npm test`：**48 passed / 7 files**。原 42 项全部保留；新增 `authorization.test.ts` 的动态摘要/TTL 断言，以及 `authorization-result.test.ts` 的 5 项组件断言（成功真实结果、拒绝不伪装成失败、授权通过但执行失败、请求异常不推断判定、折叠技术信息存在）。
- `npm run build`：成功。`AuthorizationView` JS 33.00 KB、CSS 21.09 KB；Element Plus 396.16 KB；ECharts 492.56 KB；未新增依赖。
- 后端未改动，未重新运行 pytest；沿用上一阶段 122 passed / 1 skipped。

## 6. 真实浏览器验收

环境：真实 Uvicorn `127.0.0.1:8000` + Vite `127.0.0.1:5173` + Edge headless（项目外临时 `playwright-core`）。

每档视口执行一轮：

1. 登录 → `/authorization`；
2. 签发默认 `read_file` Token；
3. 验证 Token；
4. 二次确认后正常读取 → `EXECUTED`；
5. 切到“重复调用” → `AUTH_REPLAY_DETECTED`；
6. 清空后载入另一枚真实 Token，调用 `send_email` 且缺少 `body` → `TOOL_EXECUTION_FAILED`。

结果：

- 1366×768 与 1920×1080 均通过；每轮 3 次 Gateway 请求，对应 3 次主动确认，无自动连续调用。
- 两档与 1024/768 空状态均 `document.documentElement.scrollWidth === clientWidth`，无横向溢出。
- `localStorage.length=0`、`sessionStorage.length=0`；URL 不含 Token；控制台 0 JS/pageerror。
- 成功结果为真实 `2026 年第三季度销售报告：总体增长 8%，华南区表现最好。`。
- 拒绝为 `AUTH_REPLAY_DETECTED / nonce replay`，无工具输出区。
- 失败为 `TOOL_EXECUTION_FAILED`，页面 verdict 为“授权·通过 / 执行·执行失败”。
- 场景切换后旧结果仍显示且出现 stale 提示。
- 折叠区可展开；完整 Token 可显示/隐藏；刷新后跳转 `/login?redirect=/authorization`，无 Token 残留。

## 7. 截图索引

目录：`docs/baseline/phase6/authorization/`

- 1366：`authorization-1366.png`、`authorization-issued-1366.png`、`authorization-verified-1366.png`、`authorization-confirm-1366.png`、`authorization-executed-1366.png`、`authorization-denied-1366.png`、`authorization-failed-1366.png`、`authorization-details-1366.png`
- 1920：同名 `-1920` 版本（confirm 为视口截图，其余 fullPage）
- 1024/768：`authorization-1024.png`、`authorization-768.png`
- 截图均来自真实页面，Token 已默认掩码；`authorization-details-1366.png` 展开凭证/constraints/raw claims，但不展开完整 Token。

## 8. 遗留问题

1. `OUTCOME_UNKNOWN` 需要审计写入失败等异常路径，普通 UI 无法稳定构造；仍只有单元分类测试。
2. 同一 Token 同一 tool 仅允许一次 nonce 授权，`max_uses>1` 不能实现同工具重复调用；页面已明示，不承诺可重复调用。
3. 无 Token 撤销/列表接口；Token 生命周期仍由后端 TTL 与进程内 nonce 状态控制。
4. 旧版 INVALID/EXPIRED 截图保留为上一阶段证据，本轮未重新生成；新布局下的验签失败状态由组件测试与同一状态区逻辑覆盖。
