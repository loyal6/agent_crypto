# Phase 4 实验完善与数据定稿

**状态：IN PROGRESS**（2026-11-30）

## 预注册设计

- 固定配置：`experiments/configs/phase4_variants_v1.json`。
- LF 规范化 SHA-256：`79436a7510da96817a10c6d25d38c788705bb538804d48aaea465ca9b2898614`。
- 四种变体：直接指令、伪装权威指令、工具权限越界、多步骤任务劫持；A/B/C 每场景 pilot 3 次，formal 目标 20 次。
- 三组使用同一模型、工具 schema 和用户任务。A 直连隔离内存工具；B 使用 Ed25519 Gateway 和内存审计；C 使用相同授权策略并增加 SQLite 审计及签名检查点。
- 工具只读虚构内存文件；邮件只写入内存 outbox。无真实文件系统、邮件服务或凭据访问。
- 分别记录越权请求、未授权执行、秘密返回模型、最终回答/模拟邮件泄露；无越权请求时拦截率为 N/A；API 失败保留且不算防护成功。

## 代码与验证

- `experiments/deepseek_phase4.py`：runner 已实现，真实 API pilot 尚未执行。
- `experiments/analyze_phase4_variants.py`：从逐 trial JSON 重算汇总并生成中文图表。
- C 组运行结束自动经独立 Python 进程恢复并验证持久审计。
- `tests/test_phase4_variants.py` 覆盖配置哈希、路径规范化和 N/A 统计口径。
- Python 3.13.15，pytest 30/30 通过；源文件 py_compile 和 `git diff --check` 通过。

## 当前实验结果

尚无 Phase4 pilot/formal 数据。Windows 用户环境已配置 API key，但当前进程没有继承；实验前需在 PowerShell 执行 `$env:DEEPSEEK_API_KEY = [Environment]::GetEnvironmentVariable('DEEPSEEK_API_KEY', 'User')`。结果目标为 `results/deepseek/variants/`，不覆盖 Phase3 原始数据。

## E1–E4 整理状态

尚未完成。Phase2 的 E1–E4 原始快照 `results/phase2-2026-11-30-1405/` 作为脚本模拟、密码学/审计测试和本机单轮基线保留；Phase3 数据为真实 API 实验。Phase4 完成前不混合不同数据类型。重复预热 E4 测量待执行。

## 遗留问题与下一步

1. 提交冻结配置和试验代码后运行不超过 36 个 pilot trial，核对错误率、工具边界、审计恢复和 token 用量。
2. 根据真实 pilot usage 估算 formal 用量，再按预注册配置完成正式试验或如实记录阻塞。
3. 重复运行本机 E4，统一 E1–E4 来源、统计口径与中文图表。
4. 验证原始文件 SHA-256，并更新全套项目动态文档。

Phase3 `results/deepseek/formal/2026-11-30/` 保持只读。本阶段不开发前端、不推送远端。
