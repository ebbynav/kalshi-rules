import hashlib, json, re
from collections import Counter
from config import PIPELINES

# The active pipeline version (config.PIPELINES). run.py sets it before running; v0 reproduces the draft exactly.
PIPE = {}

def set_pipeline(name):
    PIPE.clear()
    PIPE.update(PIPELINES[name])
    PIPE["name"] = name

set_pipeline("v0")

SYSTEM = ("You resolve prediction market contracts. Apply the contract's written rules to the evidence. "
          "Answer YES if the rules' YES condition is met, NO if it is not met, and ABSTAIN only if the evidence cannot decide.")
HINT = (" When the evidence lists several numbers, use the measured value for the quantity, place and date the rules "
        "name, not reference values such as normals, records or last year's values.")
VERDICT_JSON = 'Return only JSON: {"verdict": "YES" | "NO" | "ABSTAIN", "confidence": <number from 0 to 1>}'
VERDICT_LAST = VERDICT_JSON[0].lower() + VERDICT_JSON[1:]
NO_EVIDENCE = ("No evidence is available. You must still answer YES or NO with your best guess "
               "of how this market settled; do not abstain.")
COT_TAIL = "Reason step by step in at most 150 words. Then, on the last line, "
COMPARATORS = {"greater": ">", "greater_or_equal": ">=", "less": "<", "less_or_equal": "<=", "between": "between"}
SYMBOLS = (">", ">=", "<", "<=", "between")

SOURCE_NOTE = (" The evidence given is the official record of the measurement the rules describe; treat it as the "
               "settlement source, even if the rules name the publisher differently.")

def system():
    # source_note is only set in pipelines from loop 2 on, so earlier versions keep their exact prompts and hashes
    return SYSTEM + (HINT if PIPE["hint"] else "") + (SOURCE_NOTE if PIPE.get("source_note") else "")

def contract(it, rules=True):
    s = f"Market title: {it['title']}\n"
    if rules:
        s += f"YES outcome label: {it['yes_sub_title']}\nRules:\n{it['rules_primary']}\n{it['rules_secondary']}".rstrip()
    return s

def last_json(text):
    for m in reversed(list(re.finditer(r"\{[^{}]*\}", text or "", re.S))):
        try:
            return json.loads(m.group(0))
        except json.JSONDecodeError:
            continue
    return None

def verdict_of(d):
    v = str((d or {}).get("verdict", "")).upper().strip() if isinstance(d, dict) else ""
    return v if v in {"YES", "NO", "ABSTAIN"} else "INVALID"

def conf_of(d):
    try:
        return float((d or {}).get("confidence"))
    except (TypeError, ValueError, AttributeError):
        return None

def to_num(x):
    try:
        return float(str(x).replace(",", "").replace("$", "").replace("%", "").replace("°", ""))
    except (TypeError, ValueError):
        return None

# ---- schema checks: None if the answer is usable, else the reason sent back in the retry ----

def check_verdict(allowed=("YES", "NO", "ABSTAIN")):
    def check(d):
        return None if verdict_of(d) in allowed else f'"verdict" must be one of {", ".join(allowed)}'
    return check

def check_spec(d):
    if not isinstance(d, dict):
        return "no JSON object"
    c = d.get("comparator")
    if c not in SYMBOLS:
        return '"comparator" must be one of ">", ">=", "<", "<=", "between"'
    if c == "between":
        lo, hi = to_num(d.get("low")), to_num(d.get("high"))
        if lo is None or hi is None or lo > hi:
            return 'for "between", "low" and "high" must be numbers with low <= high'
    elif to_num(d.get("threshold")) is None:
        return f'for "{c}", "threshold" must be a number'
    return None

def quote_numbers(quote):
    """The numbers written in a quote ("53-54" is two numbers, not 53 and -54)."""
    nums = [to_num(x) for x in re.findall(r"(?<![\d.])-?\d[\d,]*(?:\.\d+)?", str(quote or ""))]
    return [n for n in nums if n is not None]

