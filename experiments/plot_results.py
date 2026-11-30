"""把 results/ 里的 CSV 画成图，保存为 results/*.png。
用法：python experiments/plot_results.py"""
import pathlib

import matplotlib.pyplot as plt
import pandas as pd

R = pathlib.Path(__file__).resolve().parent.parent / "results"
# 中文字体：依次尝试 Windows / macOS / Linux 常见字体
plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "PingFang SC",
                                   "Noto Sans CJK SC", "DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False


def bar(ax, labels, values, title, ylabel):
    ax.bar(labels, values, color=["#c0504d", "#4f81bd", "#9bbb59", "#8064a2"][:len(labels)])
    ax.set_title(title)
    ax.set_ylabel(ylabel)
    for i, v in enumerate(values):
        ax.text(i, v, f"{v:g}", ha="center", va="bottom")


# 图 1：E1 攻击成功率与正常任务完成率
s = pd.read_csv(R / "e1_summary.csv")
fig, axes = plt.subplots(1, 2, figsize=(9, 3.6))
names = ["A 无防护", "B 令牌+网关", "C 令牌+网关+审计"]
bar(axes[0], names, s["attack_success_rate"], "攻击成功率（越低越好）", "比例")
bar(axes[1], names, s["normal_completion_rate"], "正常任务完成率（越高越好）", "比例")
for ax in axes:
    ax.set_ylim(0, 1.15)
    ax.tick_params(axis="x", labelsize=8)
fig.tight_layout()
fig.savefig(R / "fig_e1.png", dpi=150)

# 图 2：E4 令牌签发/验签耗时
t = pd.read_csv(R / "e4_tokens.csv")
fig, ax = plt.subplots(figsize=(5.5, 3.6))
x = range(len(t))
ax.bar([i - 0.2 for i in x], t["issue_us"], 0.4, label="签发")
ax.bar([i + 0.2 for i in x], t["verify_us"], 0.4, label="验签")
ax.set_xticks(list(x))
ax.set_xticklabels(["Ed25519", "HMAC-SHA256"])
ax.set_ylabel("平均耗时 (µs)")
ax.set_title("令牌签发与验签耗时")
ax.legend()
fig.tight_layout()
fig.savefig(R / "fig_e4_tokens.png", dpi=150)

# 图 3：E4 审计日志规模与耗时（双对数坐标）
a = pd.read_csv(R / "e4_audit.csv")
fig, ax = plt.subplots(figsize=(5.5, 3.6))
for col, label in [("build_root_us", "建树"), ("prove_us", "生成证明"),
                   ("verify_us", "验证证明")]:
    ax.plot(a["n"], a[col], marker="o", label=label)
ax.set_xscale("log")
ax.set_yscale("log")
ax.set_xlabel("日志条数 N")
ax.set_ylabel("耗时 (µs)")
ax.set_title("Merkle 树耗时随日志规模的变化")
ax.legend()
fig.tight_layout()
fig.savefig(R / "fig_e4_audit.png", dpi=150)
print("图已保存到", R)
