# ollama/llama3.1-8b-8k | loop loop1_nojson | evidence report | dev

## L2 end-to-end

| method       |   n |   acc |   acc_tol |   acc_first |   bal_acc |   bal_acc_tol |    b0 |   yes_rate |   gold_yes |   abstain |   invalid |   retried |   calls |   tokens |   latency_s |
|:-------------|----:|------:|----------:|------------:|----------:|--------------:|------:|-----------:|-----------:|----------:|----------:|----------:|--------:|---------:|------------:|
| C1_direct    | 162 | 0.957 |     0.957 |       0.957 |     0.969 |         0.969 | 0.704 |      0.34  |      0.296 |         0 |         0 |         0 |       1 |  530.864 |       3.92  |
| C4_spec_code | 162 | 1     |     1     |       1     |     1     |         1     | 0.704 |      0.296 |      0.296 |         0 |         0 |         0 |       2 |  835.056 |      11.151 |


Paired differences (95% CI, bootstrap over events)

| compare                  | scoring   |   n |   diff |   ci_low |   ci_high |
|:-------------------------|:----------|----:|-------:|---------:|----------:|
| C4_spec_code - C1_direct | strict    | 162 |  0.043 |    0.006 |     0.095 |
| C4_spec_code - C1_direct | tolerant  | 162 |  0.043 |    0.006 |     0.095 |


Against earlier loops (this loop minus the baseline, same method; fixed = wrong before and right now)

| baseline   | method       |   n |   diff |   ci_low |   ci_high |   fixed |   broken |
|:-----------|:-------------|----:|-------:|---------:|----------:|--------:|---------:|
| loop0      | C1_direct    | 162 |      0 |        0 |         0 |       0 |        0 |
| loop0      | C4_spec_code | 162 |      0 |        0 |         0 |       0 |        0 |


## L1 components (spec and value steps)

- **C4_spec_code**: n 162, spec_parsed 1.0, spec_valid 1.0, spec_exact 0.926, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, value_ok 1.0, value_ok_tol 1.0, value_null 0.0, quote_found 1.0, wrong_value_from {}, cut_off 0.0, json_rejected 0.0


## L3 behaviour

Direct-answer errors: {"C1_direct": {"errors": 7, "yes_on_no": 7, "no_on_yes": 0, "abstain_or_invalid": 0}}


Why strict C4 is wrong: {}


Oracle swaps on C4's wrong items: {}


Accuracy by domain (strict; _tol = tolerant)

| domain   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C4_spec_code |   C4_spec_code_tol |
|:---------|----------:|------:|------------:|----------------:|---------------:|-------------------:|
| econ     |        24 | 0.667 |       0.958 |           0.958 |              1 |                  1 |
| fin      |        54 | 0.519 |       0.981 |           0.981 |              1 |                  1 |
| weather  |        84 | 0.833 |       0.94  |           0.94  |              1 |                  1 |


Accuracy by near (strict; _tol = tolerant)

| near   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------|----------:|------:|------------:|----------------:|---------------:|-------------------:|
| False  |       111 | 0.739 |       0.964 |           0.964 |              1 |                  1 |
| True   |        51 | 0.627 |       0.941 |           0.941 |              1 |                  1 |


Accuracy by distractor_flip (strict; _tol = tolerant)

| distractor_flip   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C4_spec_code |   C4_spec_code_tol |
|:------------------|----------:|------:|------------:|----------------:|---------------:|-------------------:|
| False             |       119 | 0.714 |       0.966 |           0.966 |              1 |                  1 |
| True              |        43 | 0.674 |       0.93  |           0.93  |              1 |                  1 |


Accuracy by shape (strict; _tol = tolerant)

| shape              |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------------------|----------:|------:|------------:|----------------:|---------------:|-------------------:|
| between (2 bounds) |        62 | 0.806 |       0.935 |           0.935 |              1 |                  1 |
| one-sided          |       100 | 0.64  |       0.97  |           0.97  |              1 |                  1 |