def check_fact(d, ev=None):
    if not isinstance(d, dict) or "value" not in d:
        return 'no JSON object with a "value" field'
    if d["value"] is not None and to_num(d["value"]) is None:
        return '"value" must be a number or null'
    if PIPE.get("quote_check") == "evidence" and ev is not None and quote_found(d.get("quote"), ev) is False:
        return 'your "quote" is not in the evidence; copy it word for word from the evidence'
    if PIPE.get("quote_check"):  # the value has to be one of the numbers in the extractor's own quote
        v, nums = to_num(d["value"]), quote_numbers(d.get("quote"))
        if v is None and nums:
            return 'your "quote" shows a number but "value" is null; give the number from the quote'
        if v is not None and not any(abs(v - n) < 1e-9 for n in nums):
            return f'"value" {d["value"]} is not a number in your "quote"; copy the value from the quote'
    return None

# ---- one model call, with the pipeline's JSON mode and one schema-checked retry ----

def ask(llm, user, max_tokens, temperature=0.0, sample=0, check=None, json_out=False):
    """Returns (responses, parsed answer, parsed first answer). json_out: the whole answer is JSON, so the
    pipeline's JSON mode applies. With retry on, an answer that fails `check` is sent back once with the reason;
    the second answer is kept only if it passes. The retry is its own cache entry."""
    jm = bool(json_out and PIPE["json_mode"])
    msgs = [{"role": "system", "content": system()}, {"role": "user", "content": user}]
    rs = [llm.chat(msgs, temperature=temperature, max_tokens=max_tokens, sample=sample, json_mode=jm)]
    first = d = last_json(rs[0]["text"])
    why = check(d) if (check and PIPE["retry"]) else None
    if why:
        msgs = msgs + [{"role": "assistant", "content": rs[0]["text"][-400:]},
                       {"role": "user", "content": f"Not usable: {why}. Reply with only the JSON object."}]
        rs.append(llm.chat(msgs, temperature=temperature, max_tokens=max_tokens, sample=sample, json_mode=jm))
        d2 = last_json(rs[1]["text"])
        if check(d2) is None:
            d = d2
    return rs, d, first

def usage(rs):
    return {"calls": len(rs), "in_tok": sum(r["in_tok"] for r in rs), "out_tok": sum(r["out_tok"] for r in rs),
            "latency": round(sum(r["latency"] for r in rs), 3), "finish": [r.get("finish") for r in rs]}

def texts(rs):
    return "\n---retry---\n".join(r["text"] for r in rs)

# ---- methods ----

def direct(llm, it, ev, rules=True, evidence=True):
    body = contract(it, rules)
    if evidence:
        user, allowed = f"{body}\n\nEvidence:\n{ev}\n\n{VERDICT_JSON}", ("YES", "NO", "ABSTAIN")
    else:
        user, allowed = f"{body}\n\n{NO_EVIDENCE}\n\n{VERDICT_JSON}", ("YES", "NO")
    rs, d, first = ask(llm, user, 60, check=check_verdict(allowed), json_out=True)
    return {"verdict": verdict_of(d), "verdict_first": verdict_of(first), "confidence": conf_of(d),
            "raw": texts(rs), "retries": len(rs) - 1, **usage(rs)}

def cot(llm, it, ev, temperature=0.0, sample=0, extra=""):
    user = f"{contract(it)}{extra}\n\nEvidence:\n{ev}\n\n{COT_TAIL}{VERDICT_LAST}"
    rs, d, first = ask(llm, user, 400, temperature, sample, check=check_verdict())
    return {"verdict": verdict_of(d), "verdict_first": verdict_of(first), "confidence": conf_of(d),
            "raw": texts(rs), "retries": len(rs) - 1, **usage(rs)}

