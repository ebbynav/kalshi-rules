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

## Loop 2: the evidence-source note, then a harder evidence kind with oracle swaps — Llama 3.1 8B, dev
**Why.** In loops 0–1, 6 of C2's 7 abstentions said the report "does not mention The Weather Company", the
publisher the weather rules name (our evidence is the NWS report, which matches Kalshi's value on 366/367
station-days). **Change** (shared system prompt, so every method gets it; pipeline `v2_nojson`): "The evidence given
is the official record of the measurement the rules describe; treat it as the settlement source, even if the rules
name the publisher differently."

**L2 end-to-end, standard evidence (162 items, B0 = 70.4%)**

| method | loop 1 (v1_nojson) | loop 2 (v2_nojson) | change, paired [95% CI] | fixed / broken |
|---|---|---|---|---|
| C1 direct | 95.7% | 96.3% | +0.6 [−1.3, 2.6] | 3 / 2 |
| C2 chain of thought | 94.4% | **98.8%** | **+4.3 [0.6, 9.3]** | 8 / 1 |
| C4 spec + code | 100.0% | **98.1%** | −1.9 [−5.4, 0.0] | 0 / 3 |

- C2's abstentions go from 7 to 0; its 2 remaining errors are an exact boundary (Denver, 58 under "58–59") and one
  S&P 500 range.
- C1's 6 errors are still all YES on a NO market (4 NYC low).
- C4's 3 new errors are all one CPI event (year-over-year, September): the extractor returned 4.1 and 4.7 (each
  0.1 above the market's threshold) while quoting "…measured quantity: 3.7", and null once. A prompt sentence about
  the *source* changed the *value* step. Loop 3 looks at why.

**L2/L3 on both reports (preliminary + final; 84 weather items, B0 = 83.3%)**

| method | accuracy | errors |
|---|---|---|
| C1 direct | 90.5% | 8, all YES on NO, all NYC low |
| C2 chain of thought | 89.3% | 5 YES on NO (NYC low) + 4 ABSTAIN |
| C4 spec + code | **97.6%** | 2 |
| O1 = C4 with the gold spec | 97.6% | same 2 |
| O2 = C4 with the gold value | 100.0% | 0 |

- C4−C1 **+7.1** [0.0, 19.0]; C4−C2 **+8.3** [2.4, 14.3]. Against the single report on the same 84 items, the
  second report costs C1 3.5 points, C2 9.5 and C4 2.4.
- **Attribution (oracle swaps):** the gold spec fixes none of C4's errors and the gold value fixes both, so with two
  reports all remaining C4 errors come from *finding the value*. C4's spec matches the gold spec on 84/84.
