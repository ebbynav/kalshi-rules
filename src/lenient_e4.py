"""Fairness check for E4 on whole events, from the cache only (no API calls).

ALLaM 2 7B often writes spec lines with words before the comparator ("C01: Average regular gas prices <= $4.09"),
which the strict spec-line pattern rejects. Is E4 worse than E1 only because of this format? For each finished test
event we replay E4 with the strict parser (every call is in the cache), keep the raw spec replies, parse them again
with a lenient pattern that skips any words between "Cxx:" and the comparator, and apply the lenient specs to the
value that E4 extracted. The spec retry stays as it was in the real run.
Writes results/final/lenient_e4.json. Run: python3 lenient_e4.py [--models allam-2-7b,...]
"""
import argparse, json, re
from config import ROOT, RUNS, slug
from llm import LLM
from methods import evaluate_spec
import event_methods, run_events

STRICT = event_methods.SPEC_LINE
LENIENT = re.compile(STRICT.pattern.replace(r"[ \t]*:[ \t]*(between", r"[ \t]*:[^\n]*?(between"), re.I)
assert LENIENT.pattern != STRICT.pattern

class CacheOnly(LLM):
    def __init__(self, model):
        super().__init__(model)
        self.client = None  # a cache miss fails here instead of calling the API

def lenient_specs(texts, ids):
    specs = {}
    event_methods.SPEC_LINE = LENIENT
    try:
        for t in texts:
            _, _, s = PARSE(t, ids)
            specs.update({k: v for k, v in s.items() if k not in specs})
    finally:
        event_methods.SPEC_LINE = STRICT
    return specs

PARSE = event_methods.parse_specs

def check(model):
    seen = []
    def spy(text, ids):
        seen.append(text)
        return PARSE(text, ids)
    event_methods.parse_specs = spy
    llm = CacheOnly(model)
    evs = {e["event"]: e for e in run_events.events("test", ["weather", "fin", "econ"])}
    path = RUNS / slug(model) / "events"
    e4 = [json.loads(l) for l in (path / "E4_spec_code.jsonl").open()]
    e1 = {r["event"]: r for r in map(json.loads, (path / "E1_direct.jsonl").open())}
    out = {"events": 0, "contracts": 0, "e1_correct": 0, "strict_correct": 0, "lenient_correct": 0,
           "strict_invalid": 0, "lenient_invalid": 0, "replay_mismatch": 0, "by_size": {}}
    try:
        for r in e4:
            if r["split"] != "test" or r["event"] not in e1:
                continue
            seen.clear()
            n = run_events.run_one(llm, "E4_spec_code", evs[r["event"]])
            if n["pred"] != r["pred"]:
                out["replay_mismatch"] += 1
                continue
            ids = [event_methods.cid(i) for i in range(r["n"])]
            specs = lenient_specs(list(seen), ids)
            pred = [evaluate_spec(specs[i], r["value"]) if i in specs else "INVALID" for i in ids]
            pred = [p if p in ("YES", "NO") else "INVALID" for p in pred]
            sz = "6 (weather)" if r["n"] <= 6 else "7 to 30" if r["n"] <= 30 else "31 to 70"
            b = out["by_size"].setdefault(sz, {"events": 0, "contracts": 0, "e1_correct": 0, "strict_correct": 0, "lenient_correct": 0})
            for o in (out, b):
                o["events"] += 1
                o["contracts"] += r["n"]
                o["e1_correct"] += e1[r["event"]]["n_correct"]
                o["strict_correct"] += r["n_correct"]
                o["lenient_correct"] += sum(p == g for p, g in zip(pred, r["gold"]))
            out["strict_invalid"] += r["n_invalid"]
            out["lenient_invalid"] += pred.count("INVALID")
    finally:
        event_methods.parse_specs = PARSE
    for o in [out] + list(out["by_size"].values()):
        c = max(o["contracts"], 1)
        o.update({k.replace("_correct", "_acc"): o[k] / c for k in ("e1_correct", "strict_correct", "lenient_correct")})
    c = max(out["contracts"], 1)
    out.update({k + "_share": out[k] / c for k in ("strict_invalid", "lenient_invalid")})
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", default="allam-2-7b")
    a = ap.parse_args()
    res = {m: check(m) for m in a.models.split(",")}
    dest = ROOT / "results" / "final" / "lenient_e4.json"
    dest.write_text(json.dumps(res, indent=1))
    for m, o in res.items():
        print(f"{m}: {o['events']} events, {o['contracts']} contracts; E1 {o['e1_acc']:.3f}, E4 strict {o['strict_acc']:.3f}, "
              f"E4 lenient {o['lenient_acc']:.3f}; no spec line: {o['strict_invalid']} -> {o['lenient_invalid']}; "
              f"replay mismatches {o['replay_mismatch']}")
    print("wrote", dest.relative_to(ROOT))

if __name__ == "__main__":
    main()
