"""Tests of the final pipeline. No API calls: model replies come from scripted stand-ins or the committed outputs.
Run from the repo root: python3 -m pytest -q"""
import httpx2 as httpx  # the HTTP library of the pinned openai package
import openai
import pytest
import llm as llm_mod
from llm import LLM, CacheMiss
from methods import (evaluate_spec, normalize_spec, spec_problem, parse_verdict, parse_value, structured_r, direct_r,
                     value_check, checked_value)
from event_methods import parse_specs

class Scripted:
    """Returns the given texts in order and records every message list it was sent."""
    def __init__(self, *texts):
        self.texts, self.seen = list(texts), []
    def chat(self, messages, **kw):
        self.seen.append(messages)
        return {"text": self.texts.pop(0), "in_tok": 10, "out_tok": 5, "think_tok": 0, "latency": 0.0}

# spec execution -------------------------------------------------------------------------------------------------------

def test_evaluate_spec_edges():
    assert evaluate_spec({"comparator": ">", "threshold": 56}, 56.0) == "NO"
    assert evaluate_spec({"comparator": ">=", "threshold": 56}, 56.0) == "YES"
    assert evaluate_spec({"comparator": "<", "threshold": 78}, 77.0) == "YES"
    assert evaluate_spec({"comparator": "<=", "threshold": "49"}, 49.0) == "YES"
    assert evaluate_spec({"comparator": "between", "low": 7350, "high": 7374.9999}, 7374.99) == "YES"
    assert evaluate_spec({"comparator": "between", "low": 49, "high": 50}, 51.0) == "NO"
    assert evaluate_spec({"comparator": ">", "threshold": 1}, None) == "ABSTAIN"
    assert evaluate_spec(None, 3.0) == "ABSTAIN"
    assert evaluate_spec({"comparator": "about", "threshold": 1}, 3.0) == "ABSTAIN"

def test_spec_canonical_form():
    s = {"comparator": "between", "threshold": [47, 48], "low": None, "high": None}
    assert spec_problem(s) is not None
    c = normalize_spec(s)
    assert spec_problem(c) is None and evaluate_spec(c, 48.0) == "YES"
    assert spec_problem({"comparator": ">", "threshold": None}) is not None
    assert spec_problem("not a dict") is not None

# robust I/O layer -----------------------------------------------------------------------------------------------------

def test_parse_verdict_fallbacks():
    assert parse_verdict('{"verdict": "yes", "confidence": 0.9}')[::2] == ("YES", "json")
    assert parse_verdict("The value is 77, so the verdict is NO.")[::2] == ("NO", "phrase")
    assert parse_verdict("I cannot tell.")[0] == "INVALID"

def test_parse_value_cut_off_json():
    assert parse_value('{"value": 61, "source": "MAXIMUM"}')[0] == 61.0
    v, _, how = parse_value('{"value": 61, "source": "MAXIMUM 61 4:51 PM 9')
    assert (v, how) == (61.0, "value prefix")

def test_structured_r_repairs_and_code_decides():
    it = {"title": "High temp in NYC?", "yes_sub_title": "77° or below", "rules_primary": "below 78", "rules_secondary": ""}
    llm = Scripted('{"quantity": "max temp", "unit": "F", "comparator": "between", "threshold": [70, 77]}',
                   '{"value": 77, "source": "MAXIMUM 77')
    r = structured_r(llm, it, "MAXIMUM 77 2:59 PM 84 1920")
    assert r["verdict"] == "YES" and r["value"] == 77.0
    assert "spec canonicalized" in r["repairs"] and "value from cut-off JSON" in r["repairs"]
    assert r["calls"] == 2

def test_direct_r_retries_once():
    it = {"title": "t", "yes_sub_title": "y", "rules_primary": "r", "rules_secondary": ""}
    llm = Scripted("no idea", '{"verdict": "NO", "confidence": 0.8}')
    r = direct_r(llm, it, "evidence")
    assert r["verdict"] == "NO" and r["calls"] == 2 and r["repairs"] == ["verdict retry"]