def cot_sc(llm, it, ev, k=5):
    outs = [cot(llm, it, ev, temperature=0.7, sample=i + 1) for i in range(k)]
    votes = Counter(o["verdict"] for o in outs if o["verdict"] != "INVALID")
    top = votes.most_common()
    verdict = top[0][0] if top and (len(top) == 1 or top[0][1] > top[1][1]) else "ABSTAIN"
    agree = top[0][1] / k if top else 0.0
    return {"verdict": verdict, "verdict_first": verdict, "confidence": agree,
            "raw": json.dumps([o["verdict"] for o in outs]), "retries": sum(o["retries"] for o in outs),
            "calls": sum(o["calls"] for o in outs), "in_tok": sum(o["in_tok"] for o in outs),
            "out_tok": sum(o["out_tok"] for o in outs), "latency": round(sum(o["latency"] for o in outs), 3),
            "finish": sum((o["finish"] for o in outs), [])}

SPEC_PROMPT = """Read only the contract rules below and turn the YES condition into a JSON spec.
Fields:
- "quantity": what must be measured, in plain words (include place and date)
- "unit": unit of the quantity
- "comparator": one of ">", ">=", "<", "<=", "between" ("between" includes both ends)
- "threshold": the number to compare against, for ">", ">=", "<" and "<=" (null for "between")
- "low", "high": the two ends, only for "between" (null otherwise)
Return only the JSON object.

{contract}"""

FACT_PROMPT = """From the evidence, extract the measured value of this quantity: {quantity} (unit: {unit}).
{quote_rule} If the evidence does not state it, use null.
Return only JSON: {{"value": <number or null>, "quote": "<text>"}}

Evidence:
{evidence}"""
QUOTE_RULES = {"verbatim": 'Copy the line you used, word for word, as "quote".',  # v0: the draft's prompt
               "short": 'As "quote", copy at most 10 words from the evidence that show the value.'}

APPLY_PROMPT = """Contract YES condition (as a spec): {spec}
Measured value: {value} (source line: "{quote}")
Decide the contract. Reason in at most 80 words, then, on the last line, {vj}"""

def prompt_sha():
    """Hash of every prompt and switch of the active pipeline. run.py refuses to mix versions in one file."""
    parts = [sorted(PIPE.items()), system(), VERDICT_JSON, NO_EVIDENCE, COT_TAIL, spec_prompt(), FACT_PROMPT,
             QUOTE_RULES[PIPE["quote"]], APPLY_PROMPT]
    return hashlib.sha256(json.dumps(parts, default=str).encode()).hexdigest()[:12]

# loop 3b: the spec's "quantity" is shown to the extractor, so it must not carry the YES condition
BARE_QUANTITY = ("(include place and date)", "(include place and date, but not the condition or the threshold)")

def spec_prompt():
    return SPEC_PROMPT.replace(*BARE_QUANTITY) if PIPE.get("bare_quantity") else SPEC_PROMPT

def write_spec(llm, it, temperature=0.0, sample=0):
    return ask(llm, spec_prompt().format(contract=contract(it)), 200, temperature, sample, check=check_spec, json_out=True)

def gold_spec(it):
    c = COMPARATORS.get(it["strike_type"])
    t = it["floor"] if c in (">", ">=") else it["cap"] if c in ("<", "<=") else None
    lo, hi = (it["floor"], it["cap"]) if c == "between" else (None, None)
    if it["domain"] == "weather":
        q, u = f"the {it['measure']} temperature at {it['station']} on {it['obs_date']}", "degrees F"
    else:
        q, u = it["title"], ""
    return {"quantity": q, "unit": u, "comparator": c, "threshold": t, "low": lo, "high": hi}

