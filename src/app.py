"""Demo app: streamlit run src/app.py
Tab 1 settles one contract with C1 (direct), C2 (chain of thought) and C4 (spec + code).
Tab 2 settles every contract of one event with E1 (direct) and E4 (spec + code).
Tab 3 shows the main result tables (results/final/numbers.json).
"Saved run" replays the outputs in runs/ (no API calls). "Live" calls the model; calls that were made before
come from the cache in runs/cache.jsonl, so they cost nothing."""
import json
import pandas as pd
import streamlit as st
from config import PROC, RUNS, ROOT, slug
from evidence import bundle
from methods import METHODS, gold_spec
from event_methods import EVENT_METHODS, cid, coherent
from llm import LLM

st.set_page_config(page_title="Kalshi rule resolution", layout="wide")
st.title("When does executing contract rules help?")
st.caption("Settling real Kalshi markets from their rules and the official evidence. Gold label: Kalshi's own outcome.")

MODELS = {"Qwen 3.8 27B": "qwen/qwen3.8-27b", "gpt-oss 20B": "openai/gpt-oss-20b", "Gemma 4 31B": "gemma-4-31b-it",
          "ALLaM 2 7B": "allam-2-7b"}
ITEM_METHODS = {"C1 direct": "C1_direct_r", "C2 chain of thought": "C2_cot_r", "C4 spec + code": "C4_spec_code_r"}

@st.cache_data
def items():
    return pd.read_parquet(PROC / "items_study_feat.parquet")

@st.cache_data
def saved(model, folder, method):
    p = RUNS / slug(model) / folder / f"{method}.jsonl"
    rows = [json.loads(l) for l in p.open()] if p.exists() else []
    key = "event" if folder == "events" else "item_id"
    return {r[key]: r for r in rows if r.get("split") == "test" or folder == "events"}

@st.cache_data
def event_list():
    from run_events import events
    return {e["event"]: e for e in events("test", ["weather", "fin", "econ"])}

def mark(v, gold):
    return f"{v} ✅" if v == gold else f"{v} ❌"

with st.sidebar:
    model_name = st.selectbox("Model", list(MODELS))
    model = MODELS[model_name]
    mode = st.radio("Outputs", ["Saved run", "Live (uses the cache)"])
    st.caption("Saved run replays the test-split outputs that the report uses.")

tab1, tab2, tab3 = st.tabs(["One contract", "Whole event", "Results"])

def one_contract():
    df = items()
    df = df[df.split == "test"]
    have = set.union(*[set(saved(model, "report", m)) for m in ITEM_METHODS.values()]) if mode == "Saved run" else set(df.item_id)
    df = df[df.item_id.isin(have)]
    c = st.columns(3)
    domain = c[0].selectbox("Domain", sorted(df.domain.unique()) or ["weather"])
    sub = df[df.domain == domain]
    if c[1].checkbox("Only items where the methods disagree", value=False) and mode == "Saved run":
        runs = {m: saved(model, "report", m) for m in ITEM_METHODS.values()}
        sub = sub[[len({runs[m][i]["verdict"] for m in runs if i in runs[m]}) > 1 for i in sub.item_id]]
    if c[2].checkbox("Only items with a distractor that flips the answer", value=False):
        sub = sub[sub.distractor_flip]
    if sub.empty:
        st.info("No item matches these filters for this model yet.")
        return
    item_id = st.selectbox("Market", sub.item_id.tolist())
    it = sub[sub.item_id == item_id].iloc[0].to_dict()
    ev = bundle(it, "report") or bundle(it, "clean")
    gold = it["result"].upper()

    left, right = st.columns([1, 1])
    with left:
        st.subheader("Contract")
        st.markdown(f"**{it['title']}**  \nYES if: {it['yes_sub_title']}")
        st.caption(it["rules_primary"])
        st.subheader("Evidence")
        st.code(ev, language=None)
    with right:
        st.subheader("Gold")
        st.json({"settled value": it["value"], "outcome": gold, "gold spec": gold_spec(it)})
        go = mode == "Saved run" or st.button("Run the 3 methods")
        if go:
            llm = None if mode == "Saved run" else LLM(model)
            for label, m in ITEM_METHODS.items():
                r = saved(model, "report", m).get(item_id) if llm is None else METHODS[m](llm, it, ev)
                if r is None:
                    st.markdown(f"**{label}:** not run for this item")
                    continue
                st.markdown(f"### {label}: {mark(r['verdict'], gold)}")
                if m == "C4_spec_code_r":
                    st.json({"spec written by the model": r.get("spec"), "value extracted by the model": r.get("value"),
                             "source line": r.get("quote")})
                    st.caption("Python applies the spec to the value. The model never compares numbers.")
                else:
                    st.text(str(r.get("raw", ""))[:1500])
                if r.get("repairs"):
                    st.caption("Robust I/O layer: " + ", ".join(r["repairs"]))
                st.caption(f"{r['calls']} call(s), {r['in_tok'] + r['out_tok']} tokens")

