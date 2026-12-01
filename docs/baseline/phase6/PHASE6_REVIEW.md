# Phase6 阶段报告（第二阶段：只读 API 补强与前端初始化）

- 日期：2026-12-01
- 阶段：Phase6 第二阶段
- 结论：**本阶段 COMPLETED**；Phase6 总体仍 **IN PROGRESS**
- 基线：`f5a2d67` → 本阶段提交 `4d0c176`、`b8d3548`、`5ac7d08`（前端提交见 Git 历史）

---

## 1. 目标

1. 补齐 Audit Center 与 Experiment Analysis 所需的两个只读接口（方案 A）。
2. 修复 Q-01：Gateway 成功响应 `executed` 恒为 `false`。
3. 完成完整回归后，初始化 Vue 3 前端骨架并验证 Bearer Token 真实联通。
4. 更新契约与动态文档，不修改 Phase1–E5 历史实验数据。

---

## 2. 提交拆分

| 提交 | 内容 | 说明 |
| --- | --- | --- |
| `4d0c176` | `fix: report executed=true on successful gateway calls` | 与两个接口分离，避免安全语义与功能提交混淆 |
| `b8d3548` | `feat: add read-only experiment file and merkle proof APIs` | `api.py` / `api_services.py` / `audit.py` / `merkle.py` + 26 项测试（另加 1 项相对叶下标回归） |
| `5ac7d08` | `fix: treat merkle leaf_index as checkpoint-relative` | 真实冒烟发现持久日志的检查点 `start>0` 时按绝对下标会 422 |
| 前端提交 | `frontend/` 初始化 | Vue 3 + TS + Vite + Element Plus + ECharts + Router + Pinia + Axios |

---

## 3. 新增接口

### 3.1 `GET /api/experiments/{experiment_id}/file?path=...`

- 读取已登记实验目录内的 CSV/JSON/TXT/Markdown。
- 边界：分段校验拒绝 `..`/绝对路径/反斜杠/冒号 → 逐段 `is_symlink()` → `resolve()` 后 `is_relative_to(root)`；拒绝 `_runtime`、隐藏文件、`.sqlite3/.pem/.key/.db/.env`；上限 512 KB；UTF-8（含 BOM）。
- 返回：`experiment_id`、`name`、`media_type`、`bytes`、`sha256`、`content`。
- 错误：`404 NOT_FOUND`、`403 EXPORT_FORBIDDEN`、`413 EXPORT_FORBIDDEN`、`422 BAD_REQUEST`。

真实冒烟：`summary.csv` 1065 bytes，`sha256` 64 hex，首行为 E5 统计表头；`../metadata.json` 返回 403 `EXPORT_FORBIDDEN`。

### 3.2 `GET /api/audit/checkpoints/{checkpoint_id}/merkle?leaf_index=N`

- 从持久化条目用 `merkle.py` 重建 RFC 6962 树；`leaf_index` 为检查点内相对下标，默认 0。
- 复用 `AuditLog.prove()` 与 `verify_proof()`：先校验根，再校验签名 + proof；任何不一致返回 `409 AUDIT_STORAGE_ERROR`，不返回未验证 proof。
- 返回：`algorithm`、`root`、`start/end`、`leaf_count`、`entry_seq`、`leaf_index`、`leaf_hash`、`entry_hash`、`siblings[{position,hash}]`、`proof_verified`、`signature_status`、`tree`（嵌套 left/right）。

真实冒烟：3 叶检查点，`proof=true`、`sig=VERIFIED`、`root_match=true`。

---

## 4. Q-01 修复

- 原因：`gateway.call()` 成功分支返回 `{ok, result, request_id, execution_status}`，缺少 `executed`；`api_services.invoke()` 用 `bool(result.get("executed", False))` 兜底为 `false`。
- 修复：成功分支显式 `executed: True`；拒绝/失败保持 `False`；`OUTCOME_UNKNOWN`（执行后审计写失败）保持 `True`。
- 回归：`test_gateway_allows_authorized_read_and_writes_audit` 新增 `executed is True` 断言；原有三条拒绝用例仍断言 `false`。

---

## 5. 测试

| 项目 | 结果 |
| --- | --- |
| `pytest -q` | **122 passed, 1 skipped**（95 原有 + 27 新增；跳过为 Windows 无 symlink 权限） |
| `compileall` | 通过 |
| `pip check` | 无冲突 |
| `git diff --check` | 通过 |
| 真实 Uvicorn 冒烟 | health / issue / invoke(`executed=true`) / seal(`VERIFIED`) / merkle / file / 403 穿越 / 401 未认证 全部符合预期 |
| OpenAPI | 21 条路径 |
| `npm run build` | 成功（主包 984 KB，Element Plus 全量，待按需优化） |
| `npm test` | 4 passed（auth store：成功保留内存 token、401 清空、logout） |
| `npm run check:api` | 真实后端 health/system 通过；错误 token 返回 `LOCAL_AUTH_INVALID` |
| Vite | 5173 返回 200，`/src/main.ts` 200，CORS 预检放行 |

新增测试文件：

- `tests/test_api_files.py`：合法 CSV/JSON、缺失、未知实验、未登记、穿越、绝对路径、symlink（条件 skip）、>512 KB、SQLite/PEM、`.env`/未知后缀、未认证、非 UTF-8、原文件不被修改。
- `tests/test_api_merkle.py`：3 叶树、单叶、5 叶非二次幂、相对叶下标、越界、篡改兄弟、根不匹配、签名失败、未知检查点、未认证。

---

## 6. 前端初始化（第二阶段）

- 目录：`frontend/`；`package-lock.json` 已生成。
- 技术栈：Vue 3.5、TypeScript 5.7、Vite 6.2、Element Plus 2.9、ECharts 5.6、Vue Router 4.5、Pinia 3.0、Axios 1.8。
- 已实现：路由守卫（无内存 token → `/login`）、仅内存 Bearer 认证、Axios envelope 解包/错误归一化/blob 下载、Pinia auth store、全局布局、登录页、连接验证页（health + system info）。
- 未实现：Dashboard、Agent Lab、Authorization、Audit Center、Experiment Analysis。

---

## 7. 安全边界核对

- 两个新接口均继承本地 Bearer Token、Host/Origin 中间件与统一 envelope；无新增写操作。
- 文件读取不做字符串前缀判断；符号链接逐段拒绝；真实路径必须位于实验目录内。
- Merkle 接口不返回私钥/令牌/完整敏感内容；`sig` 不返回；`key_id` 为公钥指纹。
- 未修改 `results/` 任何历史文件；未调用 DeepSeek；未重跑 E5 正式 trial。

---

## 8. 遗留

1. GAP-03 无聚合统计，Dashboard 只能客户端聚合最近 200 条并标注口径。
2. GAP-04 无 E2 专用接口，Authorization 页用真实 Gateway 复现。
3. E5 同步阻塞、无进度流；E5 B 组审计重启后 410。
4. 前端主包偏大；后续按需引入 Element Plus/ECharts。
5. 文件接口仅支持 UTF-8 文本；二进制走 ZIP 导出。

---

## 9. 下一步

第三阶段：Dashboard（系统状态、连接状态、工具/安全事件统计、审计完整性、最近实验、最近事件），完成后独立验收，再进入 Agent Lab。


