#!/usr/bin/env bash
# The Milestone 3 evaluation loops, in order. Every call is cached per model (runs/cache/), so re-running
# a step costs nothing; outputs go to runs/<tag>/ and the evaluator writes results/loops/<tag>/.
#   STEP=loop0|loop1|loop2|test ./run_loops.sh      (MODELS="ollama/llama3.1-8b-8k allam-2-7b" to add Groq)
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
    test)   # once, with the frozen pipeline
      $PY run.py --model "$M" --tag test --pipeline "${FROZEN:?set FROZEN to the frozen pipeline}" --split test \
        --methods C1_direct,C4_spec_code,B1_no_evidence,C2_cot --workers "$W" ;;
  esac
done
case "$STEP" in
  loop1) TAGS="loop1 loop1_nojson" ;;
  *) TAGS="$STEP" ;;
esac
SPLIT=dev; [ "$STEP" = test ] && SPLIT=test
for T in $TAGS; do
  $PY loop_eval.py --tag "$T" --models "$(echo $MODELS | tr ' ' ',')" --split "$SPLIT"
  [ "$T" = loop2 ] && $PY loop_eval.py --tag "$T" --models "$(echo $MODELS | tr ' ' ',')" --split "$SPLIT" --evidence report_both
done
$PY loop_eval.py --progress
