# Lab notebook: build, evaluate and improve (Milestone 3)

Every number here comes from `results/loops/<loop>/<model>/<evidence>_<split>/summary.json`
(written by `src/loop_eval.py`); `results/loops/progression.md` tracks each metric across loops.
Dev is used for all development decisions; the test split is run once, after the pipeline is frozen.

## Setup (2026-11-19)
- Branch `m3-loops`; the first draft is tagged `m3-draft-v2`.
- Models: **Llama 3.1 8B** (the model the Milestone 2 plan named), local through Ollama 0.40.16 on an Apple M5
  (16 GB), Q4 weights, 8k context set in `ollama/Modelfile`, 2 parallel slots. Groq models (ALLaM 7B) are added
  when a key is available.
- Everything is regenerated on this machine (the draft's runs were not available).
- Pipeline versions live in `config.PIPELINES`; `v0` reproduces the draft's prompts byte for byte (tested).
- Each loop is scored at three levels:
  - **L1 components:** spec fields vs. the gold spec, extracted value vs. the gold value, quote found in the evidence,
    format slips by type, answers cut off.
  - **L2 end-to-end:** strict / tolerant / first-attempt accuracy, balanced accuracy, B0 (always NO) on the same
    items, paired differences with an event bootstrap, cost.
  - **L3 behaviour:** accuracy by item type with B0 per slice, the direct answer's YES/NO bias, why C4 is wrong,
    where a wrong value came from, oracle swaps.
- Timing check (20 dev items, 2 parallel slots): C1 about 2.4 s per call, C2 about 8 s per call.

## Loop 0: regenerate the draft's pipeline (v0) — Llama 3.1 8B, dev (162 items)
**Hypothesis.** The draft's pattern (strict C4 below C1 because of format failures) is a property of the pipeline,
so it should appear for another small model too.

**L2 end-to-end** (strict = tolerant for every method; B0 = 70.4%):

| method | n | strict | balanced | errors |
|---|---|---|---|---|
| B1 no evidence | 162 | 70.4% | 0.54 | says YES on 8.6% (true rate 29.6%): near chance, the model does not know these outcomes |
| C1 direct | 162 | 95.7% | 0.97 | 7, all YES on a NO market, confidence 1.0 |
| C2 chain of thought | 162 | 94.4% | 0.96 | 9: 7 ABSTAIN, 2 YES on NO |
| C4 spec + code | 162 | **100.0%** | 1.00 | 0 |

Paired (event bootstrap): C4−C1 **+4.3** [0.6, 9.5]; C4−C2 **+5.6** [1.9, 10.5]; C2−C1 −1.2 [−6.8, 3.8].

**L1 components (C4).** Spec: 100% parsed and valid, 92.6% exactly equal to the gold spec, 100% decide correctly
on the gold value (the 7.4% "inexact" specs differ only in ways that cannot change the verdict). Value: 162/162
correct, none cut off. Only **47.5%** of the "word for word" quotes actually appear in the report: Llama copies the
header or joins lines instead of the line it used.

**L3 behaviour.**
- C1's errors are a YES bias, concentrated on one market: 5 of 7 are NYC *low* temperature (KXLOWTNYC). One is the
  exact boundary (value 48 under "greater than 48°"), the rest are 1–44 units outside the range.
- C2's abstentions are a rule-following effect, not a reasoning failure: **6 of 7 say the report "does not mention
  The Weather Company"**, the source the weather rules name (our evidence is the NWS report, which matches Kalshi's
  value on 366/367 station-days). The 7th is a boundary ambiguity (CPI exactly 3.7 under "above 3.7%").
- C4 never reads the source clause, so it never abstains on it.

**Inference.** The draft's strict-C4 collapse does **not** reproduce on Llama 3.1 8B: the format failures were a
property of ALLaM 7B, not of the C4 pipeline. For a model that follows the format, executing the spec removes the
two error types we see in free-text answers (YES bias at or near the boundary, and abstaining on the source
mismatch). The gains are small (about +4 to +6 points) because the direct answer is already strong.

**Decision.** Loop 1 still applies the format fixes (they are cheap and protect weaker models), and checks that they
do not hurt. Loop 2 targets what the data shows: the evidence-source mismatch behind C2's abstentions; Llama's C4
has no value errors, so the planned "reference values" hint has nothing to fix here.

## Loop 1: format robustness (v1 vs. v1_nojson) — Llama 3.1 8B, dev (162 items)
**Why.** In the draft, 64 of ALLaM's 70 strict C4 errors were format failures: the word-for-word quote ran the
extractor out of tokens, and spec fields were misplaced. **Change** (same for every method): the extractor quotes at
most 10 words; one schema-checked retry for every JSON answer; JSON mode for answers that are pure JSON (C1 and the
two C4 steps). We ran the same pipeline with and without JSON mode to check that it does not hurt.

**L2 end-to-end**

| method | v0 (loop 0) | v1 (JSON mode on) | v1_nojson |
|---|---|---|---|
| C1 direct | 95.7% | **93.8%** | 95.7% |
| C2 chain of thought | 94.4% | 94.4% | (not re-run; same prompts as v0) |
| C4 spec + code | 100.0% | 100.0% (first attempt 99.4%, 1 retry) | 100.0% (no retries) |

- JSON mode minus no JSON mode, C1: **−1.9** [−4.4, 0.0]. The 3 items that change all go from a correct NO to a
  wrong YES with confidence 1.0 (one NYC low, two CPI). Constrained JSON output makes the YES bias slightly worse.
- C4 under JSON mode: the spec writer once kept adding extra fields until the JSON was cut, and the retry fixed it.
- C2's 7 abstentions are valid answers, so the retry (which only fires on unusable answers) does not touch them.

**L1 components (C4)**
- Quotes found in the evidence: 47.5% (v0) → **98.8%** (v1) / **100%** (v1_nojson).
- C4 output tokens per item: 116 → 89–92 (−22%); spec and value accuracy unchanged at 100%.

**Inference.** For a model that already follows the format, the format fixes are neutral on accuracy and make the
trajectory more trustworthy (the cited line is now really in the evidence). JSON mode is the one change that hurts:
it adds nothing for C4 and costs C1 about two points. The retry fires on fewer than 1% of Llama's answers, so its value
is as insurance for weaker models (ALLaM 7B's 64 format errors in the draft); we could not re-test ALLaM here
(no Groq key on this machine).

**Decision.** Keep the short quote and the retry, drop JSON mode (pipeline `v1_nojson`). Loop 2 adds the source
note on top of it (`v2_nojson`).
