# ollama/llama3.1-8b-8k | loop loop2 | evidence report | dev

## L2 end-to-end

| method       |   n |   acc |   acc_tol |   acc_first |   bal_acc |   bal_acc_tol |    b0 |   yes_rate |   gold_yes |   abstain |   invalid |   retried |   calls |   tokens |   latency_s |
|:-------------|----:|------:|----------:|------------:|----------:|--------------:|------:|-----------:|-----------:|----------:|----------:|----------:|--------:|---------:|------------:|
| C1_direct    | 162 | 0.963 |     0.963 |       0.963 |     0.974 |         0.974 | 0.704 |      0.333 |      0.296 |     0     |         0 |     0     |   1     |  561.173 |       2.797 |
| C2_cot       | 162 | 0.988 |     0.988 |       0.988 |     0.985 |         0.985 | 0.704 |      0.296 |      0.296 |     0     |         0 |     0     |   1     |  683.568 |      16.732 |
| C4_spec_code | 162 | 0.981 |     0.981 |       0.969 |     0.987 |         0.987 | 0.704 |      0.309 |      0.296 |     0.006 |         0 |     0.012 |   2.012 |  900.315 |      14.979 |


Paired differences (95% CI, bootstrap over events)

| compare                  | scoring   |   n |   diff |   ci_low |   ci_high |
|:-------------------------|:----------|----:|-------:|---------:|----------:|
| C4_spec_code - C1_direct | strict    | 162 |  0.019 |   -0.036 |     0.071 |
| C4_spec_code - C1_direct | tolerant  | 162 |  0.019 |   -0.036 |     0.071 |
| C4_spec_code - C2_cot    | strict    | 162 | -0.006 |   -0.046 |     0.027 |
| C4_spec_code - C2_cot    | tolerant  | 162 | -0.006 |   -0.046 |     0.027 |
| C2_cot - C1_direct       | strict    | 162 |  0.025 |   -0.007 |     0.065 |
| C2_cot - C1_direct       | tolerant  | 162 |  0.025 |   -0.007 |     0.065 |


Against earlier loops (this loop minus the baseline, same method; fixed = wrong before and right now)

| baseline     | method       |   n |   diff |   ci_low |   ci_high |   fixed |   broken |
|:-------------|:-------------|----:|-------:|---------:|----------:|--------:|---------:|
| loop0        | C1_direct    | 162 |  0.006 |   -0.013 |     0.026 |       3 |        2 |
| loop0        | C2_cot       | 162 |  0.043 |    0.006 |     0.093 |       8 |        1 |
| loop0        | C4_spec_code | 162 | -0.019 |   -0.054 |     0     |       0 |        3 |
| loop1        | C1_direct    | 162 |  0.025 |   -0.007 |     0.065 |       6 |        2 |
| loop1        | C2_cot       | 162 |  0.043 |    0.006 |     0.093 |       8 |        1 |
| loop1        | C4_spec_code | 162 | -0.019 |   -0.054 |     0     |       0 |        3 |
| loop1_nojson | C1_direct    | 162 |  0.006 |   -0.013 |     0.026 |       3 |        2 |
| loop1_nojson | C4_spec_code | 162 | -0.019 |   -0.054 |     0     |       0 |        3 |


## L1 components (spec and value steps)

- **C4_spec_code**: n 162, spec_parsed 1.0, spec_valid 1.0, spec_exact 0.926, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, value_ok 0.963, value_ok_tol 0.963, value_null 0.006, quote_found 0.981, wrong_value_from {'other': 5}, cut_off 0.0, json_rejected 0.0


## L3 behaviour

Direct-answer errors: {"C1_direct": {"errors": 6, "yes_on_no": 6, "no_on_yes": 0, "abstain_or_invalid": 0}, "C2_cot": {"errors": 2, "yes_on_no": 1, "no_on_yes": 1, "abstain_or_invalid": 0}}


Why strict C4 is wrong: {"value from other": 2, "value missing": 1}


Oracle swaps on C4's wrong items: {}


Accuracy by domain (strict; _tol = tolerant)

| domain   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:---------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| econ     |        24 | 0.667 |       1     |           1     |    1     |        1     |          0.875 |              0.875 |
| fin      |        54 | 0.519 |       0.981 |           0.981 |    0.981 |        0.981 |          1     |              1     |
| weather  |        84 | 0.833 |       0.94  |           0.94  |    0.988 |        0.988 |          1     |              1     |


Accuracy by near (strict; _tol = tolerant)

| near   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| False  |       111 | 0.739 |       0.973 |           0.973 |    0.991 |        0.991 |          0.982 |              0.982 |
| True   |        51 | 0.627 |       0.941 |           0.941 |    0.98  |        0.98  |          0.98  |              0.98  |


Accuracy by distractor_flip (strict; _tol = tolerant)

| distractor_flip   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| False             |       119 | 0.714 |       0.966 |           0.966 |    0.992 |        0.992 |          0.975 |              0.975 |
| True              |        43 | 0.674 |       0.953 |           0.953 |    0.977 |        0.977 |          1     |              1     |


Accuracy by shape (strict; _tol = tolerant)

| shape              |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| between (2 bounds) |        62 | 0.806 |       0.903 |           0.903 |    0.968 |        0.968 |           1    |               1    |
| one-sided          |       100 | 0.64  |       1     |           1     |    1     |        1     |           0.97 |               0.97 |
