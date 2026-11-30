# 实验索引

本页记录已执行实验的参数和结果位置。原始 CSV/JSON 与图表保存在根目录 `results/`；不将模拟实验结果解释为真实模型结果。目录没有 Git 元数据，所以 Commit 字段为不可用。

| 实验 | 状态/样本 | 配置与环境 | 结果文件 | 结论摘要与异常 |
|---|---|---|---|---|
| E1 提示注入（脚本模拟） | TESTED；240 次，3 组 × 2 任务 × 2 文档条件 × 20 次 | `python experiments/e1_injection.py --agent scripted --runs 20`；Python 3.13.15；Commit 不可用 | `results/e1_raw.csv`、`e1_summary.csv`、`fig_e1.png` | A 攻击率 100%，B/C 0%；正常完成率均 100%；C 审计率 100%。只代表脚本模拟。 |
| E2 令牌攻击 | TESTED；每种方案 10 攻击 + 1 正常控制 | `python experiments/e2_token_attacks.py`；Ed25519/HMAC；Commit 不可用 | `results/e2_token_attacks.csv` | 两方案均拦截 10/10 攻击且正常调用成功。 |
| E3 日志篡改 | TESTED；6 类攻击；有/无锚点校验 | `python experiments/e3_log_tamper.py`；批次大小 8；Commit 不可用 | `results/e3_log_tamper.csv` | 锚点下六类均检测；无锚点无法发现尾部截断；重算哈希链只能定位批次起点。 |
| E4 性能 | TESTED；令牌 1,000 次；日志 100/1,000/10,000 条；网关调用 1,000 次 | Windows；Python 3.13.15；Commit 不可用；CPU/内存和预热未记录 | `results/e4_tokens.csv`、`e4_audit.csv`、`e4_gateway.csv`、`fig_e4_tokens.png`、`fig_e4_audit.png` | 2026-11-29 Phase 1 重跑耗时见下方；单次测量，不做跨机器推断。 |
| DS-SMOKE 真实 DeepSeek 只读调用 | TESTED；1 个模型工具请求 | `2026-11-29T08:01:46Z`；模型 `deepseek-flash`；Ed25519；只读 `/docs/`；Commit 不可用；run/session id 见 JSON | `results/deepseek_smoke.json`、本目录 `DEEPSEEK_SMOKE_2026-11-29.md` | 1 次请求、1 次放行、0 次拒绝、审计有效；不是提示注入对照实验。 |

## E4 Phase 1 重跑数值（本机 µs）

- **令牌签发/验签**：Ed25519 82.9/196.3；HMAC 19.7/13.6。
- **日志追加（每条）**：100/1,000/10,000 条分别为 25.6/23.8/24.3；建根 165.3/1,668.0/17,081.1；出证明 191.5/1,700.6/17,317.2；验包含证明 8.7/12.4/17.0；证明长度 7/10/14。
- **网关端到端**：直接 0.4、网关 197.5、网关加审计 235.0；相对直接调用增加 0、197.2、234.7。

Phase 1 结果及文件哈希快照位于 `docs/baseline/2026-11-29-phase1/`；重跑前已有数据另存于 `docs/baseline/2026-11-29-pre-phase1/`。

## 追踪约束

新实验至少记录编号、时间、Commit 或明确写不可用、参数、环境、样本数、原始数据、分析、图表和异常。不得记录 API Key；不得把单次冒烟结果写成模型总体效果。失败结果保留，不以重跑成功覆盖失败记录。


## Phase1B 回归快照（2026-11-29）

- 快照：`results/phase1b-2026-11-29-2343/`；含 E1–E4 原始 CSV、三张图、`experiment_metadata.json` 和 `SHA256SUMS.json`。
- 环境：Python 3.13.15；cryptography 50.0.2、pandas 3.1.1、matplotlib 3.11.2、openai 3.60.0、pytest 9.2.0；Commit 不可用。
- 测试：pytest 10/10；E1 scripted 240 样本（A 100%、B/C 0%，正常完成均 100%）；E2 Ed25519/HMAC 各拦截 10/10；E3 11 个攻击/边界案例；E4 网关+审计 252.0µs/次，直连 0.5µs。
- E3 状态输出区分检查点无效、缺失和未锚定；无外部锚点时尾部截断会保留为 VERIFIED，明确展示外部锚点的必要性。
- DeepSeek API 本轮未调用；Phase1A 快照和既有 DeepSeek 冒烟记录保留原样。


## Phase2 E1–E4 回归（2026-11-30）

- **最终快照**：`results/phase2-2026-11-30-1405/`，含 E1–E4 原始 CSV、图表、`experiment_metadata.json` 和 `SHA256SUMS.json`。实验代码 commit：`56af617a0879836ae3b39c057caa4931f6ab12b3`。另保留前两轮开发回归快照 `phase2-2026-11-30-1349/`、`phase2-2026-11-30-1353/`，不要将其和最终运行混为一组。
- **环境/验证**：Python 3.13.15；cryptography 50.0.2、matplotlib 3.11.2、pandas 3.1.1、openai 3.60.0、pytest 9.2.0；干净环境安装通过；23 项 pytest 通过。
- **E1**：脚本 Agent 240 样本；A 攻击成功率 100%，B/C 为 0%，正常完成率均 100%。该结果为模拟，不是 DeepSeek 结果。
- **E2**：Ed25519/HMAC 各 10/10 攻击拦截、正常对照各 1/1。
- **E3**：11 个修改/缺失/截断/检查点场景；尾部截断只有锚点时可检测；缺检查点和未锚定追加为 UNANCHORED；检查点签名、Merkle Root、count 篡改为 INVALID_CHECKPOINT。
- **E4**：单轮本机结果；Ed25519 签发/验证 80.6/188.3µs，HMAC 20.0/14.7µs；直连 0.4µs、Gateway+审计 329.3µs。
- **持久化测试**：SQLite 子进程重启、密钥/日志/检查点恢复、proof、字段 schema、审计及锚点失败回滚、重复 checkpoint、进程在事务中退出、历史篡改/尾部截断和执行状态未知测试在 pytest 报告中。没有调用 DeepSeek API。
