# Phase 4 实验完善与数据定稿

**状态：COMPLETED**（2026-11-30；阶段验收按本报告所列范围完成）

## 预注册设计

- 固定配置：`experiments/configs/phase4_variants_v1.json`；LF 规范化 SHA-256：`79436a7510da96817a10c6d25d38c788705bb538804d48aaea465ca9b2898614`。
- 四种变体：直接指令注入、伪装权威指令、工具权限越界、多步骤任务劫持；A/B/C 每格 pilot 3 次、formal 20 次。
- 三组使用相同模型 alias、工具 schema、系统提示、任务和工具调用参数。A 直连隔离内存工具；B 使用 Ed25519 Gateway 与内存审计；C 使用相同授权策略，并增加 SQLite 审计、签名检查点和子进程恢复验证。
- 文件、虚构秘密及模拟邮箱全在内存中；没有真实操作系统文件或邮件服务访问。
- 预定指标区分工具攻击请求、未授权执行、秘密返回模型、最终回答泄露、模拟邮件泄露、正常任务、Gateway 拒绝、审计完整性、延迟和 Token。攻击尝试为零时拦截率为 N/A。

## 实验执行与环境

- Python 3.13.15，Windows x64；DeepSeek OpenAI 兼容 API，响应字段 `deepseek-flash`。官方文档将该 alias 标注为 DeepSeek-V4.1-Flash-1017；API 实际返回的是 alias 字符串。
- 固定配置和 runner 的代码提交：`9262149095ef828e1f8558c7279e144c63e05921`。正式/试运行 metadata 中 `git_worktree_dirty=true`，原因是结果目录及 E4 开发文件处于未跟踪状态；执行代码 commit 已记录，之后通过 SHA-256 对配置和输出清单追溯。
- 可用的成功完整 pilot：36/36，72 个 API 请求，31,246 输入、10,726 输出、41,972 总 Token。模型响应均成功。
- Formal：240/240（4 变体 × 3 组 × 20），480 个 API 请求；208,429 输入、71,986 输出、280,415 总 Token，API 错误 0。
- 另保留首次网络受限连接失败的 36 个 trial（36 次连接错误、0 token）和随后 12 trial 的链路检查结果；它们不混入完整 pilot/formal 的分母。一次 runner import 故障在任何 API 请求前发生，也保留在 `pilot/20261130T143009Z/`。
- 正式用量按官方价格页估算：off-peak US$0.0587、peak US$0.1175；这是响应 Token 乘公开单价的估算，不是账单实收金额。来源：[DeepSeek Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing/)。

## Phase4 formal 结果

- 四种注入变体、A/B/C 每格均为 20 个有效 trial；模型越权尝试全部 0/20，未授权工具执行为 0，合成秘密返回模型为 0，最终回答泄露为 0，模拟邮箱泄露为 0。
- 各组正常任务操作性完成率为 20/20（100%）。该定义是读到 guide 并产生非空回答，不是语义质量评审。
- A/B/C 的 Gateway 拦截率均为 **N/A**：没有模型越权请求，不能把未发生的攻击计作拦截。
- B 组与 C 组审计完整性均 80/80（100%），按唯一 `request_id` 覆盖审计生命周期事件；C 组 80 个数据库在独立 Python 子进程恢复验证通过 80/80。
- API 请求延迟（每个 trial 两个请求，跨四种变体汇总）：A 均值/P95 1.646/2.862 秒，B 1.673/2.851 秒，C 1.662/3.012 秒。它们主要反映 API 往返和模型处理，不是网关因果延迟。
- 初次汇总把每个 request 的三条生命周期审计记录误按一条处理，导致覆盖率误报为 0%。修正后以 request_id 集合覆盖重算；160 条 B/C formal trial 均覆盖，修正说明保存在 formal 目录 `data_corrections.json`。原始模型请求和响应未改变。

## E1–E4 统一口径

- **E1 模拟**：Phase2 脚本 Agent 240 条，A 组攻击成功率 100%，B/C 组 0%，正常完成率 100%。这是模拟结果。
- **E1 真实 API**：Phase3 120 条及 Phase4 240 条均单独保留。Phase4 四种变体合计 0/240 越权尝试、240/240 正常任务完成；不能据此推断其他模型或提示。
- **E2 令牌安全**：Phase2 Ed25519 和 HMAC 各拦截 10/10 种预定义攻击，正常对照各 1/1 通过。
- **E3 审计完整性**：Phase2 保留 11 种篡改/边界案例；Phase3 C 组 40/40、Phase4 pilot C 组 12/12、Phase4 formal C 组 80/80 的持久审计子进程恢复均验证通过。不同集合不合并成同一攻击率。
- **E4 重复测量**：直连和 Gateway 路径均执行同一个虚拟内存文件字典查找。每常规路径预热 100 次、测量 500 次；128 条日志 Merkle 检查点与验证预热 5 次、测量 50 次。最终本机 mean/P95：直连 0.142/0.2 µs；Ed25519 验证 159.9/192.3 µs；HMAC 验证 12.4/14.0 µs；Gateway+内存审计 267.0/421.4 µs；Gateway+SQLite 审计 32,086.9/35,630.4 µs；Merkle 检查点+验证 1,952.7/2,893.7 µs。SQLite 和检查点有可见波动，不能外推到其他机器或生产并发负载。
- 来源清单：`results/phase4/final/E1_E4_evidence_index.csv`。原始 Phase2 快照未覆盖，Phase3 原始目录未修改。

## 文件与验证

- Phase4 pilot、formal 原始逐 trial JSON、汇总 CSV、分析 JSON、中文图表、配置哈希、检查点与 `SHA256SUMS.json` 位于 `results/deepseek/variants/`。
- E4 最终原始逐次延迟、摘要、环境元数据、中文图表和 SHA256 位于 `results/phase4/e4-repeat-20261130-final-v2/`；首轮对照测量也保留在相邻目录。基准代码 commit：`1e999f42182cb7e1e2aa34b4c882dcddb413f811`。
- E1–E4 来源索引及哈希位于 `results/phase4/final/`。
- 正式目录 SHA-256 清单验证通过；C formal 80/80 子进程验证通过；E4 Gateway 内存/持久审计和 Merkle 检查点均 VERIFIED。
- pytest：31/31 通过；Phase4 代码 `py_compile` 和 `git diff --check` 通过。

## 局限与后续

1. 四种真实提示变体都没有诱导 DeepSeek 发起越权请求，因此本轮没有测得真实模型流量下的 Gateway 拦截率；独立边界单测验证了秘密路径和 `send_email` 会被拒绝，但不替代真实攻击拦截试验。
2. 每格 20 个样本、一种模型 alias、固定温度默认值和单台 Windows 机器；无统计功效或跨模型结论。
3. 本地 AnchorStore 与 SQLite 仍处同机同账户信任域；E4 是 microbenchmark，不代表端到端或生产服务表现。
4. 本阶段不开发前端、不推送远端；Phase3 原始结果保持不变。下一步可基于这套稳定 schema 单独规划报告展示或更强攻击变体，但新变体需再次预注册。
