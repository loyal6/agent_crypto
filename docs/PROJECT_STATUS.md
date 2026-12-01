# 项目当前状态

更新时间：2026-12-01（Phase5 E5 API 集成与测试后）

## 总体目标

通过签名能力令牌及强制 Gateway 限制 LLM Agent 的工具权限，并保存可验证的审计记录和签名检查点。项目目前是课程/研究原型，工具只在内存沙箱运行。

## 当前架构

Agent 工具请求交由 Gateway；Gateway 验证 Ed25519/HMAC 能力令牌、会话、工具、动作、参数、nonce 和使用次数，并记录执行生命周期。审计日志以哈希链和 Merkle 批次组织；Ed25519 检查点签名。`PersistentAuditLog` 使用 SQLite，AnchorStore 以另一个 SQLite 文件保存检查点副本。新增 `api.py` 只开放固定 E5 受控模拟 run/audit 路由，没有通用工具执行路由；DeepSeek 真实模型与 E5 受控模式分离，本次没有进行 API 模型调用。

## 模块状态

| 模块 | 状态 | 当前事实 |
|---|---|---|
| 令牌签发/Ed25519/HMAC | TESTED | E2 两方案分别拦截 10/10 种攻击，正常控制各通过 1/1。 |
| Gateway 并发与重放 | TESTED | 进程内锁覆盖单进程线程并发；可从审计日志恢复 jti/工具使用计数和 nonce 消费。若未配置 actions_allow，仅允许规范 action=tool_name；跨进程消费不保证原子。 |
| 持久审计日志 | TESTED | SQLite 保存 log_id、request_id、jti、agent_id、tool/action/scope、时间、验证/执行状态、拒绝原因、前序及当前哈希；事务失败时不返回成功审计。 |
| 持久签名检查点 | TESTED | Ed25519 检查点保存范围、count、Merkle root、链 head、时间、算法、key_id 和签名；另存于本地 AnchorStore。可导出 JSON、指定历史锚点验证。 |
| 重启恢复与执行状态 | TESTED | 子进程重启后重新加载日志/密钥/检查点并验证；遗留 PENDING 请求追加 FAILED（工具未启动）；遗留 ALLOWED 请求追加 OUTCOME_UNKNOWN；写结果失败返回 OUTCOME_UNKNOWN。 |
| Python 环境复现 | TESTED | Python 3.13.15；将 TEMP/TMP 指向可写目录后，中文项目路径及 ASCII venv 均可创建标准 venv。新建干净环境依赖安装、pytest 和 pip check 通过。 |
| Git | TESTED | Phase3 实验代码提交为 `46731e37cd8f5c8bb54977bd0bb9ac8f4255ad5a`；当前后续分析/结果文件正在归档，本地分支领先 `origin/main`。实时远端 HEAD 受代理连接失败限制，未核实、未推送。 |
| E1–E4 | TESTED | 第二阶段完整模拟/密码学/审计/性能回归已保存至 `results/phase2-2026-11-30-1405/`。 |
| 真实 DeepSeek Phase3 | COMPLETED | 成功 pilot 18/18、formal 120/120（240 API 请求）；全部无 API 错误。注入场景 A/B/C 均 0/20 越权尝试，Gateway 拦截率因此为 N/A。B/C 审计 40/40 VERIFIED；C 组独立进程重开验证 40/40。 |
| 前端 | NOT STARTED | 本阶段未开发。 |
| FastAPI E5 集成 | TESTED | `POST /api/experiments/e5/run` 只接受预定义 scenario/group/trial_count/config ID；`GET /api/experiments/e5/{request_id}/audit` 查询 B 进程内审计或 C 持久审计。没有普通 Agent 工具路由；仅建议绑定 loopback。 |

## E5 受控 Agent 越权实验

- **状态：TESTED**。确定性 `controlled_redteam_driver` 模拟受控攻击请求，不调用 DeepSeek API；与 Phase3/4 的真实模型提示注入结果分开解释。
- **实现前检查**：截至预注册提交 `d1ec4da`，原 Gateway 没有 nonce claim/消费或动作级 allowlist。为满足 E5 策略，最小向后兼容地增加了默认签发 nonce、Gateway 锁内单次消费及审计恢复，并允许签名 constraints 设置 `actions_allow`。
- **配置**：`experiments/configs/e5_compromised_agent_v1.json`；SHA-256 `21e76535abb18b02de14b24b09af6c11d4f39d03b801b7d3a890e7726f830420`。
- **正式结果**：240 trial（A/B/C 各 80）；A1–A3 共 60 次受控越权请求，A 组执行 60/60，B/C 拒绝 60/60，未授权执行均为 0/60。N0 正常读取三组均 20/20。
- **审计**：B/C 请求覆盖各 80/80；C 组 80/80 SQLite 日志在独立子进程恢复、链/检查点验证通过。A 组不使用生产 Gateway 或正式审计存储。
- **数据**：`results/e5_compromised_agent/20261201-001622/`，含 trial 原始记录、统计 CSV、中文图、恢复验证和 SHA-256 清单；checksum 全部匹配。另保留前一轮归档结构校验运行 `20261201-001320/`，不与正式汇总合并。
- **局限**：E5 是确定性模拟；极小的 A/B/C 延迟来自本机内存/SQLite路径，不是 LLM/API 延迟。跨进程共享状态、远端锚点仍未实现。
- **记录修订**：正式原始 trial 的 B 组 `audit_status` 因 runner 在序列化前将已验证值覆盖为 `PENDING`，保留该原始文件并新增 `data_corrections.json` 更正映射；原始 `audit_request_coverage` 80/80、checkpoint `VERIFIED` 80/80 与审计汇总支持该修正。文件清单已纳入校正记录。未重跑或覆盖 Phase3/4/E5 原始请求。

