#!/usr/bin/env bash
# Qwen 27B with chain of thought on whole events (E2), added on Nov 30 after Qwen's other runs finished.
# Question: does visible reasoning remove Qwen's whole-event (E1) errors as E4 does? Same model, same events.
# Finance and economics first (the longer ladders), then weather. Every call is cached, so a rerun resumes.
set -uo pipefail
cd "$(dirname "$0")/src"
export LLM_WAIT_DAILY=1 LLM_TPM=7500
PY="${PY:-python3}"
M=qwen/qwen3.8-27b
$PY run_events.py --model $M --split test --domains fin,econ --methods E2_cot --workers 2
$PY run_events.py --model $M --split test --domains weather --methods E2_cot --workers 2
