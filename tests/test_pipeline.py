"""Unit and plumbing tests. No API calls: model answers come from scripted stand-ins or run.py --fake.
Run from the repo root:  .venv/bin/python -m pytest -q tests"""
import hashlib, json, os, subprocess, sys
from pathlib import Path
import pytest
import methods
from methods import (evaluate_spec, normalize_spec, spec_slip, check_spec, check_fact, check_verdict, ask,
                     quote_found, last_json, verdict_of)
from llm import provider, cache_key, failed_generation

SRC = Path(__file__).resolve().parents[1] / "src"

class Scripted:
    """Returns the given texts in order and records every message list it was sent."""
    def __init__(self, *texts):
        self.texts, self.seen = list(texts), []
    def chat(self, messages, **kw):
        self.seen.append((messages, kw))
        return {"text": self.texts.pop(0), "finish": "stop", "in_tok": 1, "out_tok": 1, "latency": 0.0}

@pytest.fixture(autouse=True)
def reset_pipeline():
    methods.set_pipeline("v0")
    yield
    methods.set_pipeline("v0")

def test_evaluate_spec_edges():
    assert evaluate_spec({"comparator": ">", "threshold": 56}, 56.0) == "NO"
    assert evaluate_spec({"comparator": ">=", "threshold": 56}, 56.0) == "YES"
    assert evaluate_spec({"comparator": "<", "threshold": 49}, 49.0) == "NO"
    assert evaluate_spec({"comparator": "<=", "threshold": "49"}, 49.0) == "YES"
    assert evaluate_spec({"comparator": "between", "low": 49, "high": 50}, 50.0) == "YES"
    assert evaluate_spec({"comparator": "between", "low": 49, "high": 50}, 51.0) == "NO"
    assert evaluate_spec({"comparator": ">", "threshold": 1}, None) == "ABSTAIN"
    assert evaluate_spec(None, 3.0) == "ABSTAIN"
    assert evaluate_spec({"comparator": "about", "threshold": 1}, 3.0) == "ABSTAIN"

def test_normalize_spec_and_slip_types():
    s = {"comparator": "between", "threshold": [47, 48], "low": None, "high": None}
    assert spec_slip(s) == "both bounds in threshold"
    assert evaluate_spec(normalize_spec(s), 48.0) == "YES"
    s = {"comparator": "greater than", "threshold": "68°F"}
    assert "comparator in words" in spec_slip(s)
    assert evaluate_spec(normalize_spec(s), 68.0) == "NO"
    s = {"comparator": ">", "threshold": None, "low": None, "high": -0.2}
    assert spec_slip(s) == "bound in low/high"
    assert evaluate_spec(normalize_spec(s), 0.4) == "YES"
    assert spec_slip("not a dict") == "no spec"

def test_checks():
    assert check_spec({"comparator": ">", "threshold": 3}) is None
    assert check_spec({"comparator": "between", "low": 1, "high": 2}) is None
    assert check_spec({"comparator": "between", "low": 2, "high": 1}) is not None
    assert check_spec({"comparator": "between", "threshold": [1, 2]}) is not None
    assert check_spec({"comparator": "greater", "threshold": 3}) is not None
    assert check_spec(None) is not None
    assert check_fact({"value": 61, "quote": "x"}) is None and check_fact({"value": None}) is None
    assert check_fact({"value": "sixty"}) is not None and check_fact({"quote": "x"}) is not None
    assert check_verdict()({"verdict": "abstain"}) is None
    assert check_verdict(("YES", "NO"))({"verdict": "ABSTAIN"}) is not None

def test_ask_retry_only_when_pipeline_says_so():
    bad, good = '{"verdict": "YE', '{"verdict": "NO", "confidence": 0.9}'
    llm = Scripted(bad)
    rs, d, first = ask(llm, "q", 60, check=check_verdict(), json_out=True)  # v0: no retry, no JSON mode
    assert len(rs) == 1 and d is None and llm.seen[0][1]["json_mode"] is False
    methods.set_pipeline("v1")
    llm = Scripted(bad, good)
    rs, d, first = ask(llm, "q", 60, check=check_verdict(), json_out=True)
    assert len(rs) == 2 and verdict_of(d) == "NO" and first is None
    msgs, kw = llm.seen[1]
    assert kw["json_mode"] is True and msgs[2] == {"role": "assistant", "content": bad}
    assert msgs[3]["content"].startswith("Not usable:")
    llm = Scripted(bad, bad)  # a failed retry keeps the (unusable) first answer
    rs, d, first = ask(llm, "q", 60, check=check_verdict(), json_out=True)
    assert len(rs) == 2 and verdict_of(d) == "INVALID"

