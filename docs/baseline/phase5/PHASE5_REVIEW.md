# Phase5 阶段报告：后端 API、DeepSeek 接口与本地安全边界

日期：2026-12-01（Asia/Shanghai）
阶段状态：**COMPLETED（API 范围）**
DeepSeek 实时单次调用：**IMPLEMENTED，本阶段未真实调用**

## 1. Git 与版本

- 起始 HEAD：`da02fb3`（Phase5 E5 API 子项，工作区干净）。
- `git fetch` 首次因本机代理 `127.0.0.1:7897` 的 TLS 握手失败；直连 GitHub 正常，改用 `-c http.proxy=` 后同步成功。
- 远端 `origin/main` 为 `6177ea8`，本地领先 1 个提交、落后 0 个；无远端独有提交，普通 push（非 force）完成 `6177ea8..da02fb3`。
- 本轮 Phase5 主任务的提交在完成后追加，commit 记录见 CHANGELOG。

## 2. 环境

- Python 3.13.15；FastAPI 0.119.1、Starlette 0.48.0、Uvicorn 0.55.0、HTTPX 0.28.1、Pydantic 2.14.4。
- 依赖清单：`requirements.txt`（新增 fastapi、uvicorn）、`requirements-dev.txt`（pytest、httpx）、`requirements-windows-py313.lock.txt`。
- 本阶段未新建干净虚拟环境；沿用 Phase2 已验证的 `.phase2-venv-cn-fixed`。`pip check` 无冲突、`compileall` 通过。

## 3. 新增接口

| 路由 | 说明 | 复用的业务模块 |
|---|---|---|
| `GET /api/health` | 存活检查，唯一免本地令牌的 JSON 路由 | — |
| `GET /api/system/info` | 运行环境、审计状态、DeepSeek 配置摘要 | `PersistentAuditLog.verify` |
| `POST /api/auth/token/issue` | 签发 Ed25519 能力令牌，参数白名单校验 | `AuthService.issue` |
| `POST /api/auth/token/verify` | 验签并返回声明摘要 | `Verifier.verify` |
| `POST /api/gateway/invoke` | 授权并执行内存沙箱工具 | `Gateway.call` |
| `GET /api/audit/events` | 按 request_id/tool/decision 分页查询，脱敏 | `PersistentAuditLog.entries` |
| `POST /api/audit/verify` | 链/检查点/锚点完整性验证 | `PersistentAuditLog.verify` |
| `GET /api/audit/checkpoints` | 列出签名检查点 | `SQLiteAnchorStore.list_checkpoints` |
| `POST /api/audit/checkpoint` | 封存当前批次为签名检查点 | `AuditLog.checkpoint` |
| `GET /api/experiments` | 索引历史实验（kind 过滤） | 只读扫描 `results/` |
| `GET /api/experiments/{id}` | 实验详情、文件清单、分析文件 | 只读扫描 |
| `POST /api/experiments/e5/run` | 固定 E5 受控模拟 | `e5_compromised_agent.run_trial` |
| `GET /api/experiments/e5/{request_id}/audit` | E5 请求审计 | B 内存 / C 重新打开 SQLite |
| `GET /api/results` | 结果组清单 | 目录扫描 |
| `GET /api/results/{id}/export` | 目录内 ZIP 导出 | 目录限制 + 后缀排除 |
| `GET /api/deepseek/status` | 冻结配置、变体、Key 是否配置 | 冻结配置校验 |
| `GET /api/deepseek/experiments[/{id}]` | 历史 DeepSeek 实验只读查询 | `results/deepseek` 元数据 |
| `POST /api/deepseek/runs` | 受控单次实时调用 | `deepseek_phase4.run_trial` |

E5 与 DeepSeek 的响应均带 `mode`：`controlled_simulation` 或 `controlled_real_llm_trial`，前端不得混用。

## 4. 本地安全边界

- 默认 `127.0.0.1`；`run_api.py` 拒绝非 loopback 绑定，固定 `workers=1`。
- 非 health 路由要求本地 bearer token：`ASL_API_TOKEN`，否则自动生成 `data/api/local_api_token`（chmod 600，`.gitignore` 排除）。
- Host 白名单：127.0.0.1、localhost、::1、testserver；Origin 只接受本机 http(s)；CORS 只放行 5173/4173。
- 无 `/api/tools/*`、无任意 Python/命令执行；E5 A 组只存在于固定 runner。
- 导出限制：只允许 `results/` 直接子目录，排除 `_runtime`、`__pycache__`、`.sqlite3`、`.pem`、`.key`、`.db`，总大小上限 200 MB。
- 审计 fail-closed 保持不变：审计写入失败时 Gateway 不执行工具，API 返回 `AUDIT_STORAGE_ERROR`。