- **Where the wrong values come from:** 6 of 84 values are wrong, all the *preliminary* report's minimum for one NYC
  day (58 instead of the final 54); 2 of them flip the verdict. (Our classifier first called these "last year's
  value": last year's minimum was also 58. It now checks the preliminary report first when both are given.)
- C1/C2's NYC-low errors are *not* the preliminary value (only 1 of 8 matches what 58 would give): they are the same
  YES bias as on one report, on more markets.
- C2's 4 abstentions: 3 say "the final value is not available" (they read the final report as preliminary), 1 says
  the final report is dated the next day.

**Inference.** The source note does what it was meant to do for chain of thought (no more source abstentions), but a
small model's other steps are sensitive to an unrelated sentence: the C4 losses show the pipeline needs a check on
the extracted value, not just on its format. On the harder evidence, executing the spec is clearly more robust than
free-text answers, and the oracles say the next thing to fix is choosing the right report, not reading the rule.

**Decision.** Keep the source note (C2's gain is significant and C1 is unchanged). Loop 3 targets C4's value step.

## Loop 3: ground the value step (3a → 3b → 3c) — Llama 3.1 8B, dev
**Why.** Loop 2's three C4 losses were values that contradict their own quote (4.1 and 4.7 next to "…: 3.7").
Loop 1's short quote makes that checkable. Each sub-step changes one thing, and each was prompted by the L1 numbers
of the one before.

| step | change | C4 strict | first attempt | retried | values right | quote in evidence |
|---|---|---|---|---|---|---|
| loop 2 | (source note) | 98.1% | 96.9% | 1.2% | 96.3% | 98.1% |
| **3a** `v3_nojson` | the value must be a number in its own quote, else one retry | 99.4% | 96.9% | 3.1% | 97.5% | 98.1% |
| **3b** `v3b_nojson` | + the quote must be in the evidence; the spec prompt asks for the quantity "without the condition or the threshold" | 100.0% | 99.4% | 0.6% | 100% | 100% |
| **3c** `v3c_nojson` | + code replaces the spec's bounds in the quantity with X before the extractor sees it | **100.0%** | **100.0%** | **0%** | 100% | 100% |

C1 (96.3%) and C2 (98.8%) do not change in loop 3 (their prompts are untouched; their answers come from the cache).
On both reports nothing changes either (97.6%, the same 2 preliminary-report errors): weather quantities never
contain a bound.

**What each step showed**
- **3a** fixed 2 of the 3 CPI items (paired vs. loop 2: +1.2 [0.0, 3.6], 2 fixed, 0 broken). The third retry answered
  null with a quote showing 3.7, which also fails the check, so the first (wrong) answer was kept. The check also
  exposed 3 items that were right by luck: the extractor returned the threshold itself (4.2, 4.4, 4.8) with a
  "quote" of just that number, which is not in the evidence.
- **Root cause.** The spec writer's `quantity` text is passed to the extractor. After the source note, 11 of 162
  quantities included the YES condition ("the CPI increases by more than 4.0%"; 0 of 162 in loop 1), and the
  extractor anchored on the threshold. The spec itself was still right, so spec accuracy could not show this; only
  the value and quote components did.
- **3b** reached 100%, but for the wrong reason: the instruction did **not** remove the leak (12 of 162 quantities
  still named a bound). The new prompt reworded 34 specs, the extractor happened to cope, and the 3a check repaired
  the one null.
- **3c** removes the leak in code. The extractor is right on the first attempt for all 162 items, and the checks
  never fire: they are now insurance, not the fix.

**Inference.** For a small model, every free-text field passed from one step to the next is a channel for the label
condition to leak into a step that should be blind to it. An instruction to leave it out is not reliable; enforcing
it in code is. That is the project's own claim (execute the rules instead of trusting text), applied to the pipeline
itself. The grounding checks (value in quote, quote in evidence) are cheap: no prompt changes, and a new call only
when an answer fails.

**Decision: freeze `v3c_nojson`** (prompt hash `58c7e9fe1a30`), commit, and run the test split once (504 items:
300 weather, 114 econ, 90 fin; B0 = 73.4%) with B1, C1, C2 and C4 on the standard evidence.

**Known gaps carried to the final two weeks.**
- C1's YES bias on NYC low temperature is untouched: no loop targeted direct answers.
- With two reports, the remaining C4 errors come from choosing the preliminary report.
- ALLaM 7B (the weak model in the draft) could not be re-run: there is no Groq key on this machine.
- Dev is now at the ceiling for C4, so further dev changes cannot be measured. Only test (and harder evidence) can
  separate the methods.

## Test: the frozen pipeline once on held-out events (v3c_nojson) — Llama 3.1 8B, 504 items
Run once, after the freeze (`STEP=test FROZEN=v3c_nojson ./run_loops.sh`). No prompt or code changed after it.
Test events never appear in dev (split by event).

| method | strict | balanced | first attempt | retried | YES rate (gold 26.6%) | tokens/item | s/item |
|---|---|---|---|---|---|---|---|
| B0 always NO | 73.4% | 50.0% | | | 0% | | |
| B1 no evidence | 73.2% | 49.9% | 73.2% | 0% | 0.2% | 385 | 5.5 |
| C1 direct | 94.6% | 94.9% | 94.6% | 0% | 29.6% | 619 | 5.0 |
| C2 chain of thought | 97.4% | 97.5% | 97.4% | 0% | 27.6% | 743 | 19.4 |
| **C4 spec + code** | **100%** | **100%** | 99.8% | 0.4% | 26.6% | 961 | 14.1 |

Paired differences (bootstrap over events): C4−C1 **+5.4 [2.5, 8.8]**, C4−C2 **+2.6 [1.0, 4.3]**,
C2−C1 +2.8 [0.7, 5.3]. All three exclude 0.

**L1.** Every spec decides correctly on the gold value; 95.2% match the gold spec field for field. The other 24
are all S&P hourly contracts written as `> 7789.9999` instead of `>= 7790`, the same rule. Every extracted value
is right and every quote is in the evidence. The grounding check fired twice (one Miami event): the first answer was
82 with a quote that held no number; the retry quoted "MAXIMUM 83" and fixed one verdict (first attempt 99.8%).

**L3: where the free-text methods fail.**
- **C1 (27 errors): 19 are NYC low temperature** (C1 47.2% on its 36 items, 98.3% on the other 468); 21 of 27 say
  YES on a NO item, 17 of them on two-bound range buckets. C1 is 89.9% on ranges vs. 98.6% on one-sided rules. In
  7 of 55 range events C1 says YES to more than one bucket of the same event, which cannot all be true.
- **C2 (13 errors): 9 wrong verdicts, and all 9 state the right value and then compare it wrongly**: "49°F, which
  is less than 46°F", "54°F … within the range of 59-60°F", "84°F … higher than the 83-84° range", "7719.07 is
  above 7719.9999". 7 of the 9 are NYC low. The other 4 abstain after misreading the rule: 3 econ items ask for the
  previous month's number, and 1 Miami item asks for a "Weather Company" value.
- **C4 (0 errors).** The YES rate equals the gold rate, and no range event gets two YES buckets.
- B1 (no evidence) is B0: without evidence the model answers NO, so the evidence carries the result.

**Inference.** On held-out events the dev pattern holds and is stronger: C4 > C2 > C1, all paired gaps significant.
The free-text errors concentrate where the rule application is hardest to do in prose (two-bound ranges, "less
than" on low temperatures) and C2's reasoning shows them as comparison mistakes after a correct reading. That is
exactly the step C4 hands to code. Two caveats keep this from being a general claim: the standard evidence is one
clean report that names the value, so finding the value is easy (C4's hard step); and the M2 primary test (edited
contracts, 70B) has not been run.

### Test, harder evidence: both the preliminary and the final report (weather, 300 items)
Run once on the frozen pipeline (`STEP=test_both FROZEN=v3c_nojson ./run_loops.sh`), with the oracle swaps.

| method | strict | balanced | errors | YES on NO | abstain |
|---|---|---|---|---|---|
| B0 always NO | 83.3% | 50.0% | | | |
| C1 direct | 90.0% | 0.940 | 30 | 30 | 0 |
| C2 chain of thought | 92.0% | 0.944 | 24 | 12 | 11 |
| **C4 spec + code** | **99.3%** | **0.988** | 2 | | 0 |
| O1 gold spec | 99.3% | | 2 | | |
| O2 gold value | 100% | | 0 | | |

Paired: C4−C1 **+9.3 [3.3, 16.7]**, C4−C2 **+7.3 [3.0, 12.3]**, C2−C1 +2.0 [−3.3, 7.7] (not significant).

- **C4.** Every spec is exact (100%); the value is right on 96%: on all 12 items where the two reports differ, the
  extractor took the *preliminary* value (every quote is in the evidence, so the grounding checks cannot catch it). Only
  2 of the 12 flip the verdict. O1 (gold spec) changes nothing; O2 (gold value) fixes both. Same as on dev.
- **C1.** All 30 errors are YES on a NO market; 28 are NYC low temperature. The second report adds input (about
  1,280 tokens per item instead of 619) and the bias grows.
- **C2.** 11 abstentions, all read by hand: 6 say the final value "is not available" (they take the final report for
  a preliminary one), 3 object that the final report is dated the next day, and 2 say the evidence is from the NWS,
  not The Weather Company. (A first keyword count said 8 were about The Weather Company; reading them showed it was
  wrong, so only the hand count is reported.) Its 13 wrong verdicts all contain the true value somewhere in the
  reasoning (automatic check, not read by hand).

**Inference.** The harder evidence separates the methods more than one report does (C4−C2 +7.3 here against +2.6),
and the oracles confirm the dev attribution on held-out data: C4's only remaining failure is choosing which report
settles the market, a value-finding problem; reading and applying the rule never fails. The fix belongs in the spec
(name the settling release) and is plan item P2. Both test runs are now final; nothing was tuned on them.

## Merge with the team's updated draft (main, Nov 19)
Pranjal's commit on `main` (strict-first draft report, Groq runs, cache, Parquet data, pinned versions, hand labels
and a C4 audit) was merged into `m3-loops`. Checks after the merge: the Parquet study data equal the pickles our runs
used (666 items, every column); his tables rebuild identically on the merged code except Qwen C2 117 → 118 items
(his committed run file has 118; his draft PDF was rebuilt to match); our 15 tests, the selftest and the loop
evaluations reproduce exactly under the pinned versions. The final report (`docs/Milestone3_Report.pdf`) is his
updated draft plus the loops and the frozen test runs. Reading the 11 two-report C2 abstentions by hand corrected a
keyword count (see the test entry).
