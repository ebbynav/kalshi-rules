"""B0 (always answer NO, the majority class) for the Milestone 3 report. Writes results/m3/b0.json.
Needs only data/processed/items_study_feat.parquet (no model runs), so it can be rebuilt on any machine.
Slices use the same item groups as m3_report.slices, so B0 sits next to C1 and C4 in the figure."""
import json
import numpy as np
import pandas as pd
from config import ROOT, PROC

def always_no(g):
    return {"n": int(len(g)), "acc": round(float((g.result.str.lower() == "no").mean()), 3)}

def main():
    s = pd.read_parquet(PROC / "items_study_feat.parquet")
    s["shape"] = np.where(s.strike_type == "between", "between (2 bounds)", "one-sided")
    out = {}
    for split in ["dev", "test"]:
        d = s[s.split == split]
        out[split] = {"all": always_no(d), "weather": always_no(d[d.domain == "weather"]),
                      "slices": {col: {str(k).lower(): always_no(g) for k, g in d.groupby(col)}
                                 for col in ["domain", "near", "distractor_flip", "shape"]}}
    path = ROOT / "results" / "m3" / "b0.json"
    path.write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))

if __name__ == "__main__":
    main()
