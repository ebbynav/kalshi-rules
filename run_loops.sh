#!/usr/bin/env bash
# The Milestone 3 evaluation loops, in order. Every call is cached per model (runs/cache/), so re-running
# a step costs nothing; outputs go to runs/<tag>/ and the evaluator writes results/loops/<tag>/.
#   STEP=loop0|loop1|loop2|loop3|loop3b|loop3c|test|test_both ./run_loops.sh      (MODELS="ollama/llama3.1-8b-8k allam-2-7b" to add Groq)
set -euo pipefail
cd "$(dirname "$0")/src"
PY="${PY:-../.venv/bin/python}"
MODELS="${MODELS:-ollama/llama3.1-8b-8k}"
W="${WORKERS:-2}"
STEP="${STEP:-loop0}"

for M in $MODELS; do
  case "$STEP" in
    loop0)  # the draft's pipeline, unchanged
      $PY run.py --model "$M" --tag loop0 --pipeline v0 --methods C1_direct,C4_spec_code,B1_no_evidence,C2_cot --workers "$W" ;;
    loop1)  # format robustness: short quote, JSON mode, one schema-checked retry for every method
      $PY run.py --model "$M" --tag loop1 --pipeline v1 --methods C1_direct,C4_spec_code,C2_cot --workers "$W"
      $PY run.py --model "$M" --tag loop1_nojson --pipeline v1_nojson --methods C1_direct,C4_spec_code --workers "$W" ;;
    loop2)  # the targeted fix (source note; loop 1 dropped JSON mode), then a harder evidence kind (preliminary +
            # final report) with the oracle swaps to locate the remaining errors
      $PY run.py --model "$M" --tag loop2 --pipeline "${PIPE2:-v2_nojson}" --methods C2_cot,C1_direct,C4_spec_code --workers "$W"
      $PY run.py --model "$M" --tag loop2 --pipeline "${PIPE2:-v2_nojson}" --evidence report_both --domains weather \
        --methods C1_direct,C4_spec_code,C2_cot,O1_C4_gold_spec,O2_C4_gold_value --workers "$W" ;;
    loop3)  # the extracted value must be a number in its own quote (no prompt change: C1, C2, O2 and every
            # first answer come from the cache; only answers that fail the check make a new call)
      $PY run.py --model "$M" --tag loop3 --pipeline v3_nojson --methods C1_direct,C2_cot,C4_spec_code --workers "$W"
      $PY run.py --model "$M" --tag loop3 --pipeline v3_nojson --evidence report_both --domains weather \
        --methods C1_direct,C4_spec_code,C2_cot,O1_C4_gold_spec,O2_C4_gold_value --workers "$W" ;;
    loop3b) # the quote must also be in the evidence, and the spec's quantity no longer carries the condition
      $PY run.py --model "$M" --tag loop3b --pipeline v3b_nojson --methods C1_direct,C2_cot,C4_spec_code --workers "$W"
      $PY run.py --model "$M" --tag loop3b --pipeline v3b_nojson --evidence report_both --domains weather \
        --methods C1_direct,C4_spec_code,C2_cot,O1_C4_gold_spec,O2_C4_gold_value --workers "$W" ;;
    loop3c) # code masks the spec's bounds in the quantity the extractor sees (the 3b instruction did not stop it)
      $PY run.py --model "$M" --tag loop3c --pipeline v3c_nojson --methods C1_direct,C2_cot,C4_spec_code --workers "$W"
      $PY run.py --model "$M" --tag loop3c --pipeline v3c_nojson --evidence report_both --domains weather \
        --methods C1_direct,C4_spec_code,C2_cot,O1_C4_gold_spec,O2_C4_gold_value --workers "$W" ;;
    test)   # once, with the frozen pipeline
      $PY run.py --model "$M" --tag test --pipeline "${FROZEN:?set FROZEN to the frozen pipeline}" --split test \
        --methods C1_direct,C4_spec_code,B1_no_evidence,C2_cot --workers "$W" ;;
    test_both)  # once, the frozen pipeline on the harder evidence (preliminary + final report), weather test items
      $PY run.py --model "$M" --tag test --pipeline "${FROZEN:?set FROZEN to the frozen pipeline}" --split test \
        --evidence report_both --domains weather \
        --methods C1_direct,C4_spec_code,C2_cot,O1_C4_gold_spec,O2_C4_gold_value --workers "$W" ;;
  esac
done
case "$STEP" in
  loop1) TAGS="loop1 loop1_nojson" ;;
  test_both) TAGS="test" ;;
  *) TAGS="$STEP" ;;
esac
SPLIT=dev; EV=report; case "$STEP" in test) SPLIT=test ;; test_both) SPLIT=test; EV=report_both ;; esac
case "$STEP" in  # each method is also compared with the same method in the earlier loops
  loop1) BASE=loop0 ;; loop2) BASE=loop0,loop1,loop1_nojson ;; loop3) BASE=loop0,loop1_nojson,loop2 ;;
  loop3b) BASE=loop0,loop1_nojson,loop2,loop3 ;;
  loop3c) BASE=loop0,loop1_nojson,loop2,loop3,loop3b ;; *) BASE="" ;;
esac
for T in $TAGS; do
  $PY loop_eval.py --tag "$T" --models "$(echo $MODELS | tr ' ' ',')" --split "$SPLIT" --evidence "$EV" --baseline "$BASE"
  BB=""; [ "$T" = loop3 ] && BB=loop2; [ "$T" = loop3b ] && BB=loop2,loop3; [ "$T" = loop3c ] && BB=loop2,loop3b
  case "$T" in loop2|loop3|loop3b|loop3c)
    $PY loop_eval.py --tag "$T" --models "$(echo $MODELS | tr ' ' ',')" --split "$SPLIT" --evidence report_both --baseline "$BB" ;;
  esac
done
$PY loop_eval.py --progress