def test_quote_check_sends_back_a_value_that_is_not_in_its_quote():
    assert methods.quote_numbers("MINIMUM         58    137 PM") == [58.0, 137.0]
    assert methods.quote_numbers("between 53-54 degrees") == [53.0, 54.0]
    assert methods.quote_numbers("closed at $6,512.30.") == [6512.3]
    bad = {"value": 4.1, "quote": "Official reading for this contract's measured quantity: 3.7."}
    methods.set_pipeline("v2_nojson")
    assert check_fact(bad) is None  # loop 2 has no quote check
    methods.set_pipeline("v3_nojson")
    assert check_fact(bad) is not None
    assert check_fact({"value": None, "quote": "reading: 3.7"}) is not None
    assert check_fact({"value": 3.7, "quote": "reading: 3.7%"}) is None
    assert check_fact({"value": None, "quote": ""}) is None
    llm = Scripted(json.dumps(bad), '{"value": 3.7, "quote": "measured quantity: 3.7"}')
    r, fact, first = methods.extract_fact(llm, {"quantity": "CPI", "unit": "%"}, "measured quantity: 3.7")
    assert len(r) == 2 and fact["value"] == 3.7 and first["value"] == 4.1
    assert "not a number in your" in llm.seen[1][0][3]["content"]

def test_loop3b_quote_must_be_in_the_evidence_and_the_quantity_is_bare():
    ev = "Official reading for this contract's measured quantity: 3.7."
    made_up = {"value": 4.2, "quote": "4.2"}
    methods.set_pipeline("v3_nojson")
    assert check_fact(made_up, ev) is None  # loop 3 only checks the value against the quote
    assert "not the condition" not in methods.spec_prompt()
    methods.set_pipeline("v3b_nojson")
    assert "not in the evidence" in check_fact(made_up, ev)
    assert check_fact({"value": 3.7, "quote": "measured quantity: 3.7"}, ev) is None
    assert check_fact({"value": None, "quote": ""}, ev) is None
    assert "not the condition or the threshold" in methods.spec_prompt()
    llm = Scripted('{"quantity": "CPI", "unit": "%", "comparator": ">", "threshold": 4.2}')
    methods.write_spec(llm, {"title": "t", "yes_sub_title": "y", "rules_primary": "r", "rules_secondary": ""})
    assert "not the condition or the threshold" in llm.seen[0][0][1]["content"]

def test_loop3c_masks_the_bounds_in_the_quantity_the_extractor_sees():
    spec = {"quantity": "the CPI increases by more than 4.0% in the twelve months ending September 2026",
            "unit": "%", "comparator": ">", "threshold": 4}
    assert methods.mask_bounds(spec["quantity"], spec) == \
        "the CPI increases by more than X% in the twelve months ending September 2026"
    rng = {"quantity": "S&P 500 close between 7,675 and 7,699.99 on Oct 15", "comparator": "between",
           "low": 7675, "high": 7699.99, "threshold": None}
    assert methods.mask_bounds(rng["quantity"], rng) == "S&P 500 close between X and X on Oct 15"
    for p, masked in (("v3b_nojson", False), ("v3c_nojson", True)):
        methods.set_pipeline(p)
        llm = Scripted('{"value": 3.7, "quote": "reading: 3.7"}')
        methods.extract_fact(llm, spec, "reading: 3.7")
        assert ("more than X%" in llm.seen[0][0][1]["content"]) is masked

def test_free_text_calls_never_use_json_mode():
    methods.set_pipeline("v1")
    llm = Scripted('reasoning...\n{"verdict": "YES", "confidence": 1}')
    ask(llm, "q", 400, check=check_verdict())  # chain of thought: json_out False
    assert llm.seen[0][1]["json_mode"] is False

