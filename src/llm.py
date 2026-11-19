import hashlib, json, os, random, re, threading, time
from collections import deque
from openai import (OpenAI, RateLimitError, APIConnectionError, APITimeoutError, InternalServerError,
                    BadRequestError)
from config import ROOT, RUNS, REASONING, MIN_COMPLETION, slug

OLLAMA_PREFIX = "ollama/"

def load_env():
    p = ROOT / ".env"
    if p.exists():
        for line in p.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())

def provider(model):
    """(base url, model id sent to the API, env var holding the key). 'ollama/<name>' runs on the local Ollama
    server; everything else goes to Groq (or LLM_BASE_URL)."""
    if model.startswith(OLLAMA_PREFIX):
        return os.environ.get("OLLAMA_URL", "http://localhost:11434/v1"), model[len(OLLAMA_PREFIX):], None
    return os.environ.get("LLM_BASE_URL", "https://api.groq.com/openai/v1"), model, "GROQ_API_KEY"

def cache_key(model, messages, temperature, max_tokens, sample, effort, json_mode):
    parts = [model, messages, temperature, max_tokens, sample, effort]
    if json_mode:  # only added when on, so non-JSON calls keep the draft's cache keys
        parts.append("json_object")
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()

class Cache:
    """Call cache. Writes go to `path`; `legacy` (the first draft's shared runs/cache.jsonl) is only read, so the
    draft's Groq runs replay without API calls. Keys include the model, so the two files cannot collide."""
    def __init__(self, path, legacy=None):
        self.path, self.lock, self.mem = path, threading.Lock(), {}
        path.parent.mkdir(parents=True, exist_ok=True)
        for src in [legacy, path]:
            if src is None or not src.exists():
                continue
            for line in src.open():
                try:
                    d = json.loads(line)
                    self.mem[d["key"]] = d["val"]
                except (json.JSONDecodeError, KeyError):
                    continue  # a line cut by a crash; that call is simply made again

    def get(self, key):
        return self.mem.get(key)

    def put(self, key, val):
        with self.lock:
            self.mem[key] = val
            with self.path.open("a") as f:
                f.write(json.dumps({"key": key, "val": val}) + "\n")

class TokenLimiter:
    def __init__(self, tpm):
        self.tpm, self.lock, self.log = tpm, threading.Lock(), deque()

    def wait(self, est):
        if not self.tpm:
            return
        while True:
            with self.lock:
                now = time.time()
                while self.log and now - self.log[0][0] > 60:
                    self.log.popleft()
                used = sum(t for _, t in self.log)
                if used + est <= self.tpm:
                    self.log.append((now, est))
                    return
            time.sleep(1.0)

LIMITERS = {}

def wait_seconds(msg):
    """Parse Groq's 'try again in 1h2m3.4s' (or '850ms') into seconds. None if absent."""
    m = re.search(r"try again in ((?:[\d.]+h)?(?:[\d.]+m(?!s))?(?:[\d.]+s)?(?:[\d.]+ms)?)", msg)
    if not m or not m.group(1):
        return None
    total = 0.0
    for num, unit in re.findall(r"([\d.]+)(ms|h|m|s)", m.group(1)):
        total += float(num) * {"h": 3600, "m": 60, "s": 1, "ms": 0.001}[unit]
    return total

def failed_generation(e):
    """Text of a JSON-mode answer the server rejected (Groq: error.failed_generation), or None."""
    body = getattr(e, "body", None) or {}
    err = body.get("error", body) if isinstance(body, dict) else {}
    if isinstance(err, dict) and (err.get("code") == "json_validate_failed" or "failed_generation" in err):
        return err.get("failed_generation") or ""
    return None

class LLM:
    def __init__(self, model, cache_path=None):
        load_env()
        self.model = model
        base_url, self.api_model, key_env = provider(model)
        self.client = OpenAI(base_url=base_url, api_key=os.environ.get(key_env, "missing") if key_env else "ollama",
                             timeout=300)
        self.cache = Cache(cache_path or RUNS / "cache" / f"{slug(model)}.jsonl",
                           legacy=None if cache_path else RUNS / "cache.jsonl")
        tpm = int(os.environ.get("LLM_TPM", "0"))
        self.limiter = LIMITERS.setdefault(model, TokenLimiter(tpm))

    def chat(self, messages, temperature=0.0, max_tokens=400, sample=0, json_mode=False):
        effort = REASONING.get(self.model)
        max_tokens = max(max_tokens, MIN_COMPLETION.get(self.model, 0))
        key = cache_key(self.model, messages, temperature, max_tokens, sample, effort, json_mode)
        hit = self.cache.get(key)
        if hit:
            return {**hit, "cached": True}
        extra = {"reasoning_effort": effort} if effort else {}
        fmt = {"response_format": {"type": "json_object"}} if json_mode else {}
        est = int(len(json.dumps(messages)) / 3.2) + 20
        for attempt in range(40):
            t0 = time.time()
            try:
                self.limiter.wait(est)
                t0 = time.time()
                r = self.client.chat.completions.create(model=self.api_model, messages=messages,
                                                        temperature=temperature, max_tokens=max_tokens,
                                                        seed=sample, extra_body=extra, **fmt)
                val = {"text": r.choices[0].message.content or "", "finish": r.choices[0].finish_reason,
                       "in_tok": r.usage.prompt_tokens, "out_tok": r.usage.completion_tokens,
                       "latency": round(time.time() - t0, 3)}
                self.cache.put(key, val)
                return {**val, "cached": False}
            except BadRequestError as e:
                text = failed_generation(e)
                if text is None:
                    raise  # a real bad request: retrying the same call cannot fix it
                # JSON mode: the server rejected an answer that was not valid JSON. Keep that answer as the
                # output (deterministic at temperature 0), so the method's own check and retry handle it.
                val = {"text": text, "finish": "json_validate_failed", "in_tok": est, "out_tok": len(text) // 4,
                       "latency": round(time.time() - t0, 3)}
                self.cache.put(key, val)
                return {**val, "cached": False}
            except RateLimitError as e:
                msg = str(e)
                daily = "per day" in msg or "(TPD)" in msg or "(RPD)" in msg
                if daily and os.environ.get("LLM_WAIT_DAILY") == "1":
                    wait = min(max(wait_seconds(msg) or 300, 30), 1800)
                    print(f"  daily cap, waiting {wait:.0f}s", flush=True)
                    time.sleep(wait + random.uniform(1, 10))
                    continue
                if daily or attempt == 39:
                    raise
                wait = wait_seconds(msg)
                time.sleep((wait if wait is not None else min(60, 2 ** min(attempt, 5))) + random.uniform(0.5, 2.0))
            except (APIConnectionError, APITimeoutError, InternalServerError):
                if attempt >= 8:
                    raise
                time.sleep(min(60, 2 ** attempt) + random.uniform(0.5, 2.0))
