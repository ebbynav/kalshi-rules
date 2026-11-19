"""Three-level evaluation of one loop (tag) for one or more models.

L1 components: spec fields against the gold spec, the extracted value against the gold value, quote found in the
   evidence, JSON validity, format slips by type, answers cut off by the length limit.
L2 end-to-end: strict, tolerant and first-attempt accuracy, balanced accuracy, B0 (always NO) on the same items,
   abstain/invalid, retries, cost, and paired differences with an event bootstrap.
L3 behaviour: accuracy by item type (with B0 per slice), the direct answer's YES bias, why C4 is wrong, where a
   wrong value came from, and the oracle swaps (O1 gold spec, O2 gold value) on the items C4 gets wrong.

  python3 loop_eval.py --tag loop0 --models ollama/llama3.1-8b-8k,allam-2-7b [--evidence report] [--split dev]
  python3 loop_eval.py --tag loop2 --models ... --baseline loop0,loop1_nojson   # also each method vs. earlier loops
  python3 loop_eval.py --progress        # results/loops/progression.md across all loops
"""
import argparse, json, os, warnings
from pathlib import Path
import numpy as np
import pandas as pd
from config import PROC, RESULTS, slug
from evaluate import load, bal_acc, paired_diff, tolerant_view
from methods import evaluate_spec, normalize_spec, gold_spec, check_spec, spec_slip

warnings.filterwarnings("ignore")
OUT = Path(os.environ.get("KR_LOOPS_OUT", RESULTS / "loops"))  # tests write elsewhere
ORDER = ["B1_no_evidence", "B2_no_rules", "C1_direct", "C2_cot", "C2SC_cot_vote5", "C3_spec_prose", "C4_spec_code",
         "O1_C4_gold_spec", "O2_C4_gold_value", "O3_C2_gold_spec_text"]
PAIRS = [("C4_spec_code", "C1_direct"), ("C4_spec_code", "C2_cot"), ("C2_cot", "C1_direct"),
         ("C3_spec_prose", "C4_spec_code"), ("O1_C4_gold_spec", "C4_spec_code"), ("O2_C4_gold_value", "C4_spec_code")]
SPEC_METHODS = ["C4_spec_code", "C3_spec_prose", "O1_C4_gold_spec", "O2_C4_gold_value"]
ITEMS = pd.read_parquet(PROC / "items_study_feat.parquet").set_index("item_id")
ITEMS["shape"] = np.where(ITEMS.strike_type == "between", "between (2 bounds)", "one-sided")

def r3(x):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), 3)

def b0(ids):
    return r3((ITEMS.loc[list(ids), "result"].str.lower() == "no").mean()) if len(ids) else None

# ---------------- L2 ----------------

def overall(df):
    rows = []
    for m in [x for x in ORDER if x in set(df.method)]:
        g = df[df.method == m]
        t = tolerant_view(g)
        first = (g.verdict_first == g.gold) if "verdict_first" in g and g.verdict_first.notna().all() else g.correct
        rows.append({"method": m, "n": len(g), "acc": r3(g.correct.mean()), "acc_tol": r3(t.correct.mean()),
                     "acc_first": r3(first.astype(float).mean()), "bal_acc": r3(bal_acc(g)), "bal_acc_tol": r3(bal_acc(t)),
                     "b0": b0(g.item_id), "yes_rate": r3((g.verdict == "YES").mean()),
                     "gold_yes": r3((g.gold == "YES").mean()), "abstain": r3((g.verdict == "ABSTAIN").mean()),
                     "invalid": r3((g.verdict == "INVALID").mean()),
                     "retried": r3((g.get("retries", pd.Series(0, index=g.index)).fillna(0) > 0).mean()),
                     "calls": r3(g.calls.mean()), "tokens": r3((g.in_tok + g.out_tok).mean()),
                     "latency_s": r3(g.latency.mean())})
    return rows

def pairs(df):
    rows = []
    for a, b in PAIRS:
        if {a, b} <= set(df.method):
            for mode, dd in (("strict", df), ("tolerant", tolerant_view(df))):
                d, lo, hi, n = paired_diff(dd, a, b)
                rows.append({"compare": f"{a} - {b}", "scoring": mode, "n": n, "diff": r3(d), "ci_low": r3(lo),
                             "ci_high": r3(hi)})
    return rows

