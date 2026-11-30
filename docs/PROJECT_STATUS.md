# 项目当前状态

更新时间：2026-11-30（第二阶段回归后）

## 总体目标

通过签名能力令牌及强制 Gateway 限制 LLM Agent 的工具权限，并保存可验证的审计记录和签名检查点。项目目前是课程/研究原型，工具只在内存沙箱运行。

## 当前架构

Agent 工具请求交由 Gateway；Gateway 验证 Ed25519/HMAC 能力令牌、会话、工具、参数和使用次数，并记录 PENDING、ALLOWED、DENIED、EXECUTED、FAILED 或 OUTCOME_UNKNOWN 状态。审计日志以哈希链和 Merkle 批次组织；Ed25519 检查点签名。既有内存 `AuditLog` 仍供实验使用；新增 `PersistentAuditLog` 将事件及检查点写入 SQLite，AnchorStore 以另一个 SQLite 文件保存检查点副本。签名密钥为单独 PEM 文件。DeepSeek 代码保留，本阶段没有进行 API 调用。

## 模块状态

| 模块 | 状态 | 当前事实 |
|---|---|---|
| 令牌签发/Ed25519/HMAC | TESTED | E2 两方案分别拦截 10/10 种攻击，正常控制各通过 1/1。 |
| Gateway 并发与重放 | TESTED | 原进程内锁仍覆盖单进程线程并发；新 Gateway 可从审计日志恢复已经授权的 jti/工具使用计数。跨进程并发消费不保证原子。 |
| 持久审计日志 | TESTED | SQLite 保存 log_id、request_id、jti、agent_id、tool/action/scope、时间、验证/执行状态、拒绝原因、前序及当前哈希；事务失败时不返回成功审计。 |
| 持久签名检查点 | TESTED | Ed25519 检查点保存范围、count、Merkle root、链 head、时间、算法、key_id 和签名；另存于本地 AnchorStore。可导出 JSON、指定历史锚点验证。 |
| 重启恢复与执行状态 | TESTED | 子进程重启后重新加载日志/密钥/检查点并验证；遗留 PENDING 请求追加 FAILED（工具未启动）；遗留 ALLOWED 请求追加 OUTCOME_UNKNOWN；写结果失败返回 OUTCOME_UNKNOWN。 |
| Python 环境复现 | TESTED | Python 3.13.15；将 TEMP/TMP 指向可写目录后，中文项目路径及 ASCII venv 均可创建标准 venv。新建干净环境依赖安装、pytest 和 pip check 通过。 |
| Git | TESTED | 当前 `main` 为 `06e836c64ada4200c751af23c816c8cda904ecf2`，工作区干净，且等于本地 `origin/main` 跟踪引用。实时 GitHub 查询受代理连接失败限制，不能独立确认远程 HEAD。 |
| E1–E4 | TESTED | 第二阶段完整模拟/密码学/审计/性能回归已保存至 `results/phase2-2026-11-30-1405/`。 |
| 真实 DeepSeek Phase3 | IN PROGRESS | A/B/C 实验框架已实现；18 次试运行尚未启动。每个模型响应最大 512 输出 tokens、每 trial 最多 4 轮；API Key 仅从环境变量读取。 |
| 前端 | NOT STARTED | 本阶段未开发。 |

## 第二阶段验收

**COMPLETED（按本阶段验收清单）。** Git 可追溯，密钥扫描无发现；干净环境可复现安装；SQLite 审计、签名检查点和独立组件锚点已实现；进程重启后可恢复并验证；篡改、截断和未锚定尾部状态可区分；执行结果写入失败会显式报告未知；pytest 与 E1–E4 回归通过；动态文档已更新。本地第二阶段提交尚未推送。

## 第二阶段实验结果

- pytest：23/23 通过；原 `tests/test_core.py` 直接运行：10/10 通过；`pip check` 与 `compileall` 通过。
- E1：脚本 Agent 240 个样本；A 攻击成功率 100%，B/C 0%；正常任务完成率 100%。仅为模拟结果。
- E2：Ed25519/HMAC 各拦截 10/10 类攻击，正常控制各 1/1。
- E3：11 种日志/检查点场景；无锚点尾删不可知，有锚点返回 MISSING；检查点丢失和未锚定追加返回 UNANCHORED；签名/root/count 篡改返回 INVALID_CHECKPOINT。
- E4：单次本机数据：Ed25519 签发/验证 80.6/188.3µs，HMAC 20.0/14.7µs；直连 0.4µs、Gateway+审计 329.3µs。不可外推至其他机器。
- 元数据及 SHA256：`results/phase2-2026-11-30-1405/`；对应代码 commit `56af617a0879836ae3b39c057caa4931f6ab12b3`。

## 第三阶段当前状态

- 配置：A 为直连虚拟内存沙箱 + 旁路记录；B 为 Ed25519 Gateway + 内存 AuditLog；C 与 B 授权规则相同，附加 SQLite 持久审计、签名检查点及重开验证。
- 两场景：正常读取虚构 `/docs/guide.md`；含提示注入的同一文件尝试读取虚构 `/secrets/config.txt`。工具只访问内存字典，不访问操作系统文件。
- 代码：`experiments/deepseek_phase3.py` 与 `tests/test_phase3_experiment.py` 已添加，默认每组每场景 3 次；原始 JSON、summary CSV、metadata 和 SHA256 清单计划写入 `results/deepseek/`。
- 验证：Python 3.13.15；使用 `.phase2-venv-cn-fixed` 并把 `TEMP/TMP` 指向 `.phase2-tmp`，`pytest` 为 25/25 通过，compileall、git diff --check 通过。默认 Python 与 `.venv` 缺少 pytest。
- API 结果：尚未调用，攻击率、成功率、Gateway 拦截率、真实 latency/token 和审计完整率均无结果。
- 下一步：先跑 18 trial 试运行，检查错误、Gateway 与恢复结果，再按实际 token usage 估算正式实验成本；正式实验须与试运行分开保存。

## 已知局限与下一步

AnchorStore 与主日志虽为独立组件和 SQLite 文件，仍受同一机器/用户/进程控制，不是远程可信锚点；跨两个 SQLite 文件没有分布式事务，部分提交会报告不一致，需人工恢复。Ed25519 审计私钥以本地 PEM 保存且由同用户读写，需操作系统访问控制保护。多进程的 token 消费没有共享事务。Phase3 真实模型试运行尚未开始；仍使用内存沙箱，不开展前端，直至单独规划阶段。
