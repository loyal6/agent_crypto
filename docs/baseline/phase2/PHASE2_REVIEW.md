# 第二阶段评审报告：工程复现与持久化审计

日期：2026-11-30（Asia/Shanghai）
阶段状态：**COMPLETED（按第二阶段验收清单）**
实验代码 commit：`56af617a0879836ae3b39c057caa4931f6ab12b3`
未推送：是；所有第二阶段提交保留在本地分支，由项目维护者按团队流程推送。

## 1. Git 版本管理情况

项目已有 Git 仓库、`main` 分支和 `origin` 指向 `https://github.com/loyal6/agent_crypto.git`；本阶段未重建仓库、未改写既有历史、未自动推送。当前仓库包含用户建立的 Phase1B 基线提交和本阶段本地提交。敏感扫描检查当前跟踪文件、暂存文件及可访问提交历史，未发现符合 API Key 格式检测的字符串或 PEM 私钥块。`.env*`、`*.pem`、`*.key`、SQLite 数据库/WAL 和临时文件均被忽略。提交敏感扫描不等于密钥管理；运行密钥仍须保护本机文件权限。

## 2. 干净环境安装情况

环境：Windows、Python 3.13.15、x64。复现 `python -m venv` 在中文项目 venv 路径及 ASCII venv 路径下均失败；Python traceback 指向 `ensurepip` 复制内置 `pip-26.2.1` wheel 到系统临时目录时的 `PermissionError: [Errno 13]`。因此没有证据表明中文路径是根因。将 `TEMP` 和 `TMP` 设置为可写目录后，两种 venv 路径都初始化成功，且均带 pip。

在新建环境中运行 `python -m pip install -r requirements-dev.txt` 成功；运行 pytest、`pip check` 和编译检查通过。沙箱默认的本地 PyPI 代理不可访问；依赖安装在允许使用配置索引/缓存的运行中完成。README 已提供常规安装、TEMP/TMP workaround 和 Python 3.13 Windows x64 精确依赖锁 `requirements-windows-py313.lock.txt`。

## 3. 审计日志持久化方案

保留原哈希链函数和原内存 `AuditLog`。新增 `SQLiteAuditStore`，将 canonical record、链 hash 及可查询字段写入主 SQLite 库。字段包括 log_id、request_id、jti、agent_id、tool/action、scope、requested_at、validation_result、execution_status、deny_reason、prev_hash 和 current_hash。Gateway 只保存参数摘要及完整令牌 SHA-256 指纹；不保存原始令牌、私钥或 API Key。

SQLite 使用事务保存单条记录及同批次检查点；写入失败时内存状态回滚，调用不会把失败写入当作成功审计。运行数据库及 WAL 文件由 `.gitignore` 排除。

## 4. 检查点持久化方案

检查点签名覆盖 checkpoint_id、批次 start/end/count、Merkle Root、哈希链 head、创建时间、签名算法和 key_id。算法为 Ed25519。检查点记录与日志保存在主 SQLite 库；签名私钥单独保存在 PEM 文件，公钥指纹作为 key_id。重启后重新加载私钥、公钥、日志及检查点，验证签名、Merkle Root、链头和覆盖范围。支持证明验证、导出检查点 JSON 和按历史 checkpoint_id 比对验证。

## 5. 外部锚点信任边界

新增 `AnchorStore` 接口及 `SQLiteAnchorStore` 实现，锚点检查点保存在独立 SQLite 文件中。日志、锚点不一致、锚点缺失、历史检查点失效会报告缺失/无效/未锚定状态；完整有效前缀但尾部被删除时，只有锚点可发现。不同 SQLite 文件不是共同事务：若一方写入已提交而另一方失败，系统检测不一致并停止信任，需人工恢复。AnchorStore 仍与日志处于同一用户、进程和机器，不抵抗本机/账户整体失陷；本阶段仅称为**持久化签名检查点及独立存储验证原型**，不是远程可信锚点服务。

