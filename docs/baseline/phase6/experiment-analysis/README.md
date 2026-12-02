# Experiment Analysis 截图说明

真实运行环境：FastAPI `127.0.0.1:8000` + Vite `127.0.0.1:5173`，Edge 登录后只读访问 `/analysis`。截图由 Edge CDP `Page.captureScreenshot` 生成，未使用设计稿或手工拼接。

## 四档响应式

每档 7 张，尺寸与文件前缀一致：

| 段落 | 内容 |
|---|---|
| `overview` | 顶部状态、5 个统计项、7 张实验卡 |
| `llm` | Phase3/Phase4 指标、样本覆盖图、对比表 |
| `llm-variants` | Phase4 四变体堆叠图与明细表 |
| `e5` | E5 受控模拟说明、A/B/C 卡片、场景柱状图 |
| `e5-scenarios` | A1/A2/A3 场景柱状图、场景说明与 summary.csv 明细表 |
| `evidence` | 证据 Explorer 来源、文件列表、默认折叠 JSON、结果组 ZIP |
| `conclusions` | 研究结论、实验局限与底部展示边界 |

- `analysis-1920x1080-*.png`：1920×1080
- `analysis-1366x768-*.png`：1366×768
- `analysis-1024x768-*.png`：1024×768
- `analysis-768x1024-*.png`：768×1024

## 证据下钻（1920×1080）

- `analysis-1920x1080-evidence-csv.png`：Phase3 `summary.csv`，6 行数据 × 26 列。
- `analysis-1920x1080-evidence-e5-csv.png`：E5 `summary.csv`，12 行数据 × 19 列。

两张截图展示真实 CSV 表格、文件 bytes/sha256 与读取时间；表格超宽时在容器内横向滚动，不压缩列。

## 验收记录

- 四档 `scrollWidth === clientWidth`：1920/1366/1024/768 分别为 1905/1351/1009/753。
- `localStorage.length=0`、`sessionStorage.length=0`，URL 不含 Token。
- 真实登录后 reload，`consoleErrors=[]`、`pageErrors=[]`。
- 未调用 DeepSeek，未运行 E5，未修改 `results/`。

截图中的加载时间来自当次真实读取，不作为固定值复用。
