"""Measure the hidden thinking tokens of a thinking model (Gemma 4 31B on the Gemini API).

The Gemini API counts Gemma's hidden thinking only in usage.total_tokens, and the main runs saved prompt and answer
tokens only. This script repeats the calls with a separate cache, so every call is fresh and its thinking is recorded:
E1 and E4 on every test event, and C1, C2, C4 on a fixed sample of test items. The main results are not changed.
Output: runs/<model>/thinking_probe/<method>.jsonl (one record per event or item, with think_tok and correct).
Run: LLM_PROVIDER=gemini python3 thinking_probe.py --model gemma-4-31b-it
"""
import argparse, json
from concurrent.futures import ThreadPoolExecutor, as_completed
import pandas as pd
from config import PROC, RUNS, slug
from llm import LLM
import run, run_events

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="gemma-4-31b-it")
    ap.add_argument("--items", type=int, default=60, help="test items for C1, C2 and C4 (fixed sample, seed 0)")
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    out = RUNS / slug(a.model) / "thinking_probe"
    out.mkdir(parents=True, exist_ok=True)
    llm = LLM(a.model, cache_path=out / "cache.jsonl")

    evs = run_events.events("test", ["weather", "fin", "econ"])
    items = pd.read_parquet(PROC / "items_study.parquet")
    items = items[items.split == "test"].sample(a.items, random_state=0)
    jobs = [("E1_direct", e["event"], lambda e=e: run_events.run_one(llm, "E1_direct", e)) for e in evs]
    jobs += [("E4_spec_code", e["event"], lambda e=e: run_events.run_one(llm, "E4_spec_code", e)) for e in evs]
    for m in ("C1_direct_r", "C4_spec_code_r", "C2_cot_r"):
        jobs += [(m, it["item_id"], lambda it=it, m=m: run.run_one(llm, m, it, "report")) for it in items.to_dict("records")]

    done = {}
    for p in out.glob("*.jsonl"):
        if p.name != "cache.jsonl":
            done[p.stem] = {json.loads(l).get("event") or json.loads(l).get("item_id") for l in p.open()}
    todo = [j for j in jobs if j[1] not in done.get(j[0], set())]
    print(f"{len(todo)} of {len(jobs)} jobs to run", flush=True)
    with ThreadPoolExecutor(a.workers) as ex:
        futs = {ex.submit(f): (m, key) for m, key, f in todo}
        for fu in as_completed(futs):
            m, key = futs[fu]
            try:
                rec = fu.result()
            except Exception as e:
                print(f"  {m} {key} failed ({type(e).__name__}): {str(e)[:150]}", flush=True)
                continue
            with (out / f"{m}.jsonl").open("a") as f:
                f.write(json.dumps(rec, default=str) + "\n")
    for p in sorted(out.glob("*.jsonl")):
        if p.name == "cache.jsonl":
            continue
        r = [json.loads(l) for l in p.open()]
        th = [x["think_tok"] for x in r if x.get("think_tok") is not None]
        print(f"{p.stem}: {len(r)} done, mean thinking tokens {sum(th) / max(len(th), 1):.0f}")

if __name__ == "__main__":
    main()