def test_v0_prompts_match_the_draft():
    # the draft's extractor prompt, byte for byte, so v0 reproduces the first draft (and its cache keys)
    draft = ('From the evidence, extract the measured value of this quantity: Q (unit: U).\n'
             'Copy the line you used, word for word, as "quote". If the evidence does not state it, use null.\n'
             'Return only JSON: {"value": <number or null>, "quote": "<text>"}\n\nEvidence:\nE')
    got = methods.FACT_PROMPT.format(quantity="Q", unit="U", quote_rule=methods.QUOTE_RULES["verbatim"], evidence="E")
    assert got == draft
    assert methods.system() == methods.SYSTEM
    methods.set_pipeline("v1_hint")
    assert methods.system().startswith(methods.SYSTEM) and methods.system() != methods.SYSTEM

def test_prompt_sha_changes_with_the_pipeline():
    a = methods.prompt_sha()
    methods.set_pipeline("v1")
    assert methods.prompt_sha() != a

def test_quote_found():
    ev = "  MAXIMUM         61   1052 AM  78    1938  57"
    assert quote_found("MAXIMUM 61", ev) is True
    assert quote_found("MAXIMUM 62", ev) is False
    assert quote_found("", ev) is None and quote_found("(gold value)", ev) is None

def test_parsing():
    assert verdict_of(last_json('think {"a": 1}\n{"verdict": "yes", "confidence": 0.9}')) == "YES"
    assert verdict_of(last_json("no json here")) == "INVALID"
    assert verdict_of("not a dict") == "INVALID"

def test_provider_routing_and_cache_key():
    url, api_model, key = provider("ollama/llama3.1-8b-8k")
    assert "11434" in url and api_model == "llama3.1-8b-8k" and key is None
    url, api_model, key = provider("allam-2-7b")
    assert "groq" in url and api_model == "allam-2-7b" and key == "GROQ_API_KEY"
    msgs = [{"role": "user", "content": "x"}]
    old = hashlib.sha256(json.dumps(["m", msgs, 0.0, 60, 0, None]).encode()).hexdigest()
    assert cache_key("m", msgs, 0.0, 60, 0, None, False) == old  # draft-compatible key when JSON mode is off
    assert cache_key("m", msgs, 0.0, 60, 0, None, True) != old

def test_failed_generation_is_read_from_the_error_body():
    class E:  # shape of Groq's json_validate_failed error
        body = {"error": {"code": "json_validate_failed", "failed_generation": '{"value": 6'}}
    assert failed_generation(E()) == '{"value": 6'
    class Other:
        body = {"error": {"code": "model_not_found", "message": "no"}}
    assert failed_generation(Other()) is None

def run(args, env):
    return subprocess.run([sys.executable, *args], cwd=SRC, env=env, capture_output=True, text=True)

def test_end_to_end_fake_runs_and_evaluation(tmp_path):
    env = {**os.environ, "KR_RUNS": str(tmp_path / "runs"), "KR_LOOPS_OUT": str(tmp_path / "loops"),
           "FAKE_BROKEN": "1"}
    common = ["run.py", "--fake", "--limit", "10", "--methods", "C1_direct,C4_spec_code,C3_spec_prose"]
    p = run(common + ["--tag", "a", "--pipeline", "v1"], env)
    assert p.returncode == 0, p.stderr
    assert "accuracy on new 1.000" in p.stdout  # the retry repairs every broken first answer
    p = run(common + ["--tag", "b", "--pipeline", "v0"], env)
    assert "accuracy on new 0.000" in p.stdout  # v0 has no retry
    p = run(common + ["--tag", "a", "--pipeline", "v0"], env)  # same tag, other prompts: refused
    assert p.returncode != 0 and "another prompt version" in (p.stdout + p.stderr)
    rec = json.loads((tmp_path / "runs/a/fake/report/C4_spec_code.jsonl").read_text().splitlines()[0])
    assert rec["pipeline"] == "v1" and rec["retries"] == 2 and rec["verdict_first"] == "ABSTAIN"
    assert rec["spec_raw"] and rec["fact_raw"] and "---retry---" in rec["fact_raw"]
    p = run(["loop_eval.py", "--tag", "a", "--models", "fake"], env)
    assert p.returncode == 0, p.stderr
    s = json.loads((tmp_path / "loops/a/fake/report_dev/summary.json").read_text())
    c4 = next(r for r in s["L2_overall"] if r["method"] == "C4_spec_code")
    assert c4["acc"] == 1.0 and c4["acc_first"] == 0.0 and c4["retried"] == 1.0
    assert s["L1_components"]["C4_spec_code"]["spec_exact"] == 1.0