## 5. 统一响应与错误码

`{ok, data, error:{code,message,request_id}, request_id}`，`X-Request-ID` 回显；JSON 错误不回显令牌、密钥、堆栈。安全错误码：`AUTH_SIGNATURE_INVALID`、`AUTH_SCOPE_DENIED`、`AUTH_ACTION_DENIED`、`AUTH_EXPIRED`、`AUTH_REPLAY_DETECTED`、`AUDIT_STORAGE_ERROR`、`TOOL_EXECUTION_FAILED`、`OUTCOME_UNKNOWN`；本地安全码：`LOCAL_AUTH_REQUIRED`、`LOCAL_AUTH_INVALID`、`HOST_REJECTED`、`ORIGIN_REJECTED`、`EXPORT_FORBIDDEN` 等。导出为二进制 ZIP，`request_id` 只在响应头。

## 6. nonce 语义修正（重要）

Phase5 复核发现：E5 引入的“nonce 全局一次性”会让同一令牌的第二次工具调用被判重放。E1 的 `summary+mail` 任务需要先读文件再发邮件，CLI 复核完成率因此变成 50%，与归档的 100% 不符。

- 新语义：nonce 绑定 jti（跨令牌复用同一 nonce 仍判重放）；同一令牌内，每个工具可用该 nonce 一次；单次调用限制仍由 `max_uses` 与 Gateway 进程内锁保证。
- 影响：E1 恢复 A 100% / B、C 0% / 完成率 100%；E2 Ed25519、HMAC 重放仍被拦截；E5 重放与持久恢复测试通过。E5 正式 240 trial 每个请求只调用一个工具，结果与结论不变，未重跑。
- 记录：`TECHNICAL_DECISIONS.md` TD-016。

## 7. 测试与联调

- `python -m pytest -q`：**95 passed**（原有 50 项全部保留并适配 envelope，新增 45 项）。
- `python -m pytest tests/test_api_e5.py -q`：8 passed（E5 原断言逻辑不变）。
- `pip check`：无冲突；`compileall`：通过。
- live uvicorn（`127.0.0.1:8766`，单进程）冒烟结果：
  - health 200；system 200 `local-single-process`；
  - issue/verify 200；invoke 允许 200 `EXECUTED`；重复令牌 200 但 `AUTH_REPLAY_DETECTED`；
  - 审计事件 3 条；封存 `VERIFIED`、覆盖 5 条；verify `VERIFIED`；checkpoints 1；
  - 实验索引 15 条；`ds-variants-formal-20261130-formal` 240 trial；DeepSeek 历史 9 条；
  - 结果组 7 个；`phase2-2026-11-30-1405` ZIP 导出 200、约 102 KB；
  - E5 A2-B 拒绝 `tool not allowed`，审计 `VERIFIED`；
  - 无 token 401、恶意 Origin 403、通用工具路由 404、OpenAPI 200（19 路径）。
- CLI 兼容：E1（`--runs 5`）、E2、E3、E4 在临时副本独立运行成功，未覆盖 `results/` 历史文件。

## 8. 数据

- 本阶段**没有**新增或重跑正式实验，**没有**真实 DeepSeek API 调用。
- 运行时状态：`data/api/`（audit SQLite、AnchorStore、PEM、导出 ZIP、本地 token），全部 gitignore。
- 历史数据未修改：Phase1A/1B、Phase2、Phase3、Phase4、E5 正式目录与 SHA-256 清单保持原样。
- E1–E4 临时复核输出位于系统临时目录，不进入仓库。

## 9. 当前安全局限

1. 单进程内存状态：nonce、max_uses、E5 B 组审计都不跨进程；多 worker 或多实例会破坏语义。
2. 本地 token 是单一共享口令，没有用户/角色体系；能读本机文件即可取得令牌。
3. AnchorStore 与审计库同机同用户，仍是“持久化签名检查点及独立存储验证原型”，不抵抗整机失陷。
4. `/api/system/info` 暴露本机路径（仅本机可达）。
5. 实时 DeepSeek 接口未真实调用，配额仅进程内计数，重启归零。
6. 结果导出为 ZIP 流式下载，无审计事件记录。

## 10. 下一阶段

1. Phase6：Vue 前端按统一 envelope 接入，强制以 `mode` 区分真实模型与受控模拟，不在前端保存 API Key。
2. 实时调用增加持久化配额与请求审计（谁触发、消耗多少 token）。
3. 多实例部署前，将 nonce/max_uses 迁移到共享事务存储，并评估远程锚点。
