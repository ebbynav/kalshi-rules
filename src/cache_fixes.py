"""Three items of the report's future work, tested on the saved outputs only (no API calls, no cache replay).

1. value_check: a check in code of the extracted value on the NWS climate report. The observed value is the first
   number on its row; a record, normal, departure or last-year value is not (methods.value_check). A flagged value is
   replaced by the first number of its row, and the saved spec is applied again. C4 (single contracts, the test items
   of the report) and E4 (whole test events), weather only, every model. Upper bound: evidence.cli_numbers, a parser
   for this one report layout, reads the observed value of every report.
2. hybrid (ALLaM 2 7B): one spec per call and one value per event. Each contract's spec is its single-contract C4 spec
   (the same prompt as a live hybrid run would send, so the same cached reply); the value is the event's one E4
   extraction. Scored on the test events whose contracts all have a single-contract spec.
3. router: a method per cell (domain, rule type, within one ladder step of the threshold) picked on dev, scored on the
   test items of the report. Ties go to the method with fewer tokens per item on dev (analysis.router).
Writes results/final/fixes.json; final_report.py copies each model's block into numbers.json.
Run: python3 cache_fixes.py
"""
import json
import numpy as np
import pandas as pd
from config import ROOT, RUNS, slug
from evaluate import paired_diff
from event_methods import cid, coherent
from evidence import bundle, cli_numbers
from methods import evaluate_spec, spec_problem, checked_value
import run_events
from final_report import MODELS, ITEM, ITEMS, SUBSET, item_frame, boot_ci, event_pair, clean

KEYS = ["domain", "strike_type", "near"]

def same(a, b):
    return a is not None and b is not None and abs(float(a) - float(b)) < 1e-9

def apply(spec, value):
    v = evaluate_spec(spec, value) if isinstance(spec, dict) and not spec_problem(spec) else "INVALID"
    return v if v in ("YES", "NO") else "INVALID"

def num(x):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else float(x)

def report_test_items(df, model):
    """The test items of the report's Table 2: every final method shared; ALLaM on the fixed subset."""
    d = df[(df.split == "test") & df.method.isin(ITEM)]
    if model == "allam-2-7b":
        d = d[d.item_id.isin(SUBSET)]
    have = [m for m in ITEM if (d.method == m).any()]
    return set.intersection(*[set(d[d.method == m].item_id) for m in have]) if have else set()

# 1. value check -------------------------------------------------------------------------------------------------------

def c4_value_check(model, df):
    used = report_test_items(df, model)
    d = df[(df.method == "C4_spec_code_r") & df.item_id.isin(used)]
    out = {"items": len(d), "weather_items": 0, "wrong_value": 0, "flagged": 0, "flagged_wrong_value": 0, "fixed": 0,
           "false_alarms": 0, "not_found": 0, "no_value": 0, "replay_mismatch": 0, "wrong_value_first_on_a_row": 0,
           "gains_right_value": 0, "gains_still_wrong_value": 0, "losses": 0,
           "correct_before": int(d.correct.sum()), "correct_after": 0, "correct_layout_parser": 0, "examples": []}
    for r in d.itertuples():
        it = {**ITEMS.loc[r.item_id].to_dict(), "item_id": r.item_id}
        if it["domain"] != "weather":
            out["correct_after"] += int(r.correct)
            out["correct_layout_parser"] += int(r.correct)
            continue
        out["weather_items"] += 1
        ev = bundle(it, "report")
        pv, gold_v = num(r.pred_value), it["value"]
        if apply(r.spec, pv) != (r.verdict if r.verdict in ("YES", "NO") else "INVALID"):
            out["replay_mismatch"] += 1
        new, c = checked_value(ev, pv)
        right = same(pv, gold_v)
        out["wrong_value"] += int(not right)
        out["not_found"] += int(c["status"] == "not_found")
        out["no_value"] += int(c["status"] == "no_value")
        if c["status"] == "flagged":
            out["flagged"] += 1
            out["flagged_wrong_value"] += int(not right)
            out["false_alarms"] += int(right)
            out["fixed"] += int(not right and same(new, gold_v))
            if len(out["examples"]) < 4:
                out["examples"].append({"item": r.item_id, "value": pv, "line": c["line"], "suggested": c["suggested"],
                                        "true": gold_v})
        ok = apply(r.spec, new) == r.gold
        out["correct_after"] += int(ok)
        # a gain whose new value is still wrong is luck: the wrong value falls on the right side of the threshold
        out["gains_right_value"] += int(ok and not r.correct and same(new, gold_v))
        out["gains_still_wrong_value"] += int(ok and not r.correct and not same(new, gold_v))
        out["losses"] += int(r.correct and not ok)
        out["wrong_value_first_on_a_row"] += int(not right and c["status"] == "ok")  # the check cannot see these
        obs = (cli_numbers(it).get(it["measure"]) or {}).get("observed")
        out["correct_layout_parser"] += int(apply(r.spec, obs) == r.gold)
    n = max(out["items"], 1)
    out.update({"acc_before": out["correct_before"] / n, "acc_after": out["correct_after"] / n,
                "acc_layout_parser": out["correct_layout_parser"] / n})
    return out