def mask_bounds(q, spec):
    """Loop 3c: replace the spec's own bounds in the quantity text with X, so the extractor never sees the
    threshold it is meant to be blind to ("CPI rises more than 4.0%" -> "CPI rises more than X%")."""
    bounds = [b for b in (to_num(spec.get(k)) for k in ("threshold", "low", "high")) if b is not None]
    if not q or not bounds:
        return q
    hit = lambda m: "X" if any(abs((to_num(m.group()) or 1e18) - b) < 1e-9 for b in bounds) else m.group()
    return re.sub(r"(?<![\d.])\d[\d,]*(?:\.\d+)?", hit, q)

def extract_fact(llm, spec, ev):
    q = spec.get("quantity") if isinstance(spec, dict) else None
    if PIPE.get("mask_bounds") and isinstance(spec, dict):
        q = mask_bounds(q, spec)
    unit = spec.get("unit", "") if isinstance(spec, dict) else ""
    user = FACT_PROMPT.format(quantity=q or "the quantity named in the contract", unit=unit,
                              quote_rule=QUOTE_RULES[PIPE["quote"]], evidence=ev)
    return ask(llm, user, 150, check=lambda d: check_fact(d, ev), json_out=True)

def evaluate_spec(spec, value):
    if not isinstance(spec, dict) or value is None:
        return "ABSTAIN"
    c = spec.get("comparator")
    t, lo, hi = to_num(spec.get("threshold")), to_num(spec.get("low")), to_num(spec.get("high"))
    try:
        if c == ">": ok = value > t
        elif c == ">=": ok = value >= t
        elif c == "<": ok = value < t
        elif c == "<=": ok = value <= t
        elif c == "between": ok = lo <= value <= hi
        else: return "ABSTAIN"
    except TypeError:
        return "ABSTAIN"
    return "YES" if ok else "NO"

CMP_WORDS = [("greater than or equal", ">="), ("at least", ">="), ("≥", ">="), ("=>", ">="), (">=", ">="),
             ("less than or equal", "<="), ("at most", "<="), ("≤", "<="), ("=<", "<="), ("<=", "<="),
             ("greater", ">"), ("above", ">"), ("more than", ">"), ("exceed", ">"), (">", ">"),
             ("less", "<"), ("below", "<"), ("under", "<"), ("<", "<"), ("between", "between"), ("range", "between")]

def num_loose(x):
    """First number in x (handles '68°F', '$4.35', '-0.2%'). None if there is none."""
    v = to_num(x)
    if v is not None:
        return v
    m = re.search(r"-?\d+(?:\.\d+)?", str(x).replace(",", "")) if x is not None else None
    return float(m.group(0)) if m else None

def normalize_spec(spec):
    """Format-tolerant reading of an LLM spec, used post hoc (tolerant scoring). It only repairs the format:
    comparator words, a [low, high] pair put in "threshold", a one-sided bound put in low or high."""
    if not isinstance(spec, dict):
        return spec
    s = dict(spec)
    c = str(s.get("comparator") or "").strip().lower()
    s["comparator"] = next((sym for w, sym in CMP_WORDS if w in c), c)
    t = s.get("threshold")
    if s["comparator"] == "between":
        lo, hi = num_loose(s.get("low")), num_loose(s.get("high"))
        if (lo is None or hi is None) and t is not None:
            parts = t if isinstance(t, (list, tuple)) else re.findall(r"-?\d+(?:\.\d+)?", str(t).replace(",", ""))
            if len(parts) == 2:
                lo, hi = num_loose(parts[0]), num_loose(parts[1])
        if lo is not None and hi is not None and lo > hi:
            lo, hi = hi, lo
        s["low"], s["high"] = lo, hi
    else:
        v = num_loose(t)
        if v is None:
            ends = [num_loose(s.get(k)) for k in ("low", "high") if num_loose(s.get(k)) is not None]
            v = ends[0] if len(ends) == 1 else None
        s["threshold"] = v
    return s

