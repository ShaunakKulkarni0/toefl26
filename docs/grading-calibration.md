# AI Grader Calibration Report

- Generated at: 2026-11-26T09:06:44.930Z
- Grader mode: `fake` (`fake-grader-v1`)
- Prompt version: `v1` (config: `v1`)
- Anchors evaluated: 18 (N=3 runs per anchor, 54 total runs)

## Summary Metrics vs Targets

| Metric                    | Observed | Target (`BUILD.md` §8.5) | Status       |
| ------------------------- | -------- | ------------------------ | ------------ |
| Exact agreement           | 38.9%    | >= 65.0%                 | BELOW TARGET |
| Adjacent (±1) agreement   | 88.9%    | >= 95.0%                 | BELOW TARGET |
| Mean absolute error (MAE) | 0.722    | -                        | -            |
| Mean run variance         | 0.000    | <= 0.500                 | PASS         |

## Per-Anchor Results

| Anchor ID       | Task Type           | Item ID    | Human | Runs    | MAE  | Variance |
| --------------- | ------------------- | ---------- | ----- | ------- | ---- | -------- |
| `anchor-acd-01` | academic_discussion | `acd-0001` | 1     | 2, 2, 2 | 1.00 | 0.000    |
| `anchor-acd-02` | academic_discussion | `acd-0001` | 2     | 3, 3, 3 | 1.00 | 0.000    |
| `anchor-acd-03` | academic_discussion | `acd-0001` | 3     | 3, 3, 3 | 0.00 | 0.000    |
| `anchor-acd-04` | academic_discussion | `acd-0001` | 4     | 3, 3, 3 | 1.00 | 0.000    |
| `anchor-acd-05` | academic_discussion | `acd-0001` | 4     | 3, 3, 3 | 1.00 | 0.000    |
| `anchor-acd-06` | academic_discussion | `acd-0001` | 5     | 3, 3, 3 | 2.00 | 0.000    |
| `anchor-int-01` | interview           | `int-0001` | 1     | 2, 2, 2 | 1.00 | 0.000    |
| `anchor-int-02` | interview           | `int-0001` | 2     | 4, 4, 4 | 2.00 | 0.000    |
| `anchor-int-03` | interview           | `int-0001` | 3     | 4, 4, 4 | 1.00 | 0.000    |
| `anchor-int-04` | interview           | `int-0001` | 4     | 5, 5, 5 | 1.00 | 0.000    |
| `anchor-int-05` | interview           | `int-0001` | 4     | 5, 5, 5 | 1.00 | 0.000    |
| `anchor-int-06` | interview           | `int-0001` | 5     | 5, 5, 5 | 0.00 | 0.000    |
| `anchor-eml-01` | write_email         | `eml-0001` | 1     | 1, 1, 1 | 0.00 | 0.000    |
| `anchor-eml-02` | write_email         | `eml-0001` | 2     | 2, 2, 2 | 0.00 | 0.000    |
| `anchor-eml-03` | write_email         | `eml-0001` | 3     | 3, 3, 3 | 0.00 | 0.000    |
| `anchor-eml-04` | write_email         | `eml-0001` | 4     | 4, 4, 4 | 0.00 | 0.000    |
| `anchor-eml-05` | write_email         | `eml-0001` | 4     | 4, 4, 4 | 0.00 | 0.000    |
| `anchor-eml-06` | write_email         | `eml-0001` | 5     | 4, 4, 4 | 1.00 | 0.000    |
