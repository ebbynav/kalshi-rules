"""Figures of the final report, from results/final/numbers.json. Writes docs/final_fig{1,2,3}.svg (and .png).
Fig 1: (A) dev, old pipeline against the robust I/O layer; (B) held-out test accuracy of C1, C2, C4 with 95% CIs.
Fig 2: whole events, E1 direct against E4 spec + code, by number of contracts in the event.
Fig 3: accuracy against tokens per contract, every method and model on the held-out test split."""
import json
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from config import ROOT

C1, C2, C4, INK, INK2, GRID = "#2a78d6", "#009e73", "#eb6834", "#0b0b0b", "#52514e", "#e6e5e0"
COL = {"C1_direct_r": C1, "C2_cot_r": C2, "C4_spec_code_r": C4, "E1_direct": C1, "E2_cot": C2, "E4_spec_code": C4}
LAB = {"C1_direct_r": "C1 direct", "C2_cot_r": "C2 chain of thought", "C4_spec_code_r": "C4 spec + code",
       "E1_direct": "E1 direct, whole event", "E2_cot": "E2 chain of thought, whole event", "E4_spec_code": "E4 spec + code, whole event"}
plt.rcParams.update({"font.family": "sans-serif", "font.sans-serif": ["Arial", "Helvetica", "DejaVu Sans"],
                     "svg.fonttype": "path", "font.size": 8.5, "text.color": INK, "axes.labelcolor": INK2,
                     "xtick.color": INK2, "ytick.color": INK})
N = json.loads((ROOT / "results" / "final" / "numbers.json").read_text())
MODELS = [k for k in N if not k.startswith("_")]
OUT = ROOT / "docs"

def clean_axes(ax, grid="x"):
    ax.grid(axis=grid, color=GRID, lw=0.8); ax.set_axisbelow(True)
    for s in ["top", "right", "left"] if grid == "x" else ["top", "right"]:
        ax.spines[s].set_visible(False)
    ax.spines["bottom"].set_color(GRID)
    if grid == "y":
        ax.spines["left"].set_visible(False)
    ax.tick_params(length=0)

def pct_axis(ax, lo=0, hi=100, step=25):
    ax.set_xlim(lo, hi + 3); ax.set_xticks(range(lo, hi + 1, step)); ax.set_xticklabels([f"{t}%" for t in range(lo, hi + 1, step)])

def save(fig, name):
    fig.savefig(OUT / f"{name}.svg", bbox_inches="tight", pad_inches=0.02, transparent=True)
    fig.savefig(OUT / f"{name}.png", dpi=220, bbox_inches="tight", pad_inches=0.02, facecolor="white")
    plt.close(fig)
    print("wrote", OUT / f"{name}.svg")

def fig1():
    fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 2.7), gridspec_kw={"width_ratios": [1, 1], "wspace": 0.55})
    # A: dev, old strict (open) -> robust strict (filled), same items
    rows = []
    for m in MODELS:
        for k, v in (N[m].get("dev_validation") or {}).items():
            if k in COL:
                rows.append((f"{m}, {LAB[k].split(' ')[0]} ({v['n']})", k, 100 * v["old_strict"], 100 * v["new_strict"]))
    for y, (lab, k, old, new) in enumerate(rows[::-1]):
        a.annotate("", xy=(new, y), xytext=(old, y), arrowprops=dict(arrowstyle="-|>", color=GRID, lw=1.6, shrinkA=4, shrinkB=5))
        a.scatter([old], [y], s=40, facecolor="white", edgecolor=COL[k], lw=1.6, zorder=3)
        a.scatter([new], [y], s=40, color=COL[k], edgecolor="white", lw=1.0, zorder=4)
        a.text(103, y, f"{new - old:+.0f}", va="center", fontsize=7.8, color=INK2)
    a.set_yticks(range(len(rows))); a.set_yticklabels([r[0] for r in rows[::-1]]); a.set_ylim(-0.6, len(rows) - 0.4)
    pct_axis(a); clean_axes(a)
    a.set_title("(A) Dev: old pipeline (open) to robust I/O layer", loc="left", fontsize=8.8, pad=8)
    # B: held-out test accuracy with event-clustered 95% CI
    rows = []
    for m in MODELS:
        t = N[m].get("test") or {}
        for k in ("C4_spec_code_r", "C2_cot_r", "C1_direct_r"):
            x = (t.get("methods") or {}).get(k)
            if x:
                rows.append((m, k, x))
    ylab, y = [], 0
    for m in MODELS[::-1]:
        rs = [r for r in rows if r[0] == m]
        if not rs:
            continue
        for _, k, x in rs:
            if x["lo"] is not None:
                b.plot([100 * x["lo"], 100 * x["hi"]], [y, y], color=COL[k], lw=1.4, alpha=0.55, solid_capstyle="round")
            b.scatter([100 * x["acc"]], [y], s=34, color=COL[k], edgecolor="white", lw=1.0, zorder=3)
            ylab.append((y, f"{LAB[k].split(' ')[0]}"))
            y += 1
        b.text(50.3, y - 0.25, f"{m}, {rs[0][2]['n']} items, {rs[0][2]['events']} events", ha="left", va="bottom", fontsize=7.8,
               color=INK, fontweight="bold")
        y += 0.9
    b.set_yticks([p for p, _ in ylab]); b.set_yticklabels([l for _, l in ylab], fontsize=7.6); b.set_ylim(-0.6, y - 0.4)
    b.tick_params(axis="y", pad=2)
    pct_axis(b, 50, 100, 10); clean_axes(b)
    b.set_title("(B) Held-out test, strict, 95% CI", loc="left", fontsize=8.8, pad=8)
    for k in ("C1_direct_r", "C2_cot_r", "C4_spec_code_r"):
        b.scatter([], [], s=34, color=COL[k], label=LAB[k])
    fig.legend(*b.get_legend_handles_labels(), loc="lower center", bbox_to_anchor=(0.5, -0.08), ncol=3, frameon=False, fontsize=8)
    save(fig, "final_fig1")

