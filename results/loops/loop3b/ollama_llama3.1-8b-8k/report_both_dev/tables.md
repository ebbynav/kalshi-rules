# ollama/llama3.1-8b-8k | loop loop3b | evidence report_both | dev

## L2 end-to-end

| method           |   n |   acc |   acc_tol |   acc_first |   bal_acc |   bal_acc_tol |    b0 |   yes_rate |   gold_yes |   abstain |   invalid |   retried |   calls |   tokens |   latency_s |
|:-----------------|----:|------:|----------:|------------:|----------:|--------------:|------:|-----------:|-----------:|----------:|----------:|----------:|--------:|---------:|------------:|
| C1_direct        |  84 | 0.905 |     0.905 |       0.905 |     0.943 |         0.943 | 0.833 |      0.262 |      0.167 |     0     |         0 |         0 |       1 | 1247.62  |       9.175 |
| C2_cot           |  84 | 0.893 |     0.893 |       0.893 |     0.936 |         0.936 | 0.833 |      0.226 |      0.167 |     0.048 |         0 |         0 |       1 | 1392.45  |      24.708 |
| C4_spec_code     |  84 | 0.976 |     0.976 |       0.976 |     0.957 |         0.957 | 0.833 |      0.167 |      0.167 |     0     |         0 |         0 |       2 | 1585.67  |      14.282 |
| O1_C4_gold_spec  |  84 | 0.976 |     0.976 |       0.976 |     0.957 |         0.957 | 0.833 |      0.167 |      0.167 |     0     |         0 |         0 |       1 | 1023.07  |       6.229 |
| O2_C4_gold_value |  84 | 1     |     1     |       1     |     1     |         1     | 0.833 |      0.167 |      0.167 |     0     |         0 |         0 |       1 |  560.167 |       7.892 |


Paired differences (95% CI, bootstrap over events)

| compare                         | scoring   |   n |   diff |   ci_low |   ci_high |
|:--------------------------------|:----------|----:|-------:|---------:|----------:|
| C4_spec_code - C1_direct        | strict    |  84 |  0.071 |    0     |     0.19  |
| C4_spec_code - C1_direct        | tolerant  |  84 |  0.071 |    0     |     0.19  |
| C4_spec_code - C2_cot           | strict    |  84 |  0.083 |    0.024 |     0.143 |
| C4_spec_code - C2_cot           | tolerant  |  84 |  0.083 |    0.024 |     0.143 |
| C2_cot - C1_direct              | strict    |  84 | -0.012 |   -0.095 |     0.083 |
| C2_cot - C1_direct              | tolerant  |  84 | -0.012 |   -0.095 |     0.083 |
| O1_C4_gold_spec - C4_spec_code  | strict    |  84 |  0     |    0     |     0     |
| O1_C4_gold_spec - C4_spec_code  | tolerant  |  84 |  0     |    0     |     0     |
| O2_C4_gold_value - C4_spec_code | strict    |  84 |  0.024 |    0     |     0.071 |
| O2_C4_gold_value - C4_spec_code | tolerant  |  84 |  0.024 |    0     |     0.071 |


Against earlier loops (this loop minus the baseline, same method; fixed = wrong before and right now)

| baseline   | method           |   n |   diff |   ci_low |   ci_high |   fixed |   broken |
|:-----------|:-----------------|----:|-------:|---------:|----------:|--------:|---------:|
| loop2      | C1_direct        |  84 |      0 |        0 |         0 |       0 |        0 |
| loop2      | C2_cot           |  84 |      0 |        0 |         0 |       0 |        0 |
| loop2      | C4_spec_code     |  84 |      0 |        0 |         0 |       0 |        0 |
| loop2      | O1_C4_gold_spec  |  84 |      0 |        0 |         0 |       0 |        0 |
| loop2      | O2_C4_gold_value |  84 |      0 |        0 |         0 |       0 |        0 |
| loop3      | C1_direct        |  84 |      0 |        0 |         0 |       0 |        0 |
| loop3      | C2_cot           |  84 |      0 |        0 |         0 |       0 |        0 |
| loop3      | C4_spec_code     |  84 |      0 |        0 |         0 |       0 |        0 |
| loop3      | O1_C4_gold_spec  |  84 |      0 |        0 |         0 |       0 |        0 |
| loop3      | O2_C4_gold_value |  84 |      0 |        0 |         0 |       0 |        0 |


## L1 components (spec and value steps)

- **C4_spec_code**: n 84, spec_parsed 1.0, spec_valid 1.0, spec_exact 1.0, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, value_ok 0.929, value_ok_tol 0.929, value_null 0.0, quote_found 1.0, wrong_value_from {'preliminary report': 6}, cut_off 0.0, json_rejected 0.0
- **O1_C4_gold_spec**: n 84, value_ok 0.929, value_ok_tol 0.929, value_null 0.0, quote_found 1.0, wrong_value_from {'preliminary report': 6}, cut_off 0.0, json_rejected 0.0
- **O2_C4_gold_value**: n 84, spec_parsed 1.0, spec_valid 1.0, spec_exact 1.0, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, cut_off 0.0, json_rejected 0.0


## L3 behaviour

Direct-answer errors: {"C1_direct": {"errors": 8, "yes_on_no": 8, "no_on_yes": 0, "abstain_or_invalid": 0}, "C2_cot": {"errors": 9, "yes_on_no": 5, "no_on_yes": 0, "abstain_or_invalid": 4}}


Why strict C4 is wrong: {"value from preliminary report": 2}


Oracle swaps on C4's wrong items: {"c4_wrong": 2, "fixed by gold spec only (reading the rule)": 0, "fixed by gold value only (finding the value)": 2, "fixed by either": 0, "fixed by neither": 0}


Accuracy by domain (strict; _tol = tolerant)

| domain   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:---------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| weather  |        84 | 0.833 |       0.905 |           0.905 |    0.893 |        0.893 |          0.976 |              0.976 |             0.976 |                 0.976 |                  1 |                      1 |


Accuracy by near (strict; _tol = tolerant)

| near   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:-------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| False  |        44 | 0.977 |       0.909 |           0.909 |    0.864 |        0.864 |          0.977 |              0.977 |             0.977 |                 0.977 |                  1 |                      1 |
| True   |        40 | 0.675 |       0.9   |           0.9   |    0.925 |        0.925 |          0.975 |              0.975 |             0.975 |                 0.975 |                  1 |                      1 |


Accuracy by distractor_flip (strict; _tol = tolerant)

| distractor_flip   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| False             |        41 | 1     |       0.927 |           0.927 |    0.854 |        0.854 |          1     |              1     |             1     |                 1     |                  1 |                      1 |
| True              |        43 | 0.674 |       0.884 |           0.884 |    0.93  |        0.93  |          0.953 |              0.953 |             0.953 |                 0.953 |                  1 |                      1 |


Accuracy by shape (strict; _tol = tolerant)

| shape              |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:-------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| between (2 bounds) |        56 | 0.804 |       0.911 |           0.911 |    0.875 |        0.875 |          0.964 |              0.964 |             0.964 |                 0.964 |                  1 |                      1 |
| one-sided          |        28 | 0.893 |       0.893 |           0.893 |    0.929 |        0.929 |          1     |              1     |             1     |                 1     |                  1 |                      1 |
