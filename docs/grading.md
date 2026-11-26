# AI Grading Architecture

TOEFL26 separates pure, framework-free grading logic (`src/core/grading/`) from server-only
Gemini API transport (`src/server/grader/`). This allows unit tests, offline runs, and UI
contracts to operate deterministically under `GRADER_MODE=fake` while enforcing strict schema
and rubric guarantees in production.

## Rubrics & Prompting

- **Rubrics (`src/core/grading/grader_rubrics.ts`)**: Encodes ETS-aligned 0-5 holistic score
  descriptors and diagnostic criteria for `write_email`, `academic_discussion`, and `interview`.
  - Email checks 3 goals, ~120-150 word / 7-12 sentence length signals, discourse coherence,
    syntactic/lexical range, register, and politeness.
  - Academic Discussion omits social-convention penalties and enforces a novelty check against
    classmate posts and `ideas_already_used` (responses whose sole support repeats a classmate
    are capped at score `<= 3` and tagged `repetition_of_classmate`).
  - Interview evaluates relevance/elaboration, fluency/pace, pronunciation/intelligibility, and
    grammar/vocabulary without penalising accent per se.
- **Prompts (`src/core/grading/grader_prompts.ts`)**: Versioned (`PROMPT_VERSION = "v1"`)
  templates implementing `BUILD.md` Appendix B. Topic leakage is prevented by excluding any
  calibration anchor whose `item_id` matches the graded item.

## Server-Side Post-Validation (`grader_postprocess.ts`)

Every `GradeResult` returned by `GeminiGrader` or `FakeGrader` passes through
`postProcessGradeResult`:

1. **Silence short-circuit**: If `silenceRatio > 0.8`, grading skips model evaluation and returns
   a deterministic score `0` (`estimated_task_band: 1.0`, `rater_notes: "No speech detected in
recording."`).
2. **Score clamping**: `rubric_score` is clamped to integer `0..5` (and `<= 3` when
   `contribution_check.novelty === "repeats_classmate"`). Diagnostic `dimension_scores` are
   clamped to `0..5`.
3. **Quote verification**: Every entry in `errors[]` must have a `quote` that appears as a
   whitespace-normalized, case-insensitive substring of the learner's response or transcript;
   hallucinated quotes are dropped.
4. **Deterministic metrics**: `text_stats` (`words`, `sentences`) for Writing tasks and
   `delivery.words` / `delivery.words_per_minute` for Interview tasks are recomputed in code
   from the response/transcript and `durationMs`.
5. **Transcript-only fallback**: When audio is unavailable or fails and `transcriptOnly` is
   active, `dimension_scores.pronunciation_intelligibility` is forced to `null`.
6. **Band conversion**: `estimated_task_band` is always derived in core via
   `computeTaskLevelBand(rubric_score, scoringConfig)`.

## Caching & Double Grading

- **Cache keys**: `computeGradeCacheKey` produces a pure deterministic 128-bit FNV-1a digest
  over `(promptVersion, model, itemId, itemVersion, payloadHash)` without `node:crypto`.
- **Retries & validation (`src/server/grader/grader_gemini.ts`)**: Requests structured JSON
  matching `GradeResultSchema`, validates with Zod (retrying once with the validation error on
  failure), and retries transient transport failures up to `config.max_retries` with exponential
  backoff (`config.backoff_ms`).
- **Double grading**: When `config.double_grading` is enabled, each response is graded twice;
  if `|score1 - score2| >= 2`, a third run is triggered and the median score is returned with
  `confidence: "low"`.

## Calibration (`npm run grader:calibrate`)

`scripts/script_calibrate_grader.ts` loads the content bank via `validateContentBankFromDisk`,
parses all anchors in `content/anchors/**/*.yaml` with `AnchorItemSchema`, evaluates each
anchor `N = 3` times using `createGrader`, and writes `docs/grading-calibration.md` tracking:

- Exact agreement (target `>= 65%`)
- Adjacent (`±1`) agreement (target `>= 95%`)
- Mean absolute error (MAE)
- Mean per-anchor variance across runs (target `<= 0.5`)
