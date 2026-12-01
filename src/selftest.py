import pandas as pd
from config import PROC
from evidence import cli_numbers
from methods import evaluate_spec, gold_spec, last_json, normalize_spec, verdict_of, parse_verdict, parse_value, spec_problem
from event_methods import parse_map, parse_specs, coherent

def items_all_event():
    """A weather event with a full ladder of 6 contracts (exactly one range is YES)."""
    from run_events import events
    for e in events("dev", ["weather"]):
        cs = e["contracts"]
        if len(cs) == 6 and sum(c["result"] == "yes" for c in cs) == 1:
            return cs
    raise AssertionError("no 6-contract weather event with one YES")

def main():
    items = pd.read_parquet(PROC / "items_study.parquet")
    agree = [evaluate_spec(gold_spec(r), r["value"]) == r["result"].upper() for _, r in items.iterrows()]
    assert all(agree), f"gold spec disagrees on {len(agree) - sum(agree)} items"
    agree_n = [evaluate_spec(normalize_spec(gold_spec(r)), r["value"]) == r["result"].upper() for _, r in items.iterrows()]
    assert all(agree_n), "normalize_spec changes a gold spec decision"
    w = items[items.domain == "weather"]
    obs = [cli_numbers(r.to_dict()).get(r["measure"], {}).get("observed") for _, r in w.iterrows()]
    parsed = sum(o is not None for o in obs)
    assert parsed == len(w), f"report numbers parsed on only {parsed} of {len(w)} weather items"
    # the observed value in the NWS report is the value Kalshi settled on, for every weather item
    assert all(o == v for o, v in zip(obs, w["value"])), "NWS report value differs from the settled value"
    assert evaluate_spec(normalize_spec({"comparator": "between", "threshold": [47, 48]}), 48.0) == "YES"
    assert evaluate_spec(normalize_spec({"comparator": "greater than", "threshold": "68°F"}), 68.0) == "NO"
    assert evaluate_spec({"comparator": ">", "threshold": 56}, 56.0) == "NO"
    assert evaluate_spec({"comparator": ">=", "threshold": 56}, 56.0) == "YES"
    assert evaluate_spec({"comparator": "<", "threshold": 49}, 49.0) == "NO"
    assert evaluate_spec({"comparator": "between", "low": 49, "high": 50}, 49.0) == "YES"
    assert evaluate_spec({"comparator": ">", "low": 1}, None) == "ABSTAIN"
    assert verdict_of(last_json('think... {"a": 1}\n{"verdict": "yes", "confidence": 0.9}')) == "YES"
    assert verdict_of(last_json("no json here")) == "INVALID"
    # robust I/O layer: deterministic parsing
    assert parse_verdict('{"verdict": "NO", "confidence": 0.8}')[0] == "NO"
    assert parse_verdict("After checking, the verdict is YES.")[0:3:2] == ("YES", "phrase")
    assert parse_verdict("I am not sure.")[0] in ("INVALID", None, "")
    assert parse_value('{"value": 70, "source": "MAXIMUM"}')[0] == 70
    assert parse_value('{"value": 102, "source": "TEMPERATURE (F) YESTERDAY   MAXIMUM')[0:3:2] == (102, "value prefix")
    assert spec_problem({"comparator": ">", "threshold": 56, "low": None, "high": None}) is None
    assert spec_problem({"comparator": "about", "threshold": 56}) is not None
    # whole events: verdict maps, spec lines and the coherence check
    ids = ["C01", "C02", "C03"]
    assert parse_map('{"C01": "yes", "C02": "NO"}\nC03: NO', ids) == {"C01": "YES", "C02": "NO", "C03": "NO"}
    assert parse_map('{"C01": "YES"}', ids)["C02"] == "INVALID"
    q, u, sp = parse_specs("QUANTITY: max temp at NYC | UNIT: F\nC01: < 70\nC02: between 70 71\nC03: >= 72", ids)
    assert q.startswith("max temp") and sp["C02"] == {"comparator": "between", "threshold": None, "low": 70.0, "high": 71.0}
    assert [evaluate_spec(sp[i], 71.0) for i in ids] == ["NO", "YES", "NO"]
    # unit marks (gpt-oss 20B writes "between 81° and 82°"); a mark must not reach into the next line
    _, _, sp = parse_specs("C01: <= 80°\nC02: between 81° and 82°\nC03: > 82°F", ids)
    assert sp["C02"]["low"] == 81.0 and sp["C02"]["high"] == 82.0 and sp["C03"]["threshold"] == 82.0, sp
    _, _, sp = parse_specs("C01: < $7,350\nC02: between $7,350 and $7,374.99\nC03: >= 7,375", ids)
    assert sp["C02"]["high"] == 7374.99 and len(sp) == 3, sp
    ev = items_all_event()
    gold = [c["result"].upper() for c in ev]
    assert coherent(ev, gold) and coherent(ev, gold, integer=True), "gold verdicts of an event must be coherent"
    k = next(i for i, g in enumerate(gold) if g == "YES")
    assert not coherent(ev, gold[:k] + ["NO"] + gold[k + 1:], integer=True), "no YES bucket in a full ladder is incoherent"
    assert not coherent(ev, ["YES"] * len(ev)), "every bucket YES is incoherent"
    print(f"selftest passed: gold spec reproduces all {len(items)} study outcomes; evaluator and parser checks ok")

if __name__ == "__main__":
    main()
