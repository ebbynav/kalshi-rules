"""Fixed held-out subset for the models with small free-tier quotas (Qwen 27B, gpt-oss 20B).
One quarter of the test events of every domain (at least 2), drawn with a fixed seed before any test result
is seen. Whole events are kept, so the event-level bootstrap still works. Writes data/processed/test_subset.txt."""
import math
import numpy as np
import pandas as pd
from config import PROC

def main(seed=2026):
    s = pd.read_parquet(PROC / "items_study.parquet")
    t = s[s.split == "test"]
    rng = np.random.default_rng(seed)
    picked = []
    for dom, g in t.groupby("domain"):
        ev = sorted(g.event.unique())
        k = max(2, math.ceil(len(ev) / 4))
        picked += list(rng.choice(ev, size=k, replace=False))
    sub = t[t.event.isin(picked)]
    (PROC / "test_subset.txt").write_text("\n".join(sorted(sub.item_id)) + "\n")
    print(f"{len(picked)} of {t.event.nunique()} test events, {len(sub)} of {len(t)} items")
    print(sub.domain.value_counts().to_dict(), "| full test:", t.domain.value_counts().to_dict())

if __name__ == "__main__":
    main()