# ---------------- L1 ----------------

def spec_exact(spec, it):
    g = gold_spec(it)
    if not isinstance(spec, dict) or spec.get("comparator") != g["comparator"]:
        return False
    keys = ["low", "high"] if g["comparator"] == "between" else ["threshold"]
    num = lambda x: None if x is None else float(x)
    try:
        return all(num(spec.get(k)) is not None and abs(float(spec.get(k)) - num(g[k])) < 1e-6 for k in keys)
    except (TypeError, ValueError):
        return False

def components(df):
    from m3_report import value_source
    out = {}
    for m in [x for x in SPEC_METHODS if x in set(df.method)]:
        g = df[df.method == m]
        o = {"n": len(g)}
        if m != "O1_C4_gold_spec":  # the model wrote the spec
            specs = list(g.spec)
            its = [ITEMS.loc[i].to_dict() for i in g.item_id]
            gv = g.value.astype(float).tolist()
            o["spec_parsed"] = r3(np.mean([isinstance(s, dict) for s in specs]))
            o["spec_valid"] = r3(np.mean([check_spec(s) is None for s in specs]))
            o["spec_exact"] = r3(np.mean([spec_exact(s, it) for s, it in zip(specs, its)]))
            o["spec_decides"] = r3(np.mean([evaluate_spec(s, v) == gl for s, v, gl in zip(specs, gv, g.gold)]))
            o["spec_decides_tol"] = r3(np.mean([evaluate_spec(normalize_spec(s), v) == gl
                                                for s, v, gl in zip(specs, gv, g.gold)]))
            slips = pd.Series([spec_slip(s) for s in specs if check_spec(s) is not None])
            o["spec_slips"] = slips.value_counts().to_dict()
        if m != "O2_C4_gold_value":  # the model extracted the value
            pv = g.pred_value.astype(float)
            pvt = g.pred_value_tol.astype(float)
            ok = (pv - g.value.astype(float)).abs() < 1e-6
            o["value_ok"] = r3(ok.mean())
            o["value_ok_tol"] = r3(((pvt - g.value.astype(float)).abs() < 1e-6).mean())
            o["value_null"] = r3(pv.isna().mean())
            q = g.get("quote_found")
            if q is not None and q.notna().any():
                o["quote_found"] = r3(q.dropna().astype(float).mean())
            wrong = g[~ok & pvt.notna() & ((pvt - g.value.astype(float)).abs() >= 1e-6)]
            o["wrong_value_from"] = pd.Series([value_source(i, p, e) for i, p, e in zip(wrong.item_id, wrong.pred_value_tol, wrong.evidence)]
                                              ).value_counts().to_dict() if len(wrong) else {}
        if "finish" in g:
            o["cut_off"] = r3(np.mean([("length" in (f or [])) for f in g.finish]))
            o["json_rejected"] = r3(np.mean([("json_validate_failed" in (f or [])) for f in g.finish]))
        out[m] = o
    return out

# ---------------- L3 ----------------

def slices(df):
    core = [m for m in ["C1_direct", "C2_cot", "C3_spec_prose", "C4_spec_code", "O1_C4_gold_spec", "O2_C4_gold_value"]
            if m in set(df.method)]
    d = df[df.method.isin(core)].join(ITEMS[["near", "distractor_flip", "shape"]], on="item_id")
    out = {}
    for col in ["domain", "near", "distractor_flip", "shape"]:
        rows = []
        for k, g in d.groupby(col):
            r = {col: str(k), "n_items": g.item_id.nunique(), "B0": b0(g.item_id.unique())}
            for m in core:
                gm = g[g.method == m]
                r[m] = r3(gm.correct.mean()) if len(gm) else None
                r[m + "_tol"] = r3(tolerant_view(gm).correct.mean()) if len(gm) else None
            rows.append(r)
        out[col] = rows
    return out

