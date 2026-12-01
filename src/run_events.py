"""Run the event-level methods (event_methods.py). One record per event and method in
runs/<model>/events/<method>.jsonl. Contracts: every settled market of each study event (items_all), ordered by threshold."""
import argparse, json
from concurrent.futures import ThreadPoolExecutor, as_completed
import pandas as pd
from config import PROC, RUNS, slug
from evidence import bundle
from event_methods import EVENT_METHODS, cid, coherent
from llm import LLM

def events(split, domains, subset_events=None):
    a = pd.read_parquet(PROC / "items_all.parquet")
    s = pd.read_parquet(PROC / "items_study.parquet")
    s = s[(s.split == split) & s.domain.isin(domains)]
    if subset_events:
        s = s[s.event.isin(subset_events)]
    a = a[a.event.isin(s.event.unique()) & a.gold_rule.notna() & (a.gold_rule == a.result)]
    out = []
    for e, g in a.groupby("event"):
        g = g.assign(_k=g.floor.fillna(g.cap - 1e6)).sort_values(["_k", "cap"]).drop(columns="_k")
        rep = s[s.event == e].iloc[0].to_dict()
        out.append({"event": e, "series": rep["series"], "domain": rep["domain"], "split": split,
                    "contracts": g.to_dict("records"), "evidence": bundle(rep, "report") or bundle(rep, "clean")})
    return out

def run_one(llm, method, ev):
    cs = ev["contracts"]
    res = EVENT_METHODS[method](llm, cs, ev["evidence"])
    ids = [cid(i) for i in range(len(cs))]
    pred = [res["verdicts"][i] for i in ids]
    gold = [c["result"].upper() for c in cs]
    rec = {k: ev[k] for k in ("event", "series", "domain", "split")}
    rec.update({"method": method, "n": len(cs), "item_ids": [c["item_id"] for c in cs], "pred": pred, "gold": gold,
                "n_correct": sum(p == g for p, g in zip(pred, gold)), "n_invalid": sum(p == "INVALID" for p in pred),
                "all_correct": pred == gold, "coherent": coherent(cs, pred), "n_yes_pred": pred.count("YES"),
                "n_yes_gold": gold.count("YES"), **{k: v for k, v in res.items() if k != "verdicts"}})
    return rec

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--methods", default="E1_direct,E4_spec_code")
    ap.add_argument("--split", default="test")
    ap.add_argument("--domains", default="weather,fin,econ")
    ap.add_argument("--subset", default="", help="file of item_ids; keeps the events that contain them")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--events", default="", help="comma list of event tickers (pilot runs)")
    ap.add_argument("--max-contracts", type=int, default=0, help="skip larger events (ALLaM 7B has a 4,096-token window)")
    ap.add_argument("--fake", action="store_true")
    a = ap.parse_args()
    sub = None
    if a.subset:
        ids = set((PROC.parent.parent / a.subset).read_text().split())
        st = pd.read_parquet(PROC / "items_study.parquet")
        sub = set(st[st.item_id.isin(ids)].event)
    evs = events(a.split, a.domains.split(","), sub)
    if a.events:
        evs = [e for e in evs if e["event"] in a.events.split(",")]
    if a.max_contracts:
        evs = [e for e in evs if len(e["contracts"]) <= a.max_contracts]
    if a.fake:
        from fake_llm import FakeEventLLM
        llm = FakeEventLLM()
    else:
        llm = LLM(a.model)
    for method in a.methods.split(","):
        path = RUNS / slug(llm.model) / "events" / f"{method}.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        done = {json.loads(l)["event"] for l in path.open()} if path.exists() else set()
        todo = [e for e in evs if e["event"] not in done]
        n = c = t = 0
        with ThreadPoolExecutor(1 if a.fake else a.workers) as ex, path.open("a") as f:
            futs = [ex.submit(run_one, llm, method, e) for e in todo]
            for fu in as_completed(futs):
                try:
                    rec = fu.result()
                except Exception as e:
                    print(f"  event failed ({type(e).__name__}): {str(e)[:150]}", flush=True)
                    continue
                f.write(json.dumps(rec, default=str) + "\n"); f.flush()
                n += 1; c += rec["n_correct"]; t += rec["n"]
        print(f"{method}: {n} new events, contract accuracy on new {c / max(t, 1):.3f} -> {path.relative_to(RUNS)}", flush=True)

if __name__ == "__main__":
    main()
