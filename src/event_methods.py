"""Event-level resolution: settle every contract of one event in a single pass, as a real resolver does.
An event has 6 contracts (weather) up to 70 (S&P 500 hourly thresholds). All contracts share one evidence
document and one measured value, so a correct answer set is always "coherent": one value of the quantity
produces all of its verdicts.

E1 (direct): one call returns a verdict for every contract.
E2 (chain of thought): one call reasons, then returns a verdict for every contract.
E4 (spec + code): one call writes a spec line per contract, one call extracts the value once,
                  and Python applies every spec.
All three use the robust I/O layer: deterministic parsing and one retry that names the missing contracts."""
import json, re
from methods import SYSTEM, retry, to_num, usage, FACT_PROMPT_R, parse_value, evaluate_spec, gold_spec

HEAD = """This event has {n} contracts. All of them are settled by the same rules and the same evidence; only the YES condition differs.
Rules of contract C01 (the other contracts use the same wording with their own condition):
{rules}

Contracts:
{lines}"""

E1_TAIL = """Evidence:
{ev}

Decide every contract. Return only JSON that maps each contract ID to "YES" or "NO", for example {{"C01": "NO", "C02": "YES"}}."""

E2_TAIL = """Evidence:
{ev}

First reason step by step in at most 150 words. Then, on the last line, return only JSON that maps each contract ID
to "YES" or "NO", for example {{"C01": "NO", "C02": "YES"}}."""

E4_SPEC = """Turn the YES condition of every contract into a spec line. Do not decide the contracts.
Write the first line as:
QUANTITY: <what must be measured, with place and date> | UNIT: <unit>
Then write exactly one line per contract, C01 to {last}, each in one of these forms:
C01: between <low> <high>   (a range such as "70° to 71°" or "between 7350 and 7374.9999"; both ends included)
C01: > <number>             (strictly above)
C01: >= <number>            (at or above)
C01: < <number>             (strictly below)
C01: <= <number>            (at or below)
Write nothing else."""

def cid(i):
    return f"C{i + 1:02d}"

def event_prompt_head(cs):
    lines = "\n".join(f"{cid(i)}: {c['title']} (YES label: {c['yes_sub_title']})" for i, c in enumerate(cs))
    rules = (cs[0]["rules_primary"] + "\n" + (cs[0].get("rules_secondary") or "")).strip()
    return HEAD.format(n=len(cs), rules=rules, lines=lines)

def first_obj(text):
    """The last JSON object in the text that parses (handles a flat {"C01": "YES", ...} map)."""
    for m in reversed(list(re.finditer(r"\{[^{}]*\}", text or "", re.S))):
        try:
            d = json.loads(m.group(0))
            if isinstance(d, dict):
                return d
        except json.JSONDecodeError:
            continue
    return {}

def parse_map(text, ids):
    d = {str(k).strip().upper(): str(v).strip().upper() for k, v in first_obj(text).items()}
    out = {i: d.get(i) for i in ids}
    if any(v not in ("YES", "NO") for v in out.values()):  # fallback: "C01: YES" lines
        for k, v in re.findall(r"\b(C\d{2})\b\W{0,6}(YES|NO)\b", text or "", re.I):
            if out.get(k.upper()) not in ("YES", "NO") and k.upper() in out:
                out[k.upper()] = v.upper()
    return {i: (v if v in ("YES", "NO") else "INVALID") for i, v in out.items()}

def ask_map(llm, user, ids, max_tokens):
    r = llm.chat([{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}], max_tokens=max_tokens)
    rs, repairs = [r], []
    v = parse_map(r["text"], ids)
    miss = [i for i in ids if v[i] == "INVALID"]
    if miss:
        r2 = retry(llm, user, r["text"], f"These contracts have no valid verdict: {', '.join(miss)}. Return only JSON "
                   f'that maps every contract ID (C01 to {ids[-1]}) to "YES" or "NO".', max_tokens)
        rs.append(r2)
        v2 = parse_map(r2["text"], ids)
        v = {i: (v2[i] if v[i] == "INVALID" else v[i]) for i in ids}
        repairs.append(f"retry for {len(miss)} missing" + ("" if all(x != "INVALID" for x in v.values()) else ", some still missing"))
    return rs, v, repairs

def e1(llm, cs, ev):
    ids = [cid(i) for i in range(len(cs))]
    user = event_prompt_head(cs) + "\n\n" + E1_TAIL.format(ev=ev)
    rs, v, rep = ask_map(llm, user, ids, 40 + 14 * len(cs))
    return {"verdicts": v, "repairs": rep, "raw": rs[-1]["text"][:3000], **usage(*rs)}

def e2(llm, cs, ev):
    ids = [cid(i) for i in range(len(cs))]
    user = event_prompt_head(cs) + "\n\n" + E2_TAIL.format(ev=ev)
    rs, v, rep = ask_map(llm, user, ids, 400 + 14 * len(cs))
    return {"verdicts": v, "repairs": rep, "raw": rs[-1]["text"][:3000], **usage(*rs)}