def c4_causes(df):
    """Why each strict C4 answer is wrong (first matching cause)."""
    from m3_report import value_source
    s = df[(df.method == "C4_spec_code") & ~df.correct.astype(bool)]
    causes = []
    for _, r in s.iterrows():
        v, spec = float(r.value), r.spec
        spec_ok_tol = evaluate_spec(normalize_spec(spec), v) == r.gold
        pv, pvt = r.pred_value, r.pred_value_tol
        value_ok = pv is not None and not pd.isna(pv) and abs(float(pv) - v) < 1e-6
        value_ok_tol = pvt is not None and not pd.isna(pvt) and abs(float(pvt) - v) < 1e-6
        if not isinstance(spec, dict):
            causes.append("format: no spec JSON")
        elif r.correct_tol:
            causes.append("format: extractor JSON cut off" if (not value_ok and value_ok_tol)
                          else f"format: spec slip ({spec_slip(spec) or 'other'})")
        elif not spec_ok_tol and not value_ok_tol:
            causes.append("spec meaning + value")
        elif not spec_ok_tol:
            causes.append("spec meaning")
        elif pvt is None or pd.isna(pvt):
            causes.append("value missing")
        else:
            causes.append(f"value from {value_source(r.item_id, pvt, r.evidence)}")
    return pd.Series(causes).value_counts().to_dict() if causes else {}

def direct_bias(df):
    out = {}
    for m in ["C1_direct", "C2_cot"]:
        g = df[df.method == m]
        if len(g):
            w = g[~g.correct.astype(bool)]
            out[m] = {"errors": len(w), "yes_on_no": int(((w.verdict == "YES") & (w.gold == "NO")).sum()),
                      "no_on_yes": int(((w.verdict == "NO") & (w.gold == "YES")).sum()),
                      "abstain_or_invalid": int(w.verdict.isin(["ABSTAIN", "INVALID"]).sum())}
    return out

def oracle_attribution(df):
    """On the items strict C4 gets wrong: does the gold spec (O1) or the gold value (O2) fix them?"""
    if not {"C4_spec_code", "O1_C4_gold_spec", "O2_C4_gold_value"} <= set(df.method):
        return {}
    c = df[df.method == "C4_spec_code"].set_index("item_id").correct.astype(bool)
    o1 = df[df.method == "O1_C4_gold_spec"].set_index("item_id").correct.astype(bool)
    o2 = df[df.method == "O2_C4_gold_value"].set_index("item_id").correct.astype(bool)
    wrong = [i for i in c.index[~c] if i in o1.index and i in o2.index]
    cat = {"fixed by gold spec only (reading the rule)": 0, "fixed by gold value only (finding the value)": 0,
           "fixed by either": 0, "fixed by neither": 0}
    for i in wrong:
        a, b = o1[i], o2[i]
        cat["fixed by either" if a and b else "fixed by gold spec only (reading the rule)" if a
            else "fixed by gold value only (finding the value)" if b else "fixed by neither"] += 1
    return {"c4_wrong": len(wrong), **cat}

# ---------------- output ----------------

def md_table(rows, cols=None):
    if not rows:
        return "_(no data)_"
    df = pd.DataFrame(rows)
    return (df[cols] if cols else df).to_markdown(index=False)

def vs_baselines(df, model, evidence, split, baselines):
    """Each method of this loop against the same method in earlier loops, paired on items (bootstrap over
    events). fixed = wrong in the baseline and right now; broken = the reverse."""
    rows = []
    for bt in baselines:
        bd = load(model, evidence, tag=bt)
        if bd.empty:
            continue
        bd = bd[bd.split == split]
        for m in [x for x in ORDER if x in set(df.method) and x in set(bd.method)]:
            a, b = df[df.method == m].assign(method="new"), bd[bd.method == m].assign(method="old")
            d, lo, hi, n = paired_diff(pd.concat([a, b]), "new", "old")
            ai, bi = a.set_index("item_id").correct.astype(bool), b.set_index("item_id").correct.astype(bool)
            c = ai.index.intersection(bi.index)
            rows.append({"baseline": bt, "method": m, "n": n, "diff": r3(d), "ci_low": r3(lo), "ci_high": r3(hi),
                         "fixed": int((ai[c] & ~bi[c]).sum()), "broken": int((~ai[c] & bi[c]).sum())})
    return rows

