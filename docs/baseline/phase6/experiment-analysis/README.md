# Experiment Analysis 截图说明

真实运行环境：FastAPI `127.0.0.1:8000` + Vite `127.0.0.1:5173`，Edge 登录后只读访问 `/analysis`。截图由 Edge CDP `Page.captureScreenshot` 生成，未使用设计稿或手工拼接。

## 四档响应式

每档 8 张，尺寸与文件前缀一致：

| 段落 | 内容 |
|---|---|
| `overview` | 顶部统一说明、核心发现（真实 LLM / E5 两类） |
| `llm` | 02 真实 LLM 实验：Phase3/Phase4 分母、结果矩阵、当前结论 |
| `llm-variants` | 结果矩阵五行的完整视图（Phase3 注入行 + Phase4 四变体） |
| `e5` | 03 E5 受控攻击：A/B/C 水平执行对比、边界结果、精简指标表 |
| `e5-scenarios` | A1/A2/A3 × A/B/C 热力图、N0 正常读取条 |
| `evidence` | 04 原始证据：默认收起状态 |
| `conclusions` | 05 研究结论：三条结论、方法/局限折叠 |
| `evidence-expanded` | 展开后的 Evidence Explorer、文件列表与默认折叠 JSON |

- `analysis-1920x1080-*.png`：1920×1080
- `analysis-1366x768-*.png`：1366×768
- `analysis-1024x768-*.png`：1024×768
- `analysis-768x1024-*.png`：768×1024

## 证据下钻（1920×1080）

- `analysis-1920x1080-evidence-csv.png`：Phase3 `summary.csv`，6 行数据 × 26 列，默认显示前 6 列。
- `analysis-1920x1080-evidence-e5-csv.png`：E5 `summary.csv`，12 行数据 × 19 列，默认显示前 6 列。

两张截图展示真实 CSV 表格、文件 bytes/sha256 与读取时间；“显示全部 N 列”入口保留完整字段能力；表格超宽时在容器内横向滚动，不压缩列。

## 数据与验收

- 结果矩阵：Phase3 `60 / 0/60 / 60/60 / 0`；Phase4 四变体各 `60 / 0/60 / 60/60 / 0`。Phase3 总样本 120（60 注入 + 60 正常）。
- E5 执行：A `60/60`，B/C `0/60`；Gateway 拒绝 A `N/A`、B/C `60/60`；审计 A `0/80`、B/C `80/80`；C 恢复 `80/80`。
- 热力图：A1/A2/A3 × A/B/C 为 A `20/20`、B/C `0/20`；N0 `20/20` 单独展示。
- 四档 `scrollWidth === clientWidth`：1920/1366/1024/768 分别为 1905/1351/1009/753。
- `localStorage.length=0`、`sessionStorage.length=0`，URL 不含 Token。
- 真实登录后加载，`consoleErrors=[]`、`pageErrors=[]`。
- 未调用 DeepSeek，未运行 E5，未修改 `results/`。

截图中的加载时间来自当次真实读取，不作为固定值复用。
