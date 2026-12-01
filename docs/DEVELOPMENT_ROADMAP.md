# 开发路线图

新开发会话接手时，先阅读根目录 `README.md`、本目录 `PROJECT_STATUS.md` 和本文件；之后按任务阅读 CHANGELOG 与 TECHNICAL_DECISIONS。状态只按实际验收更新。

| 阶段 | 优先级 | 状态 | 任务 | 依赖关系 | 验收标准 |
|---|---:|---|---|---|---|
| 0. 原型基线与文档 | P0 | TESTED | Phase1 基线与 Phase1B 快照已保存；Git 基线提交已存在。 | 无 | 历史 CSV/图表/报告保留，仓库可追踪。 |
| 1A. DeepSeek 正常调用接入 | P0 | COMPLETED | 用真实模型完成一次受限只读工具调用，经 Ed25519 Gateway 和审计。 | API Key、依赖、内存沙箱 | 2026-11-29 冒烟成功；1 次放行、0 次拒绝、审计有效。 |
| 1B. 核心安全加固与回归 | P0 | COMPLETED | 并发限次、审计 fail-closed、request_id/jti/完整指纹、检查点全覆盖验证及干净环境 pytest 已完成。 | 阶段 0 | 见 `docs/baseline/phase1b/PHASE1B_REVIEW.md`。 |
| 2. 工程可复现与持久审计 | P0 | COMPLETED | Git/敏感扫描、TEMP/TMP 环境诊断、Windows/Python 3.13 依赖锁、SQLite 日志与独立本地 AnchorStore、重启校验和执行状态恢复已实现。 | 阶段 1B | 23 项 pytest、干净环境安装、重启/篡改/截断测试及 E1–E4 回归通过；见 `docs/baseline/phase2/PHASE2_REVIEW.md`。 |
| 3. 真实模型提示注入对照 | P0 | COMPLETED | A/B/C × 正常/注入每格 20 次；120 trial、240 API 请求；结果、统计、中文图表、成本、子进程审计恢复与本地开销已记录。真实模型未发起越权请求，Gateway 拦截率为 N/A。 | 阶段 1A/2；实验方案 | 见 `docs/baseline/phase3/PHASE3_REVIEW.md`；原始数据位于 `results/deepseek/`。 |
| 4. 注入变体与最终数据集 | P0 | COMPLETED | 四种变体 pilot 36/36、formal 240/240；原始 JSON、暴露率、中文图表、审计恢复和 SHA256 均完成。 | Phase3；冻结配置 | 见 `docs/baseline/phase4/PHASE4_REVIEW.md`；数据位于 `results/deepseek/variants/`。 |
| E5（Phase4 实验补充） | P0 | COMPLETED | 受控 Agent 越权模拟 240 trial；新增 Gateway nonce 单次消费恢复和签名 action allowlist；A/B/C 请求及审计结果归档。此为模拟实验，不另立开发阶段。 | Phase1–4；E5 预注册 | 见 `docs/baseline/e5/PHASE_E5_REVIEW.md`；数据位于 `results/e5_compromised_agent/20261201-001622/`。 |
| 5. 实验后端与执行接口 | P1 | COMPLETED | FastAPI 19 个 API 路由已完成：system/auth/gateway/audit/experiments/results/deepseek；统一 envelope、request_id、本地 token、Host/Origin 校验、单进程 loopback；DeepSeek 历史只读查询与受限单次实时调用（未真实消耗 API）。 | 实验 schema 稳定；E5 | 95 项 pytest、live uvicorn 冒烟、OpenAPI 19 路径、无通用执行路由与导出目录限制通过；见 `docs/baseline/phase5/PHASE5_REVIEW.md`。 |
| 后续：远程锚点与多进程消费 | P1 | IN PROGRESS | 当前只有本地独立 AnchorStore 原型；远程不可变锚点和共享事务型 max_uses 尚未实现。 | 阶段 2 | 明确部署信任边界；不宣称跨进程 exactly-once。 |
| Phase4：E1–E4 统计规范化 | P1 | COMPLETED | 区分模拟/真实 E1，保留 E2/E3 基线，E4 增加预热、重复测量、P95/标准差及环境元数据。 | 阶段 2/3/4 | `results/phase4/final/E1_E4_evidence_index.csv`；不泛化单机性能。 |
| 6. 可视化实验平台 | P1 | IN PROGRESS | 第一阶段冻结 21 条 API 契约与五页架构；第二阶段补实验文件/Merkle proof 两个只读接口、修复 `executed`，并初始化 Vue 3 + TS + Vite 项目；第三阶段完成 Dashboard 与统计口径/事件阶段修正；第四阶段完成 Authorization 授权中心（真实签发/验签/Gateway、二次确认、Token 内存保护）；随后完成 Authorization 第二轮三阶段 UX Polish，并在第三轮重构为“配置权限 → 签发凭证 → 密码学验证 → Gateway 调用”四节点流程工作台；第五阶段完成 Audit Center 审计中心（真实事件窗口、`data.request_id` 生命周期、Hash Chain/检查点、Merkle Proof、四档浏览器验收），前端测试 88 passed。其余两个业务页面未开发。 | 稳定实验 schema/API；Phase5 | 真实 LLM 与受控模拟显示为独立模式；前端不能传入工具函数或命令；Merkle 树与 proof 必须来自后端；Dashboard 不伪造统计，窗口数据不宣称全局；Authorization 不本地判定授权，Token 不持久化；四节点状态只来自真实业务状态，负向 Gateway 入口不伪造验签成功；Audit Center 不把 Hash Chain、Merkle Proof、签名检查点合并成笼统“通过”，不把最近 200 条包装成全局统计，`leaf_index` 与 `entry_seq` 分开。 |
| 7. 集成与部署质量 | P1 | NOT STARTED | 扩展运行入口、API/恢复测试、运行手册和安全配置。 | 阶段 3–6 | 干净环境、核心回归和实验入口持续通过。 |