# A number may carry a unit mark: "$7,350", "81°", "81°F", "4.5%". Before Nov 29 the pattern had no unit marks, so
# "C02: between 81° and 82°" (gpt-oss 20B) lost its second number and every range contract of the event was INVALID.
# Spaces only ([ \t]), never a line break: a unit mark must not reach into the next contract's line.
NUM = r"\$?[ \t]*(-?[\d,]*\.?\d+)(?:[ \t]*(?:°[FC](?![A-Za-z0-9])|°|%)|[ \t]?[FC](?![A-Za-z0-9]))?"
SPEC_LINE = re.compile(rf"\b(C\d{{2}})[ \t]*:[ \t]*(between|>=|<=|≥|≤|>|<)[ \t]*{NUM}(?:[ \t]*(?:and|to|,|-|–)?[ \t]*{NUM})?", re.I)

def parse_specs(text, ids):
    q = re.search(r"QUANTITY:\s*(.+?)\s*(?:\|\s*UNIT:\s*(.+))?$", text or "", re.I | re.M)
    quantity, unit = (q.group(1).strip(), (q.group(2) or "").strip()) if q else ("", "")
    specs = {}
    for k, c, a, b in SPEC_LINE.findall(text or ""):
        k, c = k.upper(), {"≥": ">=", "≤": "<="}.get(c, c.lower())
        if k not in ids or k in specs:
            continue
        if c == "between":
            lo, hi = to_num(a), to_num(b)
            if lo is not None and hi is not None:
                specs[k] = {"comparator": "between", "threshold": None, "low": min(lo, hi), "high": max(lo, hi)}
        elif to_num(a) is not None:
            specs[k] = {"comparator": c, "threshold": to_num(a), "low": None, "high": None}
    return quantity, unit, specs

def e4(llm, cs, ev):
    ids = [cid(i) for i in range(len(cs))]
    user = event_prompt_head(cs) + "\n\n" + E4_SPEC.format(last=ids[-1])
    mt = 80 + 16 * len(cs)
    r = llm.chat([{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}], max_tokens=mt)
    rs, repairs = [r], []
    quantity, unit, specs = parse_specs(r["text"], ids)
    miss = [i for i in ids if i not in specs]
    if miss:
        r2 = retry(llm, user, r["text"], f"These contracts have no valid spec line: {', '.join(miss)}. Write the QUANTITY line "
                   f"and one spec line for each of them, in the forms given. Write nothing else.", mt)
        rs.append(r2)
        q2, u2, s2 = parse_specs(r2["text"], ids)
        quantity, unit = quantity or q2, unit or u2
        specs.update({k: v for k, v in s2.items() if k not in specs})
        repairs.append(f"spec retry for {len(miss)}" + ("" if len(specs) == len(ids) else ", some still missing"))
    if not quantity:
        quantity = cs[0]["title"]
    fu = FACT_PROMPT_R.format(quantity=quantity, unit=unit, evidence=ev)
    rf = llm.chat([{"role": "system", "content": SYSTEM}, {"role": "user", "content": fu}], max_tokens=150)
    rs.append(rf)
    value, src, how = parse_value(rf["text"])
    if how == "value prefix":
        repairs.append("value from cut-off JSON")
    if not how:
        r3 = retry(llm, fu, rf["text"], 'Reply with only this JSON: {"value": <number or null>, "source": "<at most 8 words>"}', 150)
        rs.append(r3)
        value, src, how = parse_value(r3["text"])
        repairs.append("value retry" + ("" if how else " failed"))
    v = {i: (evaluate_spec(specs[i], value) if i in specs else "INVALID") for i in ids}
    v = {i: (x if x in ("YES", "NO") else "INVALID") for i, x in v.items()}
    return {"verdicts": v, "specs": specs, "quantity": quantity, "value": value, "source": src, "repairs": repairs,
            "raw": json.dumps({"quantity": quantity, "value": value, "n_specs": len(specs)}), **usage(*rs)}

EVENT_METHODS = {"E1_direct": e1, "E2_cot": e2, "E4_spec_code": e4}

def coherent(cs, verdicts, integer=False):
    """True if one value of the quantity produces every verdict (checked at all thresholds and between them).
    integer=True: the quantity is a whole number (NWS temperatures), so only whole numbers are tried."""
    if any(v not in ("YES", "NO") for v in verdicts):
        return False
    specs = [gold_spec(c) for c in cs]
    pts = sorted({float(x) for s in specs for x in (s["threshold"], s["low"], s["high"]) if x is not None and x == x})
    if integer and pts:
        import math
        cand = range(math.floor(pts[0]) - 2, math.ceil(pts[-1]) + 3)
        return any([evaluate_spec(s, float(x)) for s in specs] == list(verdicts) for x in cand)
    cand = set()
    for i, p in enumerate(pts):
        cand.update({p - 1e-3, p, p + 1e-3})
        if i + 1 < len(pts):
            cand.add((p + pts[i + 1]) / 2)
    cand.update({pts[0] - 1, pts[-1] + 1} if pts else set())
    return any([evaluate_spec(s, x) for s in specs] == list(verdicts) for x in cand)
