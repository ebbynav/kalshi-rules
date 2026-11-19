"""Figure 1 of the Milestone 3 report, read only from results/loops/*/summary.json (loop_eval.py).
A: dev accuracy of C1, C2 and C4 after each loop. B: the frozen pipeline once on test, by item type, with B0
(always answer NO) on the same items as a grey tick.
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

fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 2.75), gridspec_kw={"width_ratios": [1.05, 1], "wspace": 0.72})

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

# Panel B: the frozen pipeline once on test, by item type (as Figure 1B of the first draft did for ALLaM 7B)
TS = json.loads((L / "test" / slug(LOCAL_MODEL) / "report_test" / "summary.json").read_text())["L3_slices"]
GROUPS = [[("domain", "weather", "Weather report"), ("domain", "econ", "Economics, 1 line"),
           ("domain", "fin", "Finance, 1 line")],
          [("near", "True", "Near threshold"), ("near", "False", "Far from threshold")],
          [("distractor_flip", "True", "Distractor flips answer"), ("distractor_flip", "False", "No flipping distractor")],
          [("shape", "between (2 bounds)", "Two bounds"), ("shape", "one-sided", "One bound")]]
ys, labels, y = [], [], 0.0
for gi, grp in enumerate(GROUPS):
    for key, val, name in grp:
        r = next(q for q in TS[key] if str(q[key]) == val)
        vals = [100 * r[m] for m, *_ in SERIES]
        b.plot([min(vals), max(vals)], [-y, -y], color=GRID, lw=2, zorder=1, solid_capstyle="round")
        b.scatter([100 * r["B0"]], [-y], s=60, marker="|", color=B0C, lw=1.4, zorder=2)
        for (m, _, col, mk), v in zip(SERIES, vals):
            b.scatter([v], [-y], s=26, marker=mk, color=col, edgecolor="white", lw=0.8, zorder=4, clip_on=False)
        b.text(102.2, -y, "%+.0f" % (vals[2] - vals[0]), va="center", ha="left", fontsize=7.4, color=INK2)
        ys.append(-y); labels.append(f"{name} ({r['n_items']})"); y += 1
    y += 0.45
b.text(102.2, 0.95, "C4−C1", va="center", ha="left", fontsize=7.4, color=INK2)
b.set_yticks(ys); b.set_yticklabels(labels, fontsize=7.3)
b.set_ylim(ys[-1] - 0.7, 1.3); b.set_xlim(50, 100.5)
b.set_xticks([50, 60, 70, 80, 90, 100]); b.set_xticklabels(["50%", "60%", "70%", "80%", "90%", "100%"])
b.grid(axis="x", color=GRID, lw=0.8); style(b); b.spines["left"].set_visible(False)
b.set_title("B  Test (504), frozen pipeline, by item type", loc="left", fontsize=8.8, fontweight="bold")
handles = [plt.Line2D([], [], color=c, marker=mk, lw=0, ms=5, label=n) for _, n, c, mk in SERIES]
handles.append(plt.Line2D([], [], color=B0C, marker="|", lw=0, ms=8, mew=1.6, label="always NO (B0)"))
fig.legend(handles=handles, loc="lower center", ncol=4, frameon=False, fontsize=7.6, bbox_to_anchor=(0.5, 0.0))
fig.subplots_adjust(bottom=0.25, top=0.91, left=0.06, right=0.9)
out = ROOT / "docs" / "m3_fig_loops"
fig.savefig(f"{out}.svg"); fig.savefig(f"{out}.png", dpi=200)
print("wrote", out.with_suffix(".svg"))
