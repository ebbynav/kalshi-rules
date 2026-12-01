#!/usr/bin/env bash
# ALLaM 7B final runs, reordered on Nov 29. The Groq free tier gives ALLaM a rolling daily token budget,
# and the full test split with C1, C2, C4 and events needs about 4 days of it. So the order is:
#   1. the fixed 138-item test subset (the same items as Qwen 27B and gpt-oss 20B), C1, C4, C2
#   2. whole events with at most 30 contracts (4,096-token window): E1, E4, then E2
#   3. the rest of the full test split, as far as the budget allows (C4 first, to match the C1 items already done)
#   4. the extractor-prompt ablation on dev (C4_spec_code_r0)
# Every call is cached and finished items are skipped, so a rerun resumes where it stopped.
set -uo pipefail
cd "$(dirname "$0")/src"
export LLM_WAIT_DAILY=1 LLM_TPM=5500
PY="${PY:-python3}"
M=allam-2-7b
SUB=data/processed/test_subset.txt

$PY run.py --model $M --split test --evidence report --subset $SUB --methods C1_direct_r,C4_spec_code_r,C2_cot_r --workers 3
$PY run_events.py --model $M --split test --methods E1_direct,E4_spec_code --max-contracts 30 --workers 2
$PY run_events.py --model $M --split test --methods E2_cot --max-contracts 30 --workers 2
$PY run.py --model $M --split test --evidence report --methods C4_spec_code_r,C1_direct_r,C2_cot_r --workers 3
$PY run.py --model $M --split dev --evidence report --methods C4_spec_code_r0 --workers 3
