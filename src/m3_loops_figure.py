"""Figure 1 of the Milestone 3 report, read only from results/loops/*/summary.json (loop_eval.py).
A: dev accuracy of C1, C2 and C4 after each loop. B: the frozen pipeline once on test (and on the harder
two-report evidence), with B0 (always answer NO) on the same items as a grey tick.
Writes docs/m3_fig_loops.svg and .png."""
import json
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from config import ROOT, LOCAL_MODEL, slug

C1, C2, C4, INK, INK2, GRID, B0C = "#2a78d6", "#1baf7a", "#eb6834", "#0b0b0b", "#52514e", "#e6e5e0", "#6f6e69"
plt.rcParams.update({"font.family": "sans-serif", "font.sans-serif": ["Arial", "Helvetica", "DejaVu Sans"],
                     "svg.fonttype": "none", "font.size": 8.5, "text.color": INK, "axes.labelcolor": INK2,
                     "xtick.color": INK2, "ytick.color": INK})
L = ROOT / "results" / "loops"

def summary(tag, evidence, split):
    p = L / tag / slug(LOCAL_MODEL) / f"{evidence}_{split}" / "summary.json"
    if not p.exists():
        raise SystemExit(f"missing {p}")
    return {r["method"]: r for r in json.loads(p.read_text())["L2_overall"]}

# the run that represents each loop (loop 1 kept JSON mode off; C2 never used JSON mode, so its loop-1 run is "loop1")
LOOPS = [("0\ndraft", {"*": "loop0"}), ("1\nformat", {"*": "loop1_nojson", "C2_cot": "loop1"}),
         ("2\nsource", {"*": "loop2"}), ("3a\nvalue", {"*": "loop3"}),
         ("3b\nquote", {"*": "loop3b"}), ("3c\nmask", {"*": "loop3c"})]
SERIES = [("C1_direct", "C1 direct", C1, "o"), ("C2_cot", "C2 chain of thought", C2, "D"),
          ("C4_spec_code", "C4 spec + code", C4, "s")]

def style(ax):
    for s in ["top", "right"]:
        ax.spines[s].set_visible(False)
    for s in ["left", "bottom"]:
        ax.spines[s].set_color(GRID)
    ax.tick_params(length=0)
    ax.set_axisbelow(True)

fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 2.55), gridspec_kw={"width_ratios": [1.25, 1], "wspace": 0.62})

# Panel A: dev accuracy after each loop
xs = range(len(LOOPS))
for m, name, col, mk in SERIES:
    ys = [100 * summary(t.get(m, t["*"]), "report", "dev")[m]["acc"] for _, t in LOOPS]
    a.plot(xs, ys, color=col, lw=2, marker=mk, ms=5, mec="white", mew=1, zorder=3, clip_on=False)
    a.text(len(LOOPS) - 1 + 0.18, ys[-1] + {"C1_direct": -0.6, "C2_cot": 0, "C4_spec_code": 0.6}[m],
           name.split()[0], color=INK, va="center", ha="left", fontsize=8)
a.set_xticks(list(xs)); a.set_xticklabels([n for n, _ in LOOPS], fontsize=7.3)
a.set_ylim(93, 100.6); a.set_yticks([94, 96, 98, 100]); a.set_yticklabels(["94%", "96%", "98%", "100%"])
a.grid(axis="y", color=GRID, lw=0.8); style(a)
a.set_title("A  Dev (162 items) after each loop", loc="left", fontsize=8.8, fontweight="bold")
a.text(0, 93.25, "always NO (B0) = %.1f%%, off the scale" % (100 * summary("loop0", "report", "dev")["C1_direct"]["b0"]),
       fontsize=7.2, color=INK2)

# Panel B: frozen pipeline (v3c) once on test
rows = [("Test, 1 report\n(504 items)", "report")]
if (L / "test" / slug(LOCAL_MODEL) / "report_both_test" / "summary.json").exists():
    rows.append(("Test weather,\n2 reports (300)", "report_both"))
rows.append(("Dev weather,\n2 reports (84)", None))
for y, (name, ev) in enumerate(rows[::-1]):
    s = summary("test", ev, "test") if ev else summary("loop3c", "report_both", "dev")
    vals = [100 * s[m]["acc"] for m, *_ in SERIES]
    b.plot([min(vals), max(vals)], [y, y], color=GRID, lw=2, zorder=1, solid_capstyle="round")
    b.scatter([100 * s["C1_direct"]["b0"]], [y], s=90, marker="|", color=B0C, lw=1.6, zorder=2)
    for (m, _, col, mk), v in zip(SERIES, vals):
        b.scatter([v], [y], s=34, marker=mk, color=col, edgecolor="white", lw=1, zorder=4, clip_on=False)
    b.text(102.2, y, " / ".join(f"{v:.0f}" for v in vals), va="center", ha="left", fontsize=7.6, color=INK2)
b.text(102.2, len(rows) - 0.5, "C1 / C2 / C4", va="center", ha="left", fontsize=7.6, color=INK2)
b.set_yticks(range(len(rows))); b.set_yticklabels([r[0] for r in rows[::-1]], fontsize=7.6)
b.set_ylim(-0.6, len(rows) - 0.3); b.set_xlim(65, 100.5)
b.set_xticks([70, 80, 90, 100]); b.set_xticklabels(["70%", "80%", "90%", "100%"])
b.grid(axis="x", color=GRID, lw=0.8); style(b); b.spines["left"].set_visible(False)
b.set_title("B  Frozen pipeline (v3c)", loc="left", fontsize=8.8, fontweight="bold")
handles = [plt.Line2D([], [], color=c, marker=mk, lw=0, ms=5, label=n) for _, n, c, mk in SERIES]
handles.append(plt.Line2D([], [], color=B0C, marker="|", lw=0, ms=8, mew=1.6, label="always NO (B0)"))
fig.legend(handles=handles, loc="lower center", ncol=4, frameon=False, fontsize=7.6, bbox_to_anchor=(0.5, -0.04))
fig.subplots_adjust(bottom=0.27, top=0.9, left=0.06, right=0.84)
out = ROOT / "docs" / "m3_fig_loops"
fig.savefig(f"{out}.svg"); fig.savefig(f"{out}.png", dpi=200)
print("wrote", out.with_suffix(".svg"))
