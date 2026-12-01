"""A stand-in LLM for plumbing tests of the event runner (no API key). It answers from the prompt text only."""
import re

class FakeEventLLM:
    model = "fake"

    def chat(self, messages, **kw):
        u = messages[-1]["content"]
        ids = re.findall(r"^(C\d{2}):", messages[1]["content"], re.M)
        if "spec line" in u or "Turn the YES condition" in u:
            t = "QUANTITY: the value | UNIT: x\n" + "\n".join(f"{i}: > {k}" for k, i in enumerate(ids))
        elif u.startswith("From the evidence"):
            t = '{"value": 2, "source": "fake"}'
        else:
            t = "{" + ", ".join(f'"{i}": "NO"' for i in ids) + "}"
        return {"text": t, "in_tok": len(u) // 4, "out_tok": 20, "latency": 0.0, "cached": False}
