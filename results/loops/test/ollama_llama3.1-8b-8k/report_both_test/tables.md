# ollama/llama3.1-8b-8k | loop test | evidence report_both | test

## L2 end-to-end

| method           |   n |   acc |   acc_tol |   acc_first |   bal_acc |   bal_acc_tol |    b0 |   yes_rate |   gold_yes |   abstain |   invalid |   retried |   calls |   tokens |   latency_s |
|:-----------------|----:|------:|----------:|------------:|----------:|--------------:|------:|-----------:|-----------:|----------:|----------:|----------:|--------:|---------:|------------:|
| C1_direct        | 300 | 0.9   |     0.9   |       0.9   |     0.94  |         0.94  | 0.833 |      0.267 |      0.167 |     0     |         0 |     0     |   1     | 1279.93  |      19.724 |
| C2_cot           | 300 | 0.92  |     0.92  |       0.917 |     0.944 |         0.944 | 0.833 |      0.203 |      0.167 |     0.037 |         0 |     0.003 |   1.003 | 1430.02  |      25.24  |
| C4_spec_code     | 300 | 0.993 |     0.993 |       0.993 |     0.988 |         0.988 | 0.833 |      0.167 |      0.167 |     0     |         0 |     0     |   2     | 1617.47  |      16.494 |
| O1_C4_gold_spec  | 300 | 0.993 |     0.993 |       0.993 |     0.988 |         0.988 | 0.833 |      0.167 |      0.167 |     0     |         0 |     0     |   1     | 1055.78  |       6.129 |
| O2_C4_gold_value | 300 | 1     |     1     |       1     |     1     |         1     | 0.833 |      0.167 |      0.167 |     0     |         0 |     0     |   1     |  560.073 |       8.597 |


Paired differences (95% CI, bootstrap over events)

| compare                         | scoring   |   n |   diff |   ci_low |   ci_high |
|:--------------------------------|:----------|----:|-------:|---------:|----------:|
| C4_spec_code - C1_direct        | strict    | 300 |  0.093 |    0.033 |     0.167 |
| C4_spec_code - C1_direct        | tolerant  | 300 |  0.093 |    0.033 |     0.167 |
| C4_spec_code - C2_cot           | strict    | 300 |  0.073 |    0.03  |     0.123 |
| C4_spec_code - C2_cot           | tolerant  | 300 |  0.073 |    0.03  |     0.123 |
| C2_cot - C1_direct              | strict    | 300 |  0.02  |   -0.033 |     0.077 |
| C2_cot - C1_direct              | tolerant  | 300 |  0.02  |   -0.033 |     0.077 |
| O1_C4_gold_spec - C4_spec_code  | strict    | 300 |  0     |    0     |     0     |
| O1_C4_gold_spec - C4_spec_code  | tolerant  | 300 |  0     |    0     |     0     |
| O2_C4_gold_value - C4_spec_code | strict    | 300 |  0.007 |    0     |     0.02  |
| O2_C4_gold_value - C4_spec_code | tolerant  | 300 |  0.007 |    0     |     0.02  |


Against earlier loops (this loop minus the baseline, same method; fixed = wrong before and right now)

_(no data)_


## L1 components (spec and value steps)

- **C4_spec_code**: n 300, spec_parsed 1.0, spec_valid 1.0, spec_exact 1.0, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, value_ok 0.96, value_ok_tol 0.96, value_null 0.0, quote_found 1.0, wrong_value_from {'preliminary report': 12}, cut_off 0.0, json_rejected 0.0
- **O1_C4_gold_spec**: n 300, value_ok 0.96, value_ok_tol 0.96, value_null 0.0, quote_found 1.0, wrong_value_from {'preliminary report': 12}, cut_off 0.0, json_rejected 0.0
- **O2_C4_gold_value**: n 300, spec_parsed 1.0, spec_valid 1.0, spec_exact 1.0, spec_decides 1.0, spec_decides_tol 1.0, spec_slips {}, cut_off 0.0, json_rejected 0.0


## L3 behaviour

Direct-answer errors: {"C1_direct": {"errors": 30, "yes_on_no": 30, "no_on_yes": 0, "abstain_or_invalid": 0}, "C2_cot": {"errors": 24, "yes_on_no": 12, "no_on_yes": 1, "abstain_or_invalid": 11}}


Why strict C4 is wrong: {"value from preliminary report": 2}


Oracle swaps on C4's wrong items: {"c4_wrong": 2, "fixed by gold spec only (reading the rule)": 0, "fixed by gold value only (finding the value)": 2, "fixed by either": 0, "fixed by neither": 0}


Accuracy by domain (strict; _tol = tolerant)

| domain   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:---------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| weather  |       300 | 0.833 |         0.9 |             0.9 |     0.92 |         0.92 |          0.993 |              0.993 |             0.993 |                 0.993 |                  1 |                      1 |


Accuracy by near (strict; _tol = tolerant)

| near   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:-------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| False  |       147 | 0.993 |       0.884 |           0.884 |    0.918 |        0.918 |          0.993 |              0.993 |             0.993 |                 0.993 |                  1 |                      1 |
| True   |       153 | 0.68  |       0.915 |           0.915 |    0.922 |        0.922 |          0.993 |              0.993 |             0.993 |                 0.993 |                  1 |                      1 |


Accuracy by distractor_flip (strict; _tol = tolerant)

| distractor_flip   |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| False             |       128 | 1     |       0.906 |           0.906 |    0.914 |        0.914 |          1     |              1     |             1     |                 1     |                  1 |                      1 |
| True              |       172 | 0.709 |       0.895 |           0.895 |    0.924 |        0.924 |          0.988 |              0.988 |             0.988 |                 0.988 |                  1 |                      1 |


Accuracy by shape (strict; _tol = tolerant)

| shape              |   n_items |    B0 |   C1_direct |   C1_direct_tol |   C2_cot |   C2_cot_tol |   C4_spec_code |   C4_spec_code_tol |   O1_C4_gold_spec |   O1_C4_gold_spec_tol |   O2_C4_gold_value |   O2_C4_gold_value_tol |
|:-------------------|----------:|------:|------------:|----------------:|---------:|-------------:|---------------:|-------------------:|------------------:|----------------------:|-------------------:|-----------------------:|
| between (2 bounds) |       200 | 0.775 |       0.905 |           0.905 |     0.91 |         0.91 |          0.995 |              0.995 |             0.995 |                 0.995 |                  1 |                      1 |
| one-sided          |       100 | 0.95  |       0.89  |           0.89  |     0.94 |         0.94 |          0.99  |              0.99  |             0.99  |                 0.99  |                  1 |                      1 |
