#!/usr/bin/env bash
# Qwen 27B and gpt-oss 20B part of the final runs, ordered by value per token (free tier: about 200k tokens per day).
# Replaces the Qwen and gpt-oss blocks of run_final.sh. Every call is cached, so a rerun resumes where it stopped.
#   1. C1 on the test subset   2. events with 9 to 70 contracts (finance, economics)   3. C4 on the test subset
#   4. weather events of the test subset   5. C2 on the test subset   6. the other weather events
set -uo pipefail
cd "$(dirname "$0")/src"
export LLM_WAIT_DAILY=1 LLM_TPM=7500
PY="${PY:-python3}"
SUB=data/processed/test_subset.txt
chain() {
    M=$1
    $PY run.py --model $M --split test --evidence report --subset $SUB --methods C1_direct_r --workers 2
    $PY run_events.py --model $M --split test --domains fin,econ --methods E1_direct,E4_spec_code --workers 2
    $PY run.py --model $M --split test --evidence report --subset $SUB --methods C4_spec_code_r --workers 2
    $PY run_events.py --model $M --split test --domains weather --subset $SUB --methods E1_direct,E4_spec_code --workers 2
    $PY run.py --model $M --split test --evidence report --subset $SUB --methods C2_cot_r --workers 2
    $PY run_events.py --model $M --split test --domains weather --methods E1_direct,E4_spec_code --workers 2
}
chain qwen/qwen3.8-27b > ../runs/final_qwen.log 2>&1 &
chain openai/gpt-oss-20b > ../runs/final_gptoss.log 2>&1 &
wait