def test_e4_spec_lines_with_unit_marks():
    text = "QUANTITY: max temp | UNIT: F\nC01: <= 80°\nC02: between 81° and 82°\nC03: ≥ 83\nC04: Average price <= 4.09"
    _, _, s = parse_specs(text, ["C01", "C02", "C03", "C04"])
    assert s["C02"] == {"comparator": "between", "threshold": None, "low": 81.0, "high": 82.0}
    assert s["C03"]["comparator"] == ">=" and "C04" not in s  # words before the comparator stay invalid (strict)

# value check ----------------------------------------------------------------------------------------------------------

REPORT = """CLIMATE SUMMARY FOR NOVEMBER 11 2026
TEMPERATURE (F)
 YESTERDAY
  MAXIMUM         75   5:11 PM  87    2015  73      2       75
  MINIMUM         49   1151 PM  30    1879  56     -7       52
  AVERAGE         62                      65     -3       64
PRECIPITATION (IN)
  YESTERDAY        0.00          1.87  1990   0.08  -0.08     0.00"""

def test_value_check_flags_record_and_normal():
    assert value_check(REPORT, 75)["status"] == "ok"
    c = value_check(REPORT, 87)  # the record high (gpt-oss 20B, KXHIGHAUS-26NOV11)
    assert c["status"] == "flagged" and c["suggested"] == 75.0
    assert checked_value(REPORT, 56)[0] == 49.0  # the normal low
    assert value_check(REPORT, 1151)["status"] == "flagged"  # a time without a colon is not first
    assert value_check(REPORT, 999)["status"] == "not_found"
    assert value_check(REPORT, None)["status"] == "no_value"

def test_value_check_skips_day_numbers_in_labels():
    # ALLaM 2 7B, KXLOWTNYC-26NOV14: it returned last year's rainfall since Jan 1; "1" is part of the label
    c = value_check("  SINCE JAN 1     41.72                     43.18  -1.46    34.72", 34.72)
    assert c["status"] == "flagged" and c["suggested"] == 41.72
    assert value_check("NOVEMBER 15 2026......SUNRISE   645 AM", 2026)["status"] == "not_found"

def test_value_check_record_mark_and_missing():
    assert value_check("  MAXIMUM         87R  207 PM   87    1975  70     17       64", 87)["status"] == "ok"
    assert value_check("  MAXIMUM         MM   48       70    1938  71     MM       60", 48)["status"] == "ok"

def test_value_check_on_saved_gpt_oss_events():
    import cache_fixes, run_events
    evs = {e["event"]: e for e in run_events.events("test", ["weather"])}
    out = cache_fixes.e4_value_check("openai/gpt-oss-20b", evs)
    assert out["replay_mismatch"] == 0
    assert (out["flagged"], out["fixed"], out["false_alarms"]) == (4, 4, 0)
    assert out["weather_correct_after"] == out["weather_contracts"] == 300

# client ---------------------------------------------------------------------------------------------------------------

def test_auth_error_is_not_retried(tmp_path, monkeypatch):
    calls = []
    def create(**kw):
        calls.append(kw)
        raise openai.AuthenticationError("bad key", response=httpx.Response(401, request=httpx.Request("POST", "https://x")),
                                         body=None)
    c = LLM("qwen/qwen3.8-27b", cache_path=tmp_path / "cache.jsonl")
    monkeypatch.setattr(c.client.chat.completions, "create", create)
    monkeypatch.setattr(llm_mod.time, "sleep", lambda s: pytest.fail("a 401 must not be retried"))
    with pytest.raises(openai.AuthenticationError):
        c.chat([{"role": "user", "content": "hi"}], max_tokens=5)
    assert len(calls) == 1

def test_cache_only_client(tmp_path):
    c = LLM("qwen/qwen3.8-27b", cache_path=tmp_path / "cache.jsonl", cache_only=True)
    with pytest.raises(CacheMiss):
        c.chat([{"role": "user", "content": "not cached"}], max_tokens=5)
