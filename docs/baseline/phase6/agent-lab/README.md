# Phase6 · Agent Lab 截图基线

日期：2026-12-02

这些截图来自真实 FastAPI + Vite + Edge 浏览器页面。总览、配置、预检、确认、历史为真实后端只读状态；两张 `*-mock-result.png` 的运行结果由 CDP 拦截 run 请求后返回测试 fixture 生成，页面带橙色 `MOCK API · 测试响应，非正式实验` 横幅，**不是正式 DeepSeek 或 E5 实验结果**。

| 文件 | 内容 | 数据性质 |
|---|---|---|
| `1920x1080-agent-lab-overview.png` | 1920 选择实验 | 真实页面，只读 |
| `1366x768-agent-lab-overview.png` | 1366 选择实验 | 真实页面，只读 |
| `1024x768-agent-lab-overview.png` | 1024 选择实验 | 真实页面，只读 |
| `768x1024-agent-lab-overview.png` | 768 平板选择实验 | 真实页面，只读 |
| `1920x1080-agent-lab-config.png` | 真实 LLM 配置 | 真实页面，只读 |
| `1920x1080-agent-lab-preflight.png` | 预检 | 真实页面，只读 |
| `1920x1080-agent-lab-confirm-panel.png` | 运行确认边界 | 真实页面，只读 |
| `1920x1080-agent-lab-confirm-dialog.png` | 二次确认弹窗 | 真实页面，只读 |
| `1920x1080-agent-lab-mock-controlled-result.png` | 受控 E5 结果 | Mock API，非正式实验 |
| `1920x1080-agent-lab-mock-real-result.png` | 真实 LLM 结果 | Mock API，非正式实验 |
| `1920x1080-agent-lab-history.png` | 历史抽屉 | 真实 `/api/experiments` 只读 |
| `capture-summary.json` | 视口、溢出、console 与截图清单 | 工具生成 |

四档 `scrollWidth` 分别为 1905/1351/1009/753，均无横向溢出；`consoleErrors=[]`；页面与存储中未发现原始 Token。详细审查见 `PHASE6_AGENT_LAB_REVIEW.md`。

本阶段未执行真实 DeepSeek 调用，未执行 E5 正式运行；`live_calls_used` 为 0。
