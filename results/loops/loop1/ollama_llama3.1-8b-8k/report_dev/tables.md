# ollama/llama3.1-8b-8k | loop loop1 | evidence report | dev

## L2 end-to-end

| method       |   n |   acc |   acc_tol |   acc_first |   bal_acc |   bal_acc_tol |    b0 |   yes_rate |   gold_yes |   abstain |   invalid |   retried |   calls |   tokens |   latency_s |
|:-------------|----:|------:|----------:|------------:|----------:|--------------:|------:|-----------:|-----------:|----------:|----------:|----------:|--------:|---------:|------------:|
| C1_direct    | 162 | 0.938 |     0.938 |       0.938 |     0.956 |         0.956 | 0.704 |      0.358 |      0.296 |     0     |         0 |     0     |   1     |  530.728 |       3.914 |
| C2_cot       | 162 | 0.944 |     0.944 |       0.944 |     0.961 |         0.961 | 0.704 |      0.309 |      0.296 |     0.043 |         0 |     0     |   1     |  651.611 |      41.487 |
| C4_spec_code | 162 | 1     |     1     |       0.994 |     1     |         1     | 0.704 |      0.296 |      0.296 |     0     |         0 |     0.006 |   2.006 |  834.827 |      11.968 |


Paired differences (95% CI, bootstrap over events)

| compare                  | scoring   |   n |   diff |   ci_low |   ci_high |
|:-------------------------|:----------|----:|-------:|---------:|----------:|
| C4_spec_code - C1_direct | strict    | 162 |  0.062 |    0.007 |     0.122 |
| C4_spec_code - C1_direct | tolerant  | 162 |  0.062 |    0.007 |     0.122 |
| C4_spec_code - C2_cot    | strict    | 162 |  0.056 |    0.019 |     0.105 |
| C4_spec_code - C2_cot    | tolerant  | 162 |  0.056 |    0.019 |     0.105 |
| C2_cot - C1_direct       | strict    | 162 |  0.006 |   -0.058 |     0.071 |
| C2_cot - C1_direct       | tolerant  | 162 |  0.006 |   -0.058 |     0.071 |


Against earlier loops (this loop minus the baseline, same method; fixed = wrong before and right now)

| baseline     | method       |   n |   diff |   ci_low |   ci_high |   fixed |   broken |
|:-------------|:-------------|----:|-------:|---------:|----------:|--------:|---------:|
| loop0        | C1_direct    | 162 | -0.019 |   -0.044 |         0 |       0 |        3 |
| loop0        | C2_cot       | 162 |  0     |    0     |         0 |       0 |        0 |
| loop0        | C4_spec_code | 162 |  0     |    0     |         0 |       0 |        0 |
| loop1_nojson | C1_direct    | 162 | -0.019 |   -0.044 |         0 |       0 |        3 |
| loop1_nojson | C4_spec_code | 162 |  0     |    0     |         0 |       0 |        0 |


## L1 components (spec and value steps)

- **C4_spec_code**: n 162, spec_parsed 1.0, spec_valid 1.0, spec_exact 0.926, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, value_ok 0.988, value_ok_tol 0.988, value_null 0.0, quote_found 0.988, wrong_value_from {'other': 2}, cut_off 0.0, json_rejected 0.0


## L3 behaviour

Direct-answer errors: {"C1_direct": {"errors": 10, "yes_on_no": 10, "no_on_yes": 0, "abstain_or_invalid": 0}, "C2_cot": {"errors": 9, "yes_on_no": 2, "no_on_yes": 0, "abstain_or_invalid": 7}}


Why strict C4 is wrong: {}


Oracle swaps on C4's wrong items: {}


Accuracy by domain (strict; _tol = tolerant)

| domain   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:---------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| econ     |        24 | 0.667 |       0.875 |           0.875 |    0.958 |        0.958 |              1 |                  1 |
| fin      |        54 | 0.519 |       0.981 |           0.981 |    0.981 |        0.981 |              1 |                  1 |
| weather  |        84 | 0.833 |       0.929 |           0.929 |    0.917 |        0.917 |              1 |                  1 |


Accuracy by near (strict; _tol = tolerant)

| near   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| False  |       111 | 0.739 |       0.946 |           0.946 |    0.946 |        0.946 |              1 |                  1 |
| True   |        51 | 0.627 |       0.922 |           0.922 |    0.941 |        0.941 |              1 |                  1 |


Accuracy by distractor_flip (strict; _tol = tolerant)

| distractor_flip   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| False             |       119 | 0.714 |       0.95  |           0.95  |     0.95 |         0.95 |              1 |                  1 |
| True              |        43 | 0.674 |       0.907 |           0.907 |     0.93 |         0.93 |              1 |                  1 |


Accuracy by shape (strict; _tol = tolerant)

| shape              |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |
|:-------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|
| between (2 bounds) |        62 | 0.806 |       0.935 |           0.935 |    0.903 |        0.903 |              1 |                  1 |
| one-sided          |       100 | 0.64  |       0.94  |           0.94  |    0.97  |        0.97  |              1 |                  1 |
