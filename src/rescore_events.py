"""Re-score finished event records with the current parser, from the cache only (no API calls).

Used after the Nov 29 fix of the E4 spec-line parser (unit marks such as "81°"). For each finished event, the method
is run again on a cache-only client. When the fixed parser needs no retry, the retry call is simply not made, so the
record shows the calls and tokens of the fixed pipeline. A record whose replay needs a call that is not in the cache
is kept as it was and reported.
  --check  : compare only, write nothing
  otherwise: the old file is copied to runs/<model>/events_parser_v1/<method>.jsonl (once) and the file is rewritten
Run: python3 rescore_events.py --model openai/gpt-oss-20b --methods E4_spec_code
"""
import argparse, json, shutil
from config import RUNS, slug
from llm import LLM
import run_events

class CacheOnly(LLM):
    def __init__(self, model):
        super().__init__(model)
        self.client = None  # a cache miss fails here instead of calling the API

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--methods", default="E4_spec_code")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    llm = CacheOnly(a.model)
    evs = {e["event"]: e for s in ("dev", "test") for e in run_events.events(s, ["weather", "fin", "econ"])}
    for method in a.methods.split(","):
        path = RUNS / slug(a.model) / "events" / f"{method}.jsonl"
        old = [json.loads(l) for l in path.open()]
        new, changed, missed = [], [], []
        for r in old:
            try:
                n = run_events.run_one(llm, method, evs[r["event"]])
            except Exception:
                missed.append(r["event"]); new.append(r); continue
            if n["pred"] != r["pred"]:
                changed.append((r["event"], r["n_correct"], n["n_correct"], r["n_invalid"], n["n_invalid"]))
            new.append(n)
        c0, c1, t = sum(r["n_correct"] for r in old), sum(r["n_correct"] for r in new), sum(r["n"] for r in old)
        print(f"{a.model} {method}: {len(old)} events, {t} contracts; correct {c0} -> {c1}; "
              f"{len(changed)} events changed, {len(missed)} not in cache")
        for e in changed:
            print(f"  {e[0]}: correct {e[1]} -> {e[2]}, invalid {e[3]} -> {e[4]}")
        if a.check or not changed:
            continue
        keep = RUNS / slug(a.model) / "events_parser_v1" / f"{method}.jsonl"
        keep.parent.mkdir(parents=True, exist_ok=True)
        if not keep.exists():
            shutil.copy(path, keep)
        tmp = path.with_suffix(".tmp")
        with tmp.open("w") as f:
            for r in new:
                f.write(json.dumps(r, default=str) + "\n")
        tmp.replace(path)
        print(f"  rewrote {path.relative_to(RUNS)}; old file in {keep.relative_to(RUNS)}")

if __name__ == "__main__":
    main()