## 6. 新增执行状态

Gateway 追加状态事件：PENDING → ALLOWED 或 DENIED → EXECUTED 或 FAILED。审计对象缺失、PENDING 写入失败、ALLOWED 意图无法持久化时不调用工具。执行成功但结果事件写入失败时返回 `executed: true` 和 `OUTCOME_UNKNOWN`；尽可能追加 unknown 事件。进程重启发现最后状态为 PENDING 时追加 FAILED（工具未启动）；若停在 ALLOWED 则追加 OUTCOME_UNKNOWN。网关从持久审计中恢复已消费 jti/tool 次数，避免服务重启后重放一次性令牌。未实现且不声称分布式 exactly-once。

## 7. 测试结果

| 测试 | 方法 | 结果 |
|---|---|---|
| 核心 pytest | `python -m pytest -q`（新环境） | 23 passed |
| 原测试直接入口 | `python tests/test_core.py` | 10/10 passed |
| 编译 | `python -m compileall -q agent.py gateway.py audit.py audit_store.py tests experiments` | 通过 |
| 依赖完整性 | `python -m pip check` | 无损坏依赖 |
| Git 差异格式 | `git diff --check` | 通过 |
| SQLite 写入/检查点失败 | 注入 entry、checkpoint、anchor 故障 | 无半条日志/检查点被标为成功；状态保持未锚定或拒绝执行 |
| 写入中进程退出 | 子进程在 SQLite 事务中 `os._exit` | 事务回滚；重开状态可验证 |
| 重启恢复 | 写进程退出后新进程加载 | 日志/密钥/checkpoint 验证通过；未完成请求转 OUTCOME_UNKNOWN |
| 篡改/截断 | 更新历史 record、删除锚定尾条 | 分别检测为 TAMPERED、MISSING |
| 重放恢复 | 新 Gateway 从持久 allow 事件恢复计数 | max_uses=1 的第二次调用拒绝；工具只执行一次 |

现有 E2 覆盖 Ed25519/HMAC 验签和超次重放；Merkle Tree、链覆盖和外部锚点仍由原测试和 E3 场景覆盖。

## 8. 实验数据位置

正式最终回归数据、图表、参数、软件版本、运行命令和 SHA256 清单在 `results/phase2-2026-11-30-1405/`。前两轮开发回归 `results/phase2-2026-11-30-1349/` 和 `results/phase2-2026-11-30-1353/` 均保留；以 1405 目录为最终阶段回归。E1 240 个脚本样本，A 组攻击率 100%、B/C 0%、正常任务完成 100%；E2 两种算法各拦截 10/10；E3 11 场景；E4 单轮直连 0.4µs、Gateway+审计 329.3µs。E1 是模拟实验，E4 是单机单轮测量。DeepSeek API 本阶段调用数为 0。

## 9. 当前安全局限

- 两个 SQLite 文件、签名 PEM 仍由同一机器/用户控制；本地组件分离不等于独立信任域。
- 日志库与 AnchorStore 不能使用一个原子事务；提交中断可能出现锚点超前或主库缺记录，系统检测后需人工恢复。
- PEM 私钥没有接入 Windows Credential Manager/硬件密钥；需要限制文件 ACL 并做好备份/轮换计划。
- Gateway 的互斥仍为进程本地；重启恢复 max_uses 不等于多进程原子消费。
- 外部工具副作用无法和 SQLite 审计共同事务；结果持久化缺失只能报告 OUTCOME_UNKNOWN，不能安全自动重试。
- 真实模型提示注入实验和前端均未开始。

## 10. 下一阶段计划与验收结论

第二阶段所有列明验收项已通过，状态为 **COMPLETED**。后续优先考虑远程不可变锚点及多进程事务型限次，再设计受控 DeepSeek E1 对照实验；真实模型只使用内存沙箱，按实验方案批准后调用 API。前端不在本阶段范围内。Git 提交只保留本地，没有推送远端。
