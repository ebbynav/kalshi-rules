#!/usr/bin/env bash
# Final runs on the Groq free tier (Nov 28 to Dec 2). Every call is cached, so a rerun resumes where it stopped.
#  - Item level: C1, C2, C4 with the robust I/O layer (_r). Checked on dev first, then run on the held-out test split.
#    ALLaM 7B runs the full test split; Qwen 27B and gpt-oss 20B run the fixed test subset (make_subset.py).
#  - Event level: every contract of a test event in one pass (E1 direct, E4 spec + code; run_events.py).
#    ALLaM 7B only gets events with at most 30 contracts (4,096-token window).
#  - Ablation: C4_spec_code_r0 is the first robust extractor prompt, before the dev fix for the record-high error.
set -uo pipefail
cd "$(dirname "$0")/src"
export LLM_WAIT_DAILY=1
PY="${PY:-python3}"
SUB=data/processed/test_subset.txt

(   export LLM_TPM=5500; M=allam-2-7b
    $PY run.py --model $M --split dev --evidence report --methods C4_spec_code_r,C2_cot_r --workers 3
    $PY run.py --model $M --split test --evidence report --methods C1_direct_r,C4_spec_code_r,C2_cot_r --workers 3
    $PY run_events.py --model $M --split test --methods E1_direct,E4_spec_code,E2_cot --max-contracts 30 --workers 2
    $PY run.py --model $M --split dev --evidence report --methods C4_spec_code_r0 --workers 3
) > ../runs/final_allam.log 2>&1 &

(   export LLM_TPM=7500; M=qwen/qwen3.8-27b
    $PY run.py --model $M --split test --evidence report --subset $SUB --methods C1_direct_r --workers 2
    $PY run_events.py --model $M --split test --methods E1_direct,E4_spec_code --workers 2
    $PY run.py --model $M --split test --evidence report --subset $SUB --methods C4_spec_code_r,C2_cot_r --workers 2
) > ../runs/final_qwen.log 2>&1 &

(   export LLM_TPM=7500; M=openai/gpt-oss-20b
    $PY run.py --model $M --split dev --domains weather --evidence report --methods C4_spec_code_r --workers 2
    $PY run.py --model $M --split test --evidence report --subset $SUB --methods C1_direct_r --workers 2
    $PY run_events.py --model $M --split test --methods E1_direct,E4_spec_code --workers 2
    $PY run.py --model $M --split test --evidence report --subset $SUB --methods C4_spec_code_r,C2_cot_r --workers 2
    $PY run.py --model $M --split dev --domains weather --evidence report --methods C4_spec_code_r0 --workers 2
) > ../runs/final_gptoss.log 2>&1 &

wait
