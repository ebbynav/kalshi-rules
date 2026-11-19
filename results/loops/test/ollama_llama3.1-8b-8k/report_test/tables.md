# ollama/llama3.1-8b-8k | loop test | evidence report | test

## L2 end-to-end

| method         |   n |   acc |   acc_tol |   acc_first |   bal_acc |   bal_acc_tol |    b0 |   yes_rate |   gold_yes |   abstain |   invalid |   retried |   calls |   tokens |   latency_s |
|:---------------|----:|------:|----------:|------------:|----------:|--------------:|------:|-----------:|-----------:|----------:|----------:|----------:|--------:|---------:|------------:|
| B1_no_evidence | 504 | 0.732 |     0.732 |       0.732 |     0.499 |         0.499 | 0.734 |      0.002 |      0.266 |     0     |         0 |     0     |   1     |  384.8   |       5.47  |
| C1_direct      | 504 | 0.946 |     0.946 |       0.946 |     0.949 |         0.949 | 0.734 |      0.296 |      0.266 |     0     |         0 |     0     |   1     |  618.677 |       5.026 |
| C2_cot         | 504 | 0.974 |     0.974 |       0.974 |     0.975 |         0.975 | 0.734 |      0.276 |      0.266 |     0.008 |         0 |     0     |   1     |  742.738 |      19.391 |
| C4_spec_code   | 504 | 1     |     1     |       0.998 |     1     |         1     | 0.734 |      0.266 |      0.266 |     0     |         0 |     0.004 |   2.004 |  960.905 |      14.107 |


Paired differences (95% CI, bootstrap over events)

| compare                  | scoring   |   n |   diff |   ci_low |   ci_high |
|:-------------------------|:----------|----:|-------:|---------:|----------:|
| C4_spec_code - C1_direct | strict    | 504 |  0.054 |    0.025 |     0.088 |
| C4_spec_code - C1_direct | tolerant  | 504 |  0.054 |    0.025 |     0.088 |
| C4_spec_code - C2_cot    | strict    | 504 |  0.026 |    0.01  |     0.043 |
| C4_spec_code - C2_cot    | tolerant  | 504 |  0.026 |    0.01  |     0.043 |
| C2_cot - C1_direct       | strict    | 504 |  0.028 |    0.007 |     0.053 |
| C2_cot - C1_direct       | tolerant  | 504 |  0.028 |    0.007 |     0.053 |


Against earlier loops (this loop minus the baseline, same method; fixed = wrong before and right now)

_(no data)_


## L1 components (spec and value steps)

- **C4_spec_code**: n 504, spec_parsed 1.0, spec_valid 1.0, spec_exact 0.952, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, value_ok 1.0, value_ok_tol 1.0, value_null 0.0, quote_found 1.0, wrong_value_from {}, cut_off 0.0, json_rejected 0.0


## L3 behaviour

Direct-answer errors: {"C1_direct": {"errors": 27, "yes_on_no": 21, "no_on_yes": 6, "abstain_or_invalid": 0}, "C2_cot": {"errors": 13, "yes_on_no": 8, "no_on_yes": 1, "abstain_or_invalid": 4}}


Why strict C4 is wrong: {}


Oracle swaps on C4's wrong items: {}


Accuracy by domain (strict; _tol = tolerant)

| domain   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:---------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| econ     |       114 | 0.509 |       0.982 |           0.982 |    0.974 |        0.974 |              1 |                  1 |
| fin      |        90 | 0.689 |       0.989 |           0.989 |    0.989 |        0.989 |              1 |                  1 |
| weather  |       300 | 0.833 |       0.92  |           0.92  |    0.97  |        0.97  |              1 |                  1 |


Accuracy by near (strict; _tol = tolerant)

| near   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| False  |       323 | 0.771 |       0.966 |           0.966 |    0.978 |        0.978 |              1 |                  1 |
| True   |       181 | 0.669 |       0.912 |           0.912 |    0.967 |        0.967 |              1 |                  1 |


Accuracy by distractor_flip (strict; _tol = tolerant)

| distractor_flip   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| False             |       332 | 0.747 |       0.952 |           0.952 |    0.976 |        0.976 |              1 |                  1 |
| True              |       172 | 0.709 |       0.936 |           0.936 |    0.971 |        0.971 |              1 |                  1 |


Accuracy by shape (strict; _tol = tolerant)

| shape              |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| between (2 bounds) |       228 | 0.798 |       0.899 |           0.899 |    0.969 |        0.969 |              1 |                  1 |
| one-sided          |       276 | 0.681 |       0.986 |           0.986 |    0.978 |        0.978 |              1 |                  1 |