SIZES = [("6 (weather)", "6\nweather"), ("7 to 30", "7 to 30\necon., fin."), ("31 to 70", "31 to 70\nS&P 500")]

def fig2():
    have = [m for m in MODELS if (N[m].get("events") or {}).get("by_size")]
    if not have:
        print("fig2: no event results yet"); return
    fig, axes = plt.subplots(2, len(have), figsize=(2.45 * len(have) + 0.4, 3.05), squeeze=False, sharey="row",
                             gridspec_kw={"hspace": 0.55, "wspace": 0.12})
    for j, m in enumerate(have):
        bs = N[m]["events"]["by_size"]
        meths = [k for k in ("E1_direct", "E2_cot", "E4_spec_code") if k in bs]
        w = 0.8 / len(meths)
        for row, (metric, f) in enumerate([("wrong contracts", lambda x: 100 * (1 - x["acc"])),
                                           ("events with any wrong contract", lambda x: 100 * (1 - x["all_correct"]))]):
            ax = axes[row][j]
            for i, k in enumerate(meths):
                for xi, (sz, _) in enumerate(SIZES):
                    x = bs[k].get(sz)
                    if not x:
                        continue
                    v = f(x)
                    ax.bar(xi + (i - (len(meths) - 1) / 2) * w, v, width=w * 0.92, color=COL[k], edgecolor="white", lw=0.6)
                    ax.text(xi + (i - (len(meths) - 1) / 2) * w, v + 1.2, f"{v:.0f}" if v >= 1 or v == 0 else f"{v:.1f}",
                            ha="center", va="bottom", fontsize=6.6, color=INK2)
            ax.set_xticks(range(len(SIZES)))
            ax.set_xticklabels([s[1] for s in SIZES] if row == 1 else ["", "", ""], fontsize=7)
            clean_axes(ax, grid="y")
            if j == 0:
                ax.set_ylabel(f"{metric} (%)", fontsize=7.6)
            if row == 0:
                ax.set_title(f"{m}", loc="left", fontsize=8.8, pad=6)
            n_ev = {sz: (bs[meths[0]].get(sz) or {}).get("events", 0) for sz, _ in SIZES}
            if row == 1:
                ax.set_xlabel("events per group: " + ", ".join(str(n_ev[s]) for s, _ in SIZES), fontsize=6.8, color=INK2)
    for k in ("E1_direct", "E2_cot", "E4_spec_code"):
        if any(k in N[m]["events"]["by_size"] for m in have):
            axes[0][0].bar([0], [0], color=COL[k], label=LAB[k])
    fig.legend(*axes[0][0].get_legend_handles_labels(), loc="lower center", bbox_to_anchor=(0.5, -0.1), ncol=3, frameon=False, fontsize=8)
    save(fig, "final_fig2")

def fig3():
    fig, ax = plt.subplots(figsize=(7.2, 2.6))
    mk = dict(zip(MODELS, ["o", "s", "D", "^", "v", "P"]))
    for m in MODELS:
        pts = [(k, x["tok_in"] + x["tok_out"], x["acc"]) for k, x in ((N[m].get("test") or {}).get("methods") or {}).items()]
        pts += [(k, x["tok_per_contract"], x["acc"]) for k, x in ((N[m].get("events") or {}).get("methods") or {}).items()]
        for k, tok, acc in pts:
            hollow = k.startswith("E")
            ax.scatter([tok], [100 * acc], s=38, marker=mk[m], facecolor="white" if hollow else COL[k], edgecolor=COL[k], lw=1.5, zorder=3)
    ax.set_xscale("log"); ax.set_xlabel("tokens per contract (input + output, log scale)")
    ax.set_ylabel("accuracy, held-out test (%)")
    clean_axes(ax, grid="y"); ax.grid(axis="x", color=GRID, lw=0.5)
    ax.set_ylim(top=101.5)  # room for points at 100%
    for k in ("C1_direct_r", "C2_cot_r", "C4_spec_code_r"):
        ax.scatter([], [], s=34, color=COL[k], label=LAB[k] + " (filled: one contract per call)")
    for m in MODELS:
        ax.scatter([], [], s=34, marker=mk[m], facecolor="white", edgecolor=INK2, label=m)
    ax.scatter([], [], s=34, facecolor="white", edgecolor=INK2, lw=1.5, label="hollow: whole event (E1, E2, E4)")
    ax.legend(loc="center left", bbox_to_anchor=(1.01, 0.5), frameon=False, fontsize=7.4)
    save(fig, "final_fig3")

if __name__ == "__main__":
    fig1(); fig2(); fig3()
