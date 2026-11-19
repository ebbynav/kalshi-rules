import argparse, json, os
from concurrent.futures import ThreadPoolExecutor, as_completed
import pandas as pd
from config import DEFAULT_MODEL, PIPELINES, PROC, RUNS, slug
from evidence import bundle
import methods
from methods import METHODS, gold_spec

class FakeLLM:
    """No-API stand-in for plumbing tests. Answers from the gold spec and value. FAKE_BROKEN=1 makes every
    first answer broken JSON, so the retry path runs."""
    model = "fake"
    def __init__(self):
        self.item = None
    def chat(self, messages, **kw):
        u = messages[1]["content"]
        if os.environ.get("FAKE_BROKEN") == "1" and len(messages) == 2:
            t = '{"verdict": "YE'  # cut off
        elif u.startswith("Read only the contract rules"):
            t = json.dumps(gold_spec(self.item))
        elif u.startswith("From the evidence"):
            t = json.dumps({"value": self.item["value"], "quote": f"reading {self.item['value']}"})
        else:
            t = json.dumps({"verdict": self.item["result"].upper(), "confidence": 0.5})
        return {"text": t, "finish": "stop", "in_tok": len(u) // 4, "out_tok": 20, "latency": 0.0, "cached": False}

def out_path(tag, model, evidence, method):
    p = RUNS / tag / slug(model) / evidence / f"{method}.jsonl"
    p.parent.mkdir(parents=True, exist_ok=True)
    return p

def existing(path):
    """(item ids already done, prompt hashes already in the file)."""
    if not path.exists():
        return set(), set()
    recs = [json.loads(l) for l in path.open() if l.strip()]
    return {r["item_id"] for r in recs}, {r.get("prompt_sha") for r in recs}

def run_one(llm, method, it, evidence, tag):
    ev = bundle(it, evidence) or bundle(it, "clean")
    if isinstance(llm, FakeLLM):
        llm.item = it
    res = METHODS[method](llm, it, ev)
    gold = it["result"].upper()
    keep = ["item_id", "domain", "series", "event", "split", "strike_type", "margin", "margin_steps", "value"]
    rec = {k: (None if pd.isna(it[k]) else it[k]) for k in keep}
    rec.update({"method": method, "model": llm.model, "tag": tag, "pipeline": methods.PIPE["name"],
                "prompt_sha": methods.prompt_sha(), "evidence": evidence if bundle(it, evidence) else "clean",
                "gold": gold, "correct": res["verdict"] == gold, **{k: v for k, v in res.items() if k != "value"},
                "pred_value": res.get("value")})
    for k in ("raw", "spec_raw", "fact_raw"):
        if rec.get(k):
            rec[k] = rec[k][:3000]
    return rec

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--methods", default="C1_direct,C2_cot,C4_spec_code")
    ap.add_argument("--tag", required=True, help="loop name; outputs go to runs/<tag>/")
    ap.add_argument("--pipeline", required=True, choices=sorted(PIPELINES))
    ap.add_argument("--split", default="dev")
    ap.add_argument("--domains", default="weather,fin,econ")
    ap.add_argument("--evidence", default="report")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--fake", action="store_true")
    a = ap.parse_args()

    methods.set_pipeline(a.pipeline)
    items = pd.read_parquet(PROC / "items_study.parquet")
    items = items[(items.split == a.split) & items.domain.isin(a.domains.split(","))]
    if a.limit:
        items = items.sample(min(a.limit, len(items)), random_state=0)
    llm = FakeLLM() if a.fake else __import__("llm").LLM(a.model)
    workers = 1 if a.fake else a.workers
    sha = methods.prompt_sha()
    for method in a.methods.split(","):
        path = out_path(a.tag, llm.model, a.evidence, method)
        done, shas = existing(path)
        if shas - {sha}:
            raise SystemExit(f"{path} holds outputs of another prompt version {shas - {sha}}; use a new --tag")
        todo = [r.to_dict() for _, r in items.iterrows() if r["item_id"] not in done]
        n_ok = n = fails = 0
        with ThreadPoolExecutor(workers) as ex, path.open("a") as f:
            futs = [ex.submit(run_one, llm, method, it, a.evidence, a.tag) for it in todo]
            for fu in as_completed(futs):
                try:
                    rec = fu.result()
                except Exception as e:
                    if "per day" in str(e) or "(TPD)" in str(e) or "(RPD)" in str(e):
                        raise SystemExit(f"daily limit reached: {str(e)[:200]}")
                    fails += 1
                    print(f"  item failed ({type(e).__name__}): {str(e)[:150]}", flush=True)
                    continue
                f.write(json.dumps(rec, default=str) + "\n"); f.flush()
                n += 1; n_ok += rec["correct"]
        print(f"{method}: {n} new items, {fails} failed, accuracy on new {n_ok / max(n, 1):.3f} -> {path.relative_to(RUNS)}",
              flush=True)

if __name__ == "__main__":
    main()