def frame(recs):
    return pd.DataFrame([{"event": r["event"], "n": r["n"], "n_correct": r["n_correct"]} for r in recs]).set_index("event")

def load_events(model, method):
    p = RUNS / slug(model) / "events" / f"{method}.jsonl"
    return {r["event"]: r for r in map(json.loads, p.open()) if r["split"] == "test"} if p.exists() else {}

def e4_value_check(model, evs):
    e4, e1 = load_events(model, "E4_spec_code"), load_events(model, "E1_direct")
    if not e4:
        return None
    out = {"events": len(e4), "contracts": sum(r["n"] for r in e4.values()), "weather_events": 0, "weather_contracts": 0,
           "wrong_value_events": 0, "flagged": 0, "flagged_wrong_value": 0, "fixed": 0, "false_alarms": 0,
           "not_found": 0, "no_value": 0, "replay_mismatch": 0, "wrong_value_first_on_a_row": 0,
           "gains_right_value": 0, "gains_still_wrong_value": 0, "losses": 0,
           "weather_correct_before": 0, "weather_correct_after": 0,
           "weather_all_right_before": 0, "weather_all_right_after": 0, "all_right_before": 0, "all_right_after": 0,
           "correct_before": 0, "correct_after": 0, "examples": []}
    after = []
    for r in e4.values():
        ids = [cid(i) for i in range(r["n"])]
        out["correct_before"] += r["n_correct"]
        out["all_right_before"] += int(r["n_correct"] == r["n"])
        if r["domain"] != "weather" or r["event"] not in evs:
            out["correct_after"] += r["n_correct"]
            out["all_right_after"] += int(r["n_correct"] == r["n"])
            after.append(r)
            continue
        e = evs[r["event"]]
        gold_v = e["contracts"][0]["value"]
        if [apply(r["specs"].get(i), r["value"]) for i in ids] != r["pred"]:
            out["replay_mismatch"] += 1
        new, c = checked_value(e["evidence"], r["value"])
        pred = [apply(r["specs"].get(i), new) for i in ids]
        nc = sum(p == g for p, g in zip(pred, r["gold"]))
        right = same(r["value"], gold_v)
        out["weather_events"] += 1
        out["weather_contracts"] += r["n"]
        out["wrong_value_events"] += int(not right)
        out["not_found"] += int(c["status"] == "not_found")
        out["no_value"] += int(c["status"] == "no_value")
        out["wrong_value_first_on_a_row"] += int(not right and c["status"] == "ok")
        for p0, p1, g in zip(r["pred"], pred, r["gold"]):
            out["gains_right_value"] += int(p1 == g != p0 and same(new, gold_v))
            out["gains_still_wrong_value"] += int(p1 == g != p0 and not same(new, gold_v))
            out["losses"] += int(p0 == g != p1)
        if c["status"] == "flagged":
            out["flagged"] += 1
            out["flagged_wrong_value"] += int(not right)
            out["false_alarms"] += int(right)
            out["fixed"] += int(not right and same(new, gold_v))
            if len(out["examples"]) < 4:
                out["examples"].append({"event": r["event"], "value": r["value"], "line": c["line"],
                                        "suggested": c["suggested"], "true": gold_v})
        out["weather_correct_before"] += r["n_correct"]
        out["weather_correct_after"] += nc
        out["weather_all_right_before"] += int(r["n_correct"] == r["n"])
        out["weather_all_right_after"] += int(nc == r["n"])
        out["correct_after"] += nc
        out["all_right_after"] += int(nc == r["n"])
        after.append({**r, "n_correct": nc})
    out["acc_before"] = out["correct_before"] / max(out["contracts"], 1)
    out["acc_after"] = out["correct_after"] / max(out["contracts"], 1)
    wc = max(out["weather_contracts"], 1)
    out["weather_acc_before"] = out["weather_correct_before"] / wc
    out["weather_acc_after"] = out["weather_correct_after"] / wc
    if e1:
        a, b = frame(after), frame(list(e1.values()))
        out["pair_after_vs_e1"] = event_pair(a, b, a.index.intersection(b.index), "E4_value_check", "E1_direct")
    return out

