from config import DEFAULT_MODEL
import os, sys
from llm import LLM, load_env, provider

def main(model):
    load_env()
    _, api_model, key_env = provider(model)
    if key_env and not os.environ.get(key_env):
        sys.exit(f"No key: open kalshi-rules/.env and paste your key after {key_env}=")
    llm = LLM(model)
    ids = sorted(m.id.removesuffix(":latest") for m in llm.client.models.list().data)
    if api_model not in ids:
        print("Model not served. Available models:\n  " + "\n  ".join(ids))
        sys.exit("Set MODEL to one of the ids above (prefix local models with ollama/)")
    r = llm.chat([{"role": "user", "content": "Reply with the word ok."}], max_tokens=5)
    print(f"model {model} answered: {r['text'].strip()!r} ({r['latency']}s)")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("MODEL", DEFAULT_MODEL))
