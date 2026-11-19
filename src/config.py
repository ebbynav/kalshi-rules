import os, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROC = ROOT / "data" / "processed"
RUNS = Path(os.environ.get("KR_RUNS", ROOT / "runs"))  # tests point this at a temp dir
RESULTS = ROOT / "results"

KALSHI = "https://api.elections.kalshi.com/trade-api/v2"
IEM_AFOS = "https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py"

WEATHER = ["KXHIGHNY", "KXHIGHCHI", "KXHIGHMIA", "KXHIGHAUS", "KXHIGHLAX", "KXHIGHDEN", "KXHIGHPHIL", "KXLOWTNYC"]
ECON = ["KXCPI", "KXCPIYOY", "KXCPICORE", "KXPAYROLLS", "KXU3", "KXFED", "KXGDP", "KXEGGS"]
FIN = ["KXINX", "KXINXU", "KXNASDAQ100U", "KXAAAGASW", "KXAAAGASD"]

WINDOWS = {
    "weather": ("2026-10-01", "2026-11-15"),
    "econ": ("2026-01-01", "2026-11-15"),
    "fin": ("2026-10-01", "2026-11-15"),
}

def domain_of(series):
    if series in WEATHER:
        return "weather"
    if series in ECON:
        return "econ"
    return "fin"

DEFAULT_MODEL = "qwen/qwen3.8-27b"
LOCAL_MODEL = "ollama/llama3.1-8b-8k"  # Llama 3.1 8B served by Ollama with an 8k context (ollama/Modelfile)
REASONING = {"qwen/qwen3.8-27b": "none", "openai/gpt-oss-20b": "low", "openai/gpt-oss-120b": "low"}
# never let the output cap cut an answer: small models write text before their JSON
MIN_COMPLETION = {"openai/gpt-oss-20b": 1024, "openai/gpt-oss-120b": 1024, "allam-2-7b": 320, LOCAL_MODEL: 320}

# Pipeline versions, one per evaluation loop. Every version stays runnable, so old loops can be re-run.
#   quote:     "verbatim" = the extractor copies the whole source line; "short" = at most 10 words
#   json_mode: calls whose whole answer is JSON (C1, B1, B2, spec, fact) ask the server for a JSON object
#   retry:     one schema-checked retry for every method's JSON answer
#   hint:      a shared system-prompt sentence about reference values in the evidence (all methods get it)
PIPELINES = {
    "v0": {"quote": "verbatim", "json_mode": False, "retry": False, "hint": False},
    "v1": {"quote": "short", "json_mode": True, "retry": True, "hint": False},
    "v1_nojson": {"quote": "short", "json_mode": False, "retry": True, "hint": False},
    "v1_hint": {"quote": "short", "json_mode": True, "retry": True, "hint": True},
    # loop 2 candidates: the shared system prompt says the evidence is the settlement source (all methods get it)
    "v2": {"quote": "short", "json_mode": True, "retry": True, "hint": False, "source_note": True},
    "v2_nojson": {"quote": "short", "json_mode": False, "retry": True, "hint": False, "source_note": True},
    # loop 3: the extracted value must be a number in its own quote, else the extractor gets the one retry
    # (no prompt changes: only answers that fail the check make a new call)
    "v3_nojson": {"quote": "short", "json_mode": False, "retry": True, "hint": False, "source_note": True,
                  "quote_check": True},
    # loop 3b: the quote must also be in the evidence, and the spec's quantity (shown to the extractor) must not
    # carry the YES condition
    "v3b_nojson": {"quote": "short", "json_mode": False, "retry": True, "hint": False, "source_note": True,
                   "quote_check": "evidence", "bare_quantity": True},
    # loop 3c: the instruction did not stop the leak (12/162 quantities still named a bound), so code masks the
    # spec's bounds in the quantity before the extractor sees it
    "v3c_nojson": {"quote": "short", "json_mode": False, "retry": True, "hint": False, "source_note": True,
                   "quote_check": "evidence", "bare_quantity": True, "mask_bounds": True},
}

def slug(model):
    return re.sub(r"[^A-Za-z0-9_.-]", "_", model)
