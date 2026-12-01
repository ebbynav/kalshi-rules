#!/usr/bin/env bash
# Final comparison on the Gemini API free tier: dev (router tuning) + test (held-out), one model for every method.
# Setup: paste a Google AI Studio key after GEMINI_API_KEY= in .env, then:
#   cd src && LLM_PROVIDER=gemini python3 preflight.py "$MODEL"      # lists the served models, makes 1 call
#   cd .. && MODEL=<id> ./run_gemini.sh
# Every call is cached in runs/cache.jsonl, so a stopped run resumes where it stopped.
set -uo pipefail
cd "$(dirname "$0")/src"
export LLM_PROVIDER=gemini
export LLM_WAIT_DAILY=1                 # wait at the daily cap instead of stopping
export LLM_RPM="${LLM_RPM:-25}"         # stay under the free-tier requests per minute
export LLM_TPM="${LLM_TPM:-14000}"      # and under the free-tier tokens per minute
M="${MODEL:?set MODEL to a served Gemini or Gemma id, for example MODEL=gemma-4-31b-it}"
PY="${PY:-python3}"
W="${WORKERS:-3}"

# Final pipeline (Nov 28): the robust I/O layer methods (_r) and whole events, the same as run_final.sh.
# Most important results first, so a daily cap that stops the run early still leaves the main comparison.
# 1. held-out C1 vs C4   2. whole events (the strong-model setting)   3. held-out C2   4. dev check of the robust layer
$PY run.py --model "$M" --split test --evidence report --methods C1_direct_r,C4_spec_code_r --workers $W
$PY run_events.py --model "$M" --split test --methods E1_direct,E4_spec_code --workers $W
$PY run.py --model "$M" --split test --evidence report --methods C2_cot_r --workers $W
$PY run.py --model "$M" --split dev --evidence report --methods C1_direct_r,C4_spec_code_r --workers $W
$PY final_report.py