def whole_event():
    evs = event_list()
    done = set(saved(model, "events", "E1_direct")) & set(saved(model, "events", "E4_spec_code"))
    names = [e for e in evs if e in done] if mode == "Saved run" else list(evs)
    if not names:
        st.info("No saved event runs for this model yet.")
        return
    sizes = {e: len(evs[e]["contracts"]) for e in names}
    big_first = sorted(names, key=lambda e: -sizes[e])
    event = st.selectbox("Event (number of contracts)", big_first, format_func=lambda e: f"{e} ({sizes[e]})")
    e = evs[event]
    cs = e["contracts"]
    st.markdown(f"**{cs[0]['title']}** and {len(cs) - 1} sibling contracts. Settled value: **{cs[0]['value']}**")
    with st.expander("Evidence"):
        st.code(e["evidence"], language=None)
    go = mode == "Saved run" or st.button("Run E1 and E4 on the whole event")
    if go:
        llm = None if mode == "Saved run" else LLM(model)
        res = {}
        for m in ("E1_direct", "E4_spec_code"):
            if llm is None:
                r = saved(model, "events", m)[event]
                res[m] = {"pred": r["pred"], **r}
            else:
                r = EVENT_METHODS[m](llm, cs, e["evidence"])
                res[m] = {"pred": [r["verdicts"][cid(i)] for i in range(len(cs))], **r}
        gold = [c["result"].upper() for c in cs]
        tab = pd.DataFrame({"contract": [cid(i) for i in range(len(cs))], "YES if": [c["yes_sub_title"] for c in cs],
                            "gold": gold, "E1 direct": res["E1_direct"]["pred"], "E4 spec + code": res["E4_spec_code"]["pred"]})
        a, b = st.columns(2)
        for col, m, label in ((a, "E1_direct", "E1 direct"), (b, "E4_spec_code", "E4 spec + code")):
            p = res[m]["pred"]
            n_ok = sum(x == y for x, y in zip(p, gold))
            col.metric(label, f"{n_ok} of {len(cs)} correct",
                       "one value explains all verdicts" if coherent(cs, p, integer=e["domain"] == "weather") else "no single value explains these verdicts",
                       delta_color="normal" if coherent(cs, p, integer=e["domain"] == "weather") else "inverse")
            col.caption(f"{res[m]['calls']} call(s), {res[m]['in_tok'] + res[m]['out_tok']} tokens")
        st.markdown(f"E4 extracted value: **{res['E4_spec_code'].get('value')}** (quantity: {res['E4_spec_code'].get('quantity', '')})")
        wrong = tab[(tab["E1 direct"] != tab.gold) | (tab["E4 spec + code"] != tab.gold)]
        st.markdown(f"Contracts where a method is wrong: {len(wrong)}")
        st.dataframe(tab.style.apply(lambda r: ["background-color: #f6d5d5" if (c in ("E1 direct", "E4 spec + code") and r[c] != r["gold"]) else "" for c in r.index], axis=1),
                     hide_index=True, use_container_width=True, height=min(38 * len(cs) + 40, 600))

def results():
    p = ROOT / "results" / "final" / "numbers.json"
    if not p.exists():
        st.info("Run python3 src/final_report.py first.")
        return
    N = json.loads(p.read_text())
    rows = []
    for name, r in ((k, v) for k, v in N.items() if not k.startswith("_")):
        for m, x in (r.get("test", {}).get("methods") or {}).items():
            rows.append({"model": name, "method": m, "items": x["n"], "accuracy": x["acc"], "balanced accuracy": x["bal_acc"],
                         "tokens per item": round(x["tok_in"] + x["tok_out"]), "calls per item": x["calls"]})
    st.subheader("Held-out test, one contract at a time (strict scoring)")
    st.dataframe(pd.DataFrame(rows), hide_index=True, use_container_width=True)
    rows = []
    for name, r in ((k, v) for k, v in N.items() if not k.startswith("_")):
        for m, x in (r.get("events", {}).get("methods") or {}).items():
            rows.append({"model": name, "method": m, "events": x["events"], "contracts": x["contracts"], "contract accuracy": x["acc"],
                         "events all correct": x["all_correct"], "coherent": x["coherent"], "tokens per contract": round(x["tok_per_contract"])})
    st.subheader("Held-out test, whole events")
    st.dataframe(pd.DataFrame(rows), hide_index=True, use_container_width=True)

with tab1:
    one_contract()
with tab2:
    whole_event()
with tab3:
    results()