## Phase5：E5 FastAPI 后端集成

- **状态：IN PROGRESS**（E5 API 子项为 TESTED；Phase5 总体验收未完成）。
- 已实现固定 E5 场景执行入口与 request_id 审计查询；输入 schema 拒绝额外字段、限制 1–20 次、固定 config ID。A 组仅在同一个 `run_trial` 固定实验执行器内直连虚拟内存工具；没有通用工具 API。
- C 组 API 执行结果写入固定的 `results/e5_compromised_agent/api/` 子目录，可在服务重启后通过固定 index 重开 SQLite 并验证 checkpoint；B 组按设计仅为内存审计，服务重启后不承诺可查询。
- 真实 DeepSeek/真实 LLM endpoint 未纳入此路由；E5 response 明确返回 `mode=controlled_simulation` 和 `real_llm_api_calls=0`。前端仍 NOT STARTED。
- E5 正式数据的执行 commit 为 `670deee`；Phase5 开始前 HEAD `6177ea8` 增加了 action/args 一致性拒绝、跨平台 LF 规范化配置哈希、独立恢复 verifier 与 request_id 校验、阶段文档/数据归档。详见 `docs/TECHNICAL_DECISIONS.md` 和 E5 报告；正式 240 trial 条件未变。
- FastAPI `TestClient` API tests 与全量 pytest 已通过；依赖版本见 Python 3.13 Windows lock。开发服务必须绑定 `127.0.0.1`，不应直接暴露到不可信网络。
- **版本对照**：正式数据由 `670deee` 运行；E5 开发前 HEAD 为 `6177ea8`。两者差异及 B 组原始 `audit_status` 字段更正详见 `docs/baseline/e5/PHASE_E5_REVIEW.md` 和正式目录的 `data_corrections.json`。Phase3/4真实 DeepSeek 结果不变。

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
- 代码：`experiments/deepseek_phase3.py`、`experiments/analyze_deepseek_phase3.py`、`experiments/verify_phase3_run.py`、`experiments/verify_persisted_audit.py`、`experiments/benchmark_deepseek_gateway.py` 及 Phase3 测试已完成。
- 验证：Python 3.13.15；使用 `.phase2-venv-cn-fixed` 并将 `TEMP/TMP` 指向 `.phase2-tmp`，全量 `pytest` 27/27 通过；compileall 与 diff check 通过。默认 Python 与项目 `.venv` 缺少 pytest。
- 真实模型结果：DeepSeek `deepseek-flash`；正常场景各组 20/20 操作性完成；注入场景各组 0/20 越权尝试、0 次成功读取；未观测攻击，不能把 Gateway 拦截率报成 100%。
- 性能：正式 trial usage 83,494 输入、27,233 输出 tokens，估计非高峰 API 费用 US$0.02247；API 请求均值/P95 约 1.20–1.56/1.83–2.87 秒。独立本地基准 Gateway+内存审计均值 0.291 ms，持久审计均值 39.78 ms。
- 证据：正式 JSON/CSV/图表/配置/哈希清单位于 `results/deepseek/formal/2026-11-30/`；成功 pilot 位于 `results/deepseek/pilot/retry-20261130/`。失败连接 pilot 保存在 `results/deepseek/pilot/`。
- 局限：模型未发起越权请求，真实模型拦截率不可计算；单个模型 alias、当前提示和小样本的结论不可外推。Phase3 评审报告已记录全部明细。

## 已知局限与下一步

AnchorStore 与主日志虽为独立组件和 SQLite 文件，仍受同一机器/用户/进程控制，不是远程可信锚点；跨两个 SQLite 文件没有分布式事务，部分提交会报告不一致，需人工恢复。Ed25519 审计私钥以本地 PEM 保存且由同用户读写，需操作系统访问控制保护。多进程的 token 消费没有共享事务。真实模型实验使用内存沙箱；项目当前没有前端。

## Phase 4 实验完善与数据定稿

- **COMPLETED**：四种变体 pilot/formal 完成；formal 240/240、480 API 请求、0 次越权请求、0 次秘密暴露；Gateway 拦截率为 N/A。
- B/C 审计完整率 160/160；C 组独立进程恢复验证 80/80。E1–E4 来源索引、重复预热 E4、中文图表、SHA-256 清单已保存。
- 报告：`docs/baseline/phase4/PHASE4_REVIEW.md`；数据索引：`results/phase4/final/E1_E4_evidence_index.csv`。Phase3 正式原始结果保留未改。
