# 第一阶段项目检查

日期：2026-11-29。检查目录：`agent-crypto/agent-crypto/`。没有 Git 元数据，因此代码版本/Commit 不可用。

## 运行结果

- **现有测试**：执行 `.venv\Scripts\python.exe tests\test_core.py`，4/4 通过：令牌签名与篡改、Merkle 包含证明、日志篡改与包含证明、提示注入经网关阻断。
- **E1**：脚本模拟，`--runs 20`；每组/任务/文档状态单元各 20 次，共 240 次。A 攻击成功率 100%；B/C 为 0%；正常完成率均 100%；C 审计通过率 100%。不是 DeepSeek 结果。
- **E2**：Ed25519、HMAC 各测 10 种攻击及 1 个正常对照；每种方案攻击拦截 10/10，正常对照通过。
- **E3**：改内容、重算哈希、删除、插入、调序、截断六种场景。有外部锚点时全部检测；无锚点时尾部截断未检测。重算哈希报告批次起点 0，实际改动记录 5。
- **E4**：命令成功；最新数值见 `docs/experiments/README.md`。测量没有预热或多轮统计，硬件信息未取得，不作生产性能结论。
- **图表**：`experiments/plot_results.py` 成功重建 E1/E4 图表；对应 PNG 与 CSV 一并快照。
- **真实 DeepSeek 检查**：核对现存 `results/deepseek_smoke.json`，一次真实 `deepseek-flash` 只读工具调用经网关放行，0 拒绝，审计通过。本阶段没有重复调用 API。

## 代码检查清单

| 检查项 | 结果 | 依据/限制 |
|---|---|---|
| Ed25519 与 HMAC 声明结构是否统一 | 通过 | 两者均对 `canon(claims)` 的同一 JSON 声明字节签名/MAC；声明含 sub、tools、constraints、iat、exp、jti、max_uses。 |
| 修改授权字段能否通过验签 | 当前攻击未通过 | E2 修改 tools 与 constraints 后沿用旧签名，Ed25519/HMAC 均拒绝。尚未逐字段穷举。 |
| 工具名、路径和收件人范围 | 基本覆盖 | 网关核对令牌授权工具与注册表；规范化路径并作目录边界判断；E2 有工具、越权路径、路径穿越、收件人用例。无额外 fuzz/Windows 真文件系统验证（工具均为内存模拟）。 |
| 一次性使用与重放 | 顺序场景通过，并发未通过审查 | `jti + max_uses` 顺序检查可拒绝第二次调用；`uses` 是普通字典，检查与递增无锁，不保证并发请求原子性。 |
| 失败调用是否写日志 | 有 AuditLog 时写入 | TokenError 拒绝和工具异常会调用 `_log`；但 `audit=None` 允许工具执行而不记录。拒绝时即使签名验证成功，`jti` 仍记录为 null。 |
| 是否存在绕过审计的执行路径 | 存在 | Gateway 默认 `audit=None`；E1 A 组还刻意直接执行沙箱以作无防护对照。安全运行入口必须强制 Gateway 和 AuditLog。 |
| Merkle 包含证明 | 已验证正常输入 | 单元测试覆盖 1–39 叶子及错误叶子拒绝；没有畸形证明结构测试。 |
| 检查点/日志完整性 | 已测基本篡改，存在覆盖缺口 | 签名检查点本身由进程随机密钥创建；未外存。`verify_log` 未要求 checkpoint 覆盖每条日志，空 checkpoint 列表无锚点时可能让完整链通过；E3 未覆盖删 checkpoint、改 root/sig、整体重建等攻击。 |
| 实验入口及复现 | 当前 `.venv` 成功 | 现有测试和 E1–E4均运行成功；pytest 未安装。全新环境依赖安装没有验证成功，E4 无预热/多轮/硬件记录。 |
| DeepSeek 工具调用链 | 一次调用已验证 | `authorized_llm_agent` 将函数请求回调到 Gateway；真实冒烟运行时 Gateway 仅注册只读沙箱工具，审计得到一条 allow 记录。还没有真实提示注入重复实验。 |

## 基线文件

- 重跑前数据与图表：`docs/baseline/2026-11-29-pre-phase1/results/`。
- 本阶段数据与图表：`docs/baseline/2026-11-29-phase1/results/`。
- 本阶段快照 SHA-256：`docs/baseline/2026-11-29-phase1/SHA256SUMS.csv`。
- 当前最新 CSV/图表仍在 `results/`；分析摘要见 `docs/experiments/README.md`。

## 环境与未完成项

Python 3.13.15；cryptography 50.0.2；pandas 3.1.1；matplotlib 3.11.2；openai 3.60.0；Windows PowerShell。CIM 查询拒绝访问，因此 Windows build、CPU 和内存未获知。当前环境没有 pytest，使用测试文件自带的直接运行入口。

尝试创建临时隔离环境并通过 `pip install --no-index -r requirements.txt` 验证干净安装，但本地没有相应 wheel，失败；在线安装尝试在隔离目录没有留下包，也没有返回可核验的完成状态。临时目录已清理。故全新依赖安装仍未验证。

优先技术债务：并发限次；强制审计不可选；拒绝日志保留已验证 jti；检查点覆盖和外部锚定；exp 边界（当前 `clock() > exp`，恰好等于 exp 时仍接受）；签名声明结构校验；E3 缺少检查点移除/篡改/重建用例；E1 缺少真实尝试率指标；E4 需预热、重复和分位数。