def evaluate(tag, model, evidence, split, baselines=()):
    df = load(model, evidence, tag=tag)
    if df.empty:
        return None
    df = df[df.split == split]
    if df.empty:
        return None
    return {"tag": tag, "model": model, "evidence": evidence, "split": split,
            "L2_overall": overall(df), "L2_pairs": pairs(df), "L2_vs_baseline": vs_baselines(df, model, evidence, split, baselines),
            "L1_components": components(df),
            "L3_slices": slices(df), "L3_direct_bias": direct_bias(df), "L3_c4_causes": c4_causes(df),
            "L3_oracle": oracle_attribution(df)}

def write(s):
    out = OUT / s["tag"] / slug(s["model"]) / f"{s['evidence']}_{s['split']}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "summary.json").write_text(json.dumps(s, indent=1, default=str))
    parts = [f"# {s['model']} | loop {s['tag']} | evidence {s['evidence']} | {s['split']}",
             "\n## L2 end-to-end\n", md_table(s["L2_overall"]),
             "\n\nPaired differences (95% CI, bootstrap over events)\n", md_table(s["L2_pairs"]),
             "\n\nAgainst earlier loops (this loop minus the baseline, same method; fixed = wrong before and right now)\n",
             md_table(s.get("L2_vs_baseline")),
             "\n\n## L1 components (spec and value steps)\n"]
    for m, o in s["L1_components"].items():
        parts.append(f"- **{m}**: " + ", ".join(f"{k} {v}" for k, v in o.items()))
    parts += ["\n\n## L3 behaviour\n", "Direct-answer errors: " + json.dumps(s["L3_direct_bias"]),
              "\n\nWhy strict C4 is wrong: " + json.dumps(s["L3_c4_causes"]),
              "\n\nOracle swaps on C4's wrong items: " + json.dumps(s["L3_oracle"])]
    for col, rows in s["L3_slices"].items():
        parts += [f"\n\nAccuracy by {col} (strict; _tol = tolerant)\n", md_table(rows)]
    (out / "tables.md").write_text("\n".join(parts) + "\n")
    return out

def progression():
    rows = []
    for p in sorted(OUT.glob("*/*/*/summary.json")):
        s = json.loads(p.read_text())
        for r in s["L2_overall"]:
            rows.append({"loop": s["tag"], "model": s["model"], "evidence": s["evidence"], "split": s["split"],
                         "method": r["method"], "n": r["n"], "strict": r["acc"], "tolerant": r["acc_tol"],
                         "first_try": r["acc_first"], "bal_acc": r["bal_acc"], "B0": r["b0"], "retried": r["retried"],
                         "tokens": r["tokens"]})
    df = pd.DataFrame(rows)
    if df.empty:
        return
    df = df.sort_values(["model", "evidence", "split", "method", "loop"])
    (OUT / "progression.md").write_text("# Accuracy across loops (generated by loop_eval.py --progress)\n\n"
                                        + df.to_markdown(index=False) + "\n")
    print(f"wrote {OUT / 'progression.md'} ({len(df)} rows)")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag")
    ap.add_argument("--models", default="")
    ap.add_argument("--evidence", default="report")
    ap.add_argument("--split", default="dev")
    ap.add_argument("--baseline", default="", help="earlier tags to compare each method against, comma separated")
    ap.add_argument("--progress", action="store_true")
    a = ap.parse_args()
    if a.progress:
        return progression()
    for model in [m for m in a.models.split(",") if m]:
        s = evaluate(a.tag, model, a.evidence, a.split, [b for b in a.baseline.split(",") if b])
        if s is None:
            print(f"no runs for {model} in loop {a.tag} ({a.evidence}, {a.split})")
            continue
        print(f"wrote {write(s)}")
        for r in s["L2_overall"]:
            print(f"  {r['method']:18s} n={r['n']:3d} strict {r['acc']:.3f} tol {r['acc_tol']:.3f} "
                  f"first {r['acc_first']:.3f} B0 {r['b0']:.3f} retried {r['retried']}")

if __name__ == "__main__":
    main()