# 2. hybrid ------------------------------------------------------------------------------------------------------------

METHODS4 = ("E1", "E4", "hybrid", "hybrid_value_check")

def hybrid(model, df, evs):
    e4, e1 = load_events(model, "E4_spec_code"), load_events(model, "E1_direct")
    specs = {r.item_id: r.spec for r in df[df.method == "C4_spec_code_r"].itertuples()}
    rows = []
    for e, r in e4.items():
        if e not in e1 or e not in evs:
            continue
        have = sum(i in specs for i in r["item_ids"])
        res = {"event": e, "domain": r["domain"], "n": r["n"], "covered": have == r["n"], "have_spec": have}
        if res["covered"]:
            cs, value = evs[e]["contracts"], r["value"]
            vchk = checked_value(evs[e]["evidence"], value)[0] if r["domain"] == "weather" else value
            preds = {"E1": e1[e]["pred"], "E4": r["pred"], "hybrid": [apply(specs[i], value) for i in r["item_ids"]],
                     "hybrid_value_check": [apply(specs[i], vchk) for i in r["item_ids"]]}
            for name, pred in preds.items():
                nc = sum(p == g for p, g in zip(pred, r["gold"]))
                res[f"{name}_correct"] = nc
                res[f"{name}_all_right"] = int(nc == r["n"])
                res[f"{name}_coherent"] = int(coherent(cs, pred, integer=r["domain"] == "weather"))
                res[f"{name}_invalid"] = sum(p == "INVALID" for p in pred)
        rows.append(res)
    t = pd.DataFrame(rows)
    cov = t[t.covered]
    out = {"events": len(t), "contracts": int(t.n.sum()), "covered_events": len(cov), "covered_contracts": int(cov.n.sum()),
           "contracts_with_spec": int(t.have_spec.sum()), "by_domain": {}}
    groups = [("weather", cov[cov.domain == "weather"])] + [(d, cov[cov.domain == d]) for d in ("econ", "fin")] + [("all covered", cov)]
    for label, g in groups:
        if g.empty:
            continue
        c = int(g.n.sum())
        b = {"events": len(g), "contracts": c}
        for name in METHODS4:
            b[name] = {"acc": g[f"{name}_correct"].sum() / c, "all_right": int(g[f"{name}_all_right"].sum()),
                       "coherent": int(g[f"{name}_coherent"].sum()), "invalid": int(g[f"{name}_invalid"].sum())}
        f = {k: g.set_index("event")[[f"{k}_correct", "n"]].rename(columns={f"{k}_correct": "n_correct"}) for k in METHODS4}
        b["pairs"] = [event_pair(f[x], f[y], f[x].index, x, y)
                      for x, y in (("hybrid", "E4"), ("hybrid", "E1"), ("hybrid_value_check", "E1"))]
        out["by_domain"][label] = b
    out["note"] = ("spec: the contract's single-contract C4 spec (same prompt and cache key as a live hybrid call); "
                   "value: the event's E4 extraction; uncovered events have contracts outside the study sample")
    return out

# 3. router ------------------------------------------------------------------------------------------------------------

def shared(df, cands):
    d = df[df.method.isin(cands)]
    ok = d.groupby("item_id").method.nunique() == len(cands)
    return d[d.item_id.isin(ok[ok].index)]

def route(dev, test, cands):
    """analysis.router, also returning the routed test rows."""
    dv, ts = shared(dev, cands), shared(test, cands).copy()
    cost = dv.assign(tok=dv.in_tok + dv.out_tok).groupby("method").tok.mean()
    pick = {}
    for k, g in dv.groupby(KEYS):
        acc = g.groupby("method").correct.mean()
        best = acc[acc == acc.max()].index
        pick[k] = min(best, key=lambda m: cost.get(m, float("inf")))
    acc_all = dv.groupby("method").correct.mean()
    default = min(acc_all[acc_all == acc_all.max()].index, key=lambda m: cost.get(m, float("inf")))
    ts["route"] = [pick.get(tuple(r[k] for k in KEYS), default) for _, r in ts.iterrows()]
    return ts, ts[ts.method == ts.route], pick, default, dv