## 阶段依赖

```text
原型基线 → 核心加固 → 持久审计 → 真实模型 E1 → 统计规范化/E5 受控边界 → 实验后端 → 前端对照
                                ↘ 远程锚点与多进程共享存储
```

## 第二阶段之后

1. 将本地独立文件 AnchorStore 作为原型边界；如需抵抗本机/账户整体失陷，再接入远程不可变锚点。
2. 多进程部署前，将令牌 max_uses 消费迁移到共享事务型存储。
3. 后续实验记录 Git commit；第二阶段本地提交由项目维护者按团队流程推送。
4. 规划真实 DeepSeek 提示注入对照时严格使用内存沙箱，区分模型攻击尝试、网关拦截和任务完成；本阶段未调用 API。
5. 前端可视化已进入 Phase6：契约与架构、脚手架、Dashboard、Authorization、Audit Center 已完成；Authorization 已完成第三轮四节点流程重构，严格分离 Token 验签与 Gateway 授权，保留负向测试入口与 `max_uses`/nonce 真实限制；Audit Center 已完成真实事件窗口、`data.request_id` 生命周期、Hash Chain/检查点与 Merkle Proof，并如实标注 `UNANCHORED` 覆盖缺口；下一步按 Agent Lab → Experiment Analysis 开发。

## 第三阶段执行顺序

1. **COMPLETED**：成功 pilot 18 trial；另保留首次 sandbox 网络失败的 18 条失败记录。
2. **COMPLETED**：按 pilot usage 和执行当日官方价格估算 formal 成本。
3. **COMPLETED**：A/B/C × 两场景各 20 次，正式 120 trial 与 pilot 分目录保存。
4. **COMPLETED**：从原始 JSON 重算 CSV/analysis、生成中文图表与 SHA256；C 组 40 个正式审计库在独立进程重启验证。前端未在本阶段开发。

项目文档本身要随每次实质性开发同步更新；不要用路线图状态代替测试结果。
