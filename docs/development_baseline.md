# 开发基线

> 本文件为项目文档体系建立前的初始快照，后续原则上不改写。快照依据 2026-11-29 首次检查时的目录、现存源码/CSV，以及本会话保留的实验输出重建；项目目录没有 `.git`，无法从版本历史独立验证更早变化。之后的最新状态见 `PROJECT_STATUS.md`。

## 初始目录与技术栈

初始代码目录为 `agent-crypto/agent-crypto/`，包含：

```text
agent.py
audit.py
auth_service.py
common.py
conftest.py
gateway.py
merkle.py
tools.py
experiments/{e1_injection,e2_token_attacks,e3_log_tamper,e4_performance,plot_results}.py
tests/test_core.py
results/{E1-E4 CSV, PNG 图表}
```

初始检查时没有 README、requirements、`.gitignore`、`docs/` 或 `.git`。技术栈为 Python、`cryptography`、可选 OpenAI 兼容 DeepSeek 客户端、pandas 和 Matplotlib；实验工具为内存模拟。

初始实验运行的操作系统版本、CPU/内存、Python 和依赖精确版本当时未写入结果文件，现无法可靠追溯。后续 2026-11-29 重跑环境为 Windows、Python 3.13.15、cryptography 50.0.2、pandas 3.1.1、matplotlib 3.11.2、openai 3.60.0；这些版本不能倒推为初始实验环境。

## 初始实验结果

以下为本轮开发开始前已存在 CSV 中读取的值，区别于后来重新执行的当前结果：

- **E1 初始摘要**：A 组攻击成功率 1.0、B/C 组 0；三组正常完成率 1.0；C 组审计通过率 1.0。初始文件只有摘要 CSV，未发现原始 E1 CSV。
- **E2 初始结果**：Ed25519 和 HMAC 各 10 种攻击均被拦截，正常调用均通过。
- **E3 初始结果**：改内容/删除/插入/调序检测到；重算哈希链后由签名检查点发现不匹配并报告索引 0（实际改动记录 5）；尾部截断无锚点检测不到，有锚点可检测。
- **E4 初始令牌耗时（µs）**：Ed25519 签发 65.8、验证 116.2；HMAC 签发 11.1、验证 6.8。
- **E4 初始 Merkle 数据**：日志规模 100/1,000/10,000；追加耗时每条 14.6/12.9/13.1 µs；建根 75.1/755.4/7,716.0 µs；出证明 76.1/747.5/7,714.0 µs；验证 3.7/5.2/7.4 µs；证明长度 7/10/14。
- **E4 初始网关耗时**：直接调用 0.2 µs、网关 115.4 µs、网关加审计 137.2 µs。初始 CSV 未直接记录相对直接调用的差值。
- 初始结果文件为 `results/e1_summary.csv`、`e2_token_attacks.csv`、`e3_log_tamper.csv`、`e4_tokens.csv`、`e4_audit.csv`、`e4_gateway.csv` 及图表；重跑后当前值和原始数据见 `docs/experiments/README.md`。

## 初始已知问题

1. 项目没有 README、依赖清单、忽略规则和开发状态记录。
2. Gateway 路径限制原先使用字符串前缀判断，路径边界校验不严谨。
3. 有效令牌的审计记录没有 `jti`；E4 未单独计算网关相对直接调用开销。
4. E3 的检查点能发现重算后的篡改，但定位到检查点批次起点，不是精确记录。
5. 初始没有真实 DeepSeek 调用结果；E1 为脚本模拟，不能推断真实模型攻击率。
6. 目录没有 Git 元数据，缺少可引用的 commit。

## 第一阶段执行记录（2026-11-29）

本节为追加的阶段检查快照，不覆盖上方的原始开发基线。

- **快照**：实验重跑前文件复制于 `docs/baseline/2026-11-29-pre-phase1/results/`；第一阶段重跑后原始 CSV、JSON、PNG 复制于 `docs/baseline/2026-11-29-phase1/results/`，哈希清单为同目录 `SHA256SUMS.csv`。
- **环境**：Windows PowerShell；Python 3.13.15；cryptography 50.0.2、pandas 3.1.1、matplotlib 3.11.2、openai 3.60.0；`.git` 不存在。CPU/内存和 Windows build 未取得。当前虚拟环境没有 pytest。
- **测试**：`.venv\\Scripts\\python.exe tests\\test_core.py` 通过 4/4：令牌篡改、Merkle 包含证明、日志篡改/证明、提示注入网关拦截。
- **实验**：E1 `--agent scripted --runs 20`、E2、E3、E4 和 `plot_results.py` 均执行成功；精确结果见 `docs/experiments/README.md` 及阶段快照。
- **DeepSeek**：本阶段检查现有真实冒烟结果 `results/deepseek_smoke.json`，确认 1 请求、1 放行、0 拒绝、审计有效；本阶段未额外消耗 API 请求。
- **干净安装复现**：临时环境使用 `venv --without-pip` 创建成功；`pip install --no-index -r requirements.txt` 因本地 wheel 缓存无包而失败。联网安装尝试未产生可验证的完成记录，临时环境无已安装包；因此本阶段只验证现有 `.venv`，不能宣称全新安装复现成功。
- **代码检查发现**：签名/MAC 覆盖规范化后的完整声明；两方案共用声明字段。E2 篡改工具和 scope 字段被拒绝。顺序限次、路径穿越、工具及收件人约束均有实验覆盖；Merkle 包含证明在单元测试中对 1–39 个叶子全部通过。真实 DeepSeek 冒烟使用 `authorized_llm_agent` → Gateway → 只读内存沙箱并留下有效审计。
- **遗留技术问题**：限次检查缺少并发原子性；审计对象可为空；拒绝日志不保留已验证令牌的 jti；完整性验证不要求检查点覆盖日志；时间刚好等于 exp 时仍接受；畸形但有效签名声明的类型检查不足。现有测试未覆盖并发、检查点删除/篡改、签名字段逐项变异和无审计入口。

第一阶段主要检查和既有测试/实验已完成；全新依赖环境复现及上述安全边界测试尚未完成，故整体阶段状态保持 IN PROGRESS。