def tok(g):
    return (g.in_tok + g.out_tok).mean()

def router(model, df):
    d = df.join(ITEMS[["near"]], on="item_id")
    used = report_test_items(df, model)
    dev, test = d[d.split == "dev"], d[(d.split == "test") & d.item_id.isin(used)]
    out = {}
    for name, cands in (("C1_vs_C4", ("C1_direct_r", "C4_spec_code_r")), ("C1_C2_C4", tuple(ITEM))):
        if any(not (dev.method == m).any() for m in cands):
            continue
        ts, routed, pick, default, dv = route(dev, test, cands)
        if routed.empty:
            continue
        accs = {m: ts[ts.method == m].correct.mean() for m in cands}
        best = max(cands, key=lambda m: (accs[m], -tok(ts[ts.method == m])))
        diff, lo, hi, n = paired_diff(pd.concat([ts, routed.assign(method="router")]), "router", best)
        rlo, rhi = boot_ci(routed.correct, routed.event)
        out[name] = {"dev_items": int(dv.item_id.nunique()), "dev_cells": len(pick), "default": default,
                     "test_items": int(ts.item_id.nunique()), "test_events": int(ts.event.nunique()),
                     "methods": {m: {"acc": accs[m], "tok": tok(ts[ts.method == m])} for m in cands},
                     "router": {"acc": routed.correct.mean(), "lo": rlo, "hi": rhi, "tok": tok(routed),
                                "routed_to": routed.method.value_counts().to_dict()},
                     "oracle_best_per_item": ts.groupby("item_id").correct.max().mean(),
                     "best_single": best, "router_minus_best": {"diff": diff, "lo": lo, "hi": hi, "n": n},
                     "picks": {"|".join(map(str, k)): v for k, v in pick.items()}}
    return out or None

def main():
    evs = {e["event"]: e for e in run_events.events("test", ["weather", "fin", "econ"])}
    res = {}
    for model, name in MODELS:
        df = item_frame(model)
        if df.empty:
            continue
        r = {"name": name, "value_check": {"C4": c4_value_check(model, df), "E4": e4_value_check(model, evs)},
             "router": router(model, df)}
        if model == "allam-2-7b":
            r["hybrid"] = hybrid(model, df, evs)
        res[model] = r
    dest = ROOT / "results" / "final" / "fixes.json"
    dest.write_text(json.dumps(clean(res), indent=1, allow_nan=False))
    for model, r in res.items():
        c4, e4 = r["value_check"]["C4"], r["value_check"]["E4"] or {}
        print(f"{r['name']}: C4 {c4['acc_before']:.3f} -> {c4['acc_after']:.3f} (flags {c4['flagged']}, fixed {c4['fixed']}, "
              f"false alarms {c4['false_alarms']}, parser bound {c4['acc_layout_parser']:.3f}, replay mismatch "
              f"{c4['replay_mismatch']}); E4 {e4.get('acc_before', 0):.3f} -> {e4.get('acc_after', 0):.3f} (flags "
              f"{e4.get('flagged')}, fixed {e4.get('fixed')}, false alarms {e4.get('false_alarms')}, replay mismatch "
              f"{e4.get('replay_mismatch')})")
        for k, o in (r["router"] or {}).items():
            print(f"   router {k}: {o['router']['acc']:.3f} at {o['router']['tok']:.0f} tok vs {o['best_single']} "
                  f"{o['methods'][o['best_single']]['acc']:.3f} at {o['methods'][o['best_single']]['tok']:.0f}; "
                  f"routed {o['router']['routed_to']}")
        for lab, b in (r.get("hybrid") or {}).get("by_domain", {}).items():
            print(f"   hybrid [{lab}] {b['events']} events: E1 {b['E1']['acc']:.3f} E4 {b['E4']['acc']:.3f} hybrid "
                  f"{b['hybrid']['acc']:.3f} (+check {b['hybrid_value_check']['acc']:.3f}); events all right E1/E4/hybrid "
                  f"{b['E1']['all_right']}/{b['E4']['all_right']}/{b['hybrid']['all_right']}")
    print("wrote", dest.relative_to(ROOT))

if __name__ == "__main__":
    main()
