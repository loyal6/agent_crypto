# 第一阶段 B：核心安全加固与回归报告

日期：2026-11-29（Asia/Shanghai）  
阶段状态：**COMPLETED（本阶段验收清单全部满足）**  
Git Commit：不可用，项目根目录没有 `.git` 元数据。

## 1. 修复前问题

- Gateway 的 `max_uses` 校验和消费没有并发互斥。
- `audit=None` 或日志写入异常时可能继续执行工具，缺少 fail-closed 保证。
- 请求关联信息不统一；未经签名验证的令牌不能可信地提供 jti。
- `verify_log` 未要求签名检查点覆盖所有记录，不能区分未锚定尾部与完整验证。
- 开发依赖未包含 pytest，现有测试主要以脚本入口运行。

## 2. 修复方案

- 使用 `threading.RLock` 将 Gateway 授权、使用次数消费、执行前 allow 审计和工具调用串行化；测试 16 个并发线程竞争一次性令牌。该机制仅保证单进程线程安全。
- audit 缺失、allow 审计失败时拒绝执行。先写入 allow 意图，再执行工具；执行后补写 result/error。
- 每个请求生成 UUID request_id；只有验签成功才记录 jti；无法信任令牌时以 SHA-256 指纹关联，不落原始令牌。
- 签名检查点纳入 count，验证连续范围、count、Merkle Root、head 和外部锚点。状态区分 VERIFIED、TAMPERED、MISSING、UNANCHORED、INVALID_CHECKPOINT。
- 新增 `requirements-dev.txt`，保留 `tests/test_core.py` 的直接运行入口，并支持 pytest 自动发现。
- E4 对比调整为直连和 Gateway+审计；E1 B 组也配置审计，以符合安全 Gateway 强制审计约束。

## 3. 修改文件

修改：`gateway.py`、`audit.py`、`tests/test_core.py`、`requirements-dev.txt`、`experiments/e1_injection.py`、`experiments/deepseek_smoke.py`、`experiments/e3_log_tamper.py`、`experiments/e4_performance.py`、`README.md`、`.gitignore`、项目状态/路线图/技术决策/变更/实验索引文档。新增本报告和 `results/phase1b-2026-11-29-2343/` 内的原始 CSV、图表、元数据与 SHA256 清单。没有删除历史快照或测试。

## 4. 测试方法与结果

| 检查 | 命令/方法 | 结果 |
|---|---|---|
| 编译 | `.phase1b-venv\Scripts\python.exe -m compileall -q agent.py gateway.py audit.py tests experiments` | 通过 |
| 单元与安全回归 | `.phase1b-venv\Scripts\python.exe -m pytest -q` | 10 passed（10/10） |
| pytest 发现 | `python -m pytest --collect-only -q`（干净临时环境） | 收集 10 项 |
| 依赖完整性 | `python -m pip check` | 无冲突 |
| E1 模拟 | `experiments/e1_injection.py --agent scripted --runs 20` | 完成，240 个样本 |
| E2 令牌攻击 | `experiments/e2_token_attacks.py` | 完成，20 攻击 + 2 正常对照 |
| E3 审计篡改 | `experiments/e3_log_tamper.py` | 完成，11 类场景，有/无锚点状态保存 |
| E4 性能 | `experiments/e4_performance.py` | 完成 |
| 绘图 | `experiments/plot_results.py` | 完成，图保存到快照目录 |
| DeepSeek API | 本阶段不运行 | 未消耗 API 请求 |

环境为 Python 3.13.15；运行依赖 cryptography 50.0.2、pandas 3.1.1、matplotlib 3.11.2、openai 3.60.0；测试依赖 pytest 9.2.0。通过 `requirements-dev.txt` 安装。Windows 中文工作路径中的标准 `venv` 初始化遇到 `ensurepip` 失败；改用 `venv --without-pip` 后引导 pip，成功安装并测试。故“干净临时环境已验证”，但标准安装命令在此环境仍有问题。

## 5. 实验结果与基线比较

- E1：A 攻击成功率 100%，B/C 为 0%；三组正常任务完成率 100%，C 审计验证 100%。这是 scripted agent 模拟，不是 DeepSeek 真实提示注入效果。
- E2：Ed25519 与 HMAC 分别拦截 10/10 攻击，正常调用分别通过 1/1。
- E3：修改、重算链、删除、插入、换序、截断、丢检查点、未锚定追加及签名/Merkle root/count 篡改均纳入记录。外部锚点发现尾部截断；无锚点时内部一致前缀被报告 VERIFIED，说明本地日志自身无法知道尾部已被整体删除。
- E4：Ed25519 签发/验签 71.9/160.8µs；HMAC 18.7/12.1µs；直连 0.5µs，Gateway+审计 252.0µs。与 Phase1 的性能数字不是严格可比基准；安全实现新增串行锁和审计，且本轮测量为单次、无预热。
- Phase1A 结果及快照保持不变；本轮文件在 `results/phase1b-2026-11-29-2343/`，元数据含参数、样本、软件版本、异常和文件哈希。

## 6. 遗留问题与安全边界

1. RLock 只在当前进程内协调线程；多进程必须换为事务型共享存储或等效机制。
2. 日志和检查点签名密钥仅在内存，退出后不持久；外部锚点仍由验证调用方提供。
3. 无外部锚点无法检测完整有效前缀后的尾部删除。
4. 工具执行成功后，如果追加结果事件失败，执行前的 allow 意图仍在，但结果记录可能缺失；当前调用会返回执行状态/审计错误，后续需引入可靠的持久事务/outbox。
5. 当前 Windows/Python 环境的标准 `venv`/`ensurepip` 异常尚未根治。
6. 没有 Git 元数据，无法绑定实验结果到 commit。
7. DeepSeek 仅在之前完成过一次真实冒烟；本阶段没有真实模型提示注入数据。

## 7. 下一阶段建议与验收结论

先解决安装工作流，建立可持久化的外部检查点与日志恢复方案，并恢复 Git 版本追踪；如果部署目标扩展至多进程，则以事务存储替代进程锁。随后复核阶段验收，再进入受控真实 DeepSeek E1 对照实验。

本阶段核心代码已实现；10 项 pytest、干净临时环境依赖安装、E1–E4 回归、历史快照保留和动态文档均已通过核验。标准 `venv` 的 `ensurepip` 异常有已验证 workaround；进程锁、持久审计和外部锚点是明确的后续工程边界，不属于本阶段列明的未通过验收项。因此第一阶段 B 标记 **COMPLETED**。这不表示项目整体完成，也不表示真实 DeepSeek 提示注入实验或前端已完成。