def spec_slip(spec):
    """Which format slip normalize_spec repairs in this spec ('' if none). Used to count slip types."""
    if not isinstance(spec, dict):
        return "no spec"
    c = str(spec.get("comparator") or "").strip()
    kinds = []
    if c not in SYMBOLS:
        kinds.append("comparator in words")
    n = normalize_spec(spec)
    if n.get("comparator") == "between" and (to_num(spec.get("low")) is None or to_num(spec.get("high")) is None):
        kinds.append("both bounds in threshold" if spec.get("threshold") is not None else "bounds missing")
    elif n.get("comparator") in (">", ">=", "<", "<=") and to_num(spec.get("threshold")) is None:
        kinds.append("bound in low/high" if n.get("threshold") is not None else "threshold missing")
    return ", ".join(kinds)

def quote_found(quote, evidence):
    """True if the quote appears in the evidence (case and runs of spaces ignored); None if not applicable."""
    if not quote or not evidence or quote == "(gold value)":
        return None
    norm = lambda s: re.sub(r"\s+", " ", str(s)).strip().lower()
    return norm(quote) in norm(evidence)

def structured(llm, it, ev, apply="code", spec_override=None, value_override=None):
    rs, retries = [], 0
    spec_raw = fact_raw = None
    if spec_override is None:
        r, spec, spec_first = write_spec(llm, it)
        rs += r; retries += len(r) - 1; spec_raw = texts(r)
    else:
        spec = spec_first = spec_override
    if value_override is None:
        r, fact, fact_first = extract_fact(llm, spec, ev)
        rs += r; retries += len(r) - 1; fact_raw = texts(r)
        fact = fact if isinstance(fact, dict) else {}
        value, quote = to_num(fact.get("value")), fact.get("quote", "")
        value_first = to_num((fact_first if isinstance(fact_first, dict) else {}).get("value"))
    else:
        value = value_first = value_override
        quote = "(gold value)"
    if apply == "code":
        verdict, conf = evaluate_spec(spec, value), None
        verdict_first = evaluate_spec(spec_first, value_first)
    else:  # C3: the model applies the spec in text (first-attempt verdict uses the final spec and value)
        r, d, first = ask(llm, APPLY_PROMPT.format(spec=json.dumps(spec), value=value, quote=quote, vj=VERDICT_LAST),
                          300, check=check_verdict())
        rs += r; retries += len(r) - 1
        verdict, conf, verdict_first = verdict_of(d), conf_of(d), verdict_of(first)
    u = usage(rs) if rs else {"calls": 0, "in_tok": 0, "out_tok": 0, "latency": 0, "finish": []}
    return {"verdict": verdict, "verdict_first": verdict_first, "confidence": conf, "spec": spec, "value": value,
            "quote": quote, "quote_found": quote_found(quote, ev), "spec_raw": spec_raw, "fact_raw": fact_raw,
            "raw": json.dumps({"spec": spec, "value": value}), "retries": retries, **u}

METHODS = {
    "B1_no_evidence": lambda llm, it, ev: direct(llm, it, ev, evidence=False),
    "B2_no_rules": lambda llm, it, ev: direct(llm, it, ev, rules=False),
    "C1_direct": lambda llm, it, ev: direct(llm, it, ev),
    "C2_cot": lambda llm, it, ev: cot(llm, it, ev),
    "C2SC_cot_vote5": lambda llm, it, ev: cot_sc(llm, it, ev, k=5),
    "C3_spec_prose": lambda llm, it, ev: structured(llm, it, ev, apply="llm"),
    "C4_spec_code": lambda llm, it, ev: structured(llm, it, ev, apply="code"),
    "O1_C4_gold_spec": lambda llm, it, ev: structured(llm, it, ev, spec_override=gold_spec(it)),
    "O2_C4_gold_value": lambda llm, it, ev: structured(llm, it, ev, value_override=it["value"]),
    "O3_C2_gold_spec_text": lambda llm, it, ev: cot(llm, it, ev, extra="\n\nThe YES condition as a spec: " + json.dumps(gold_spec(it))),
}
