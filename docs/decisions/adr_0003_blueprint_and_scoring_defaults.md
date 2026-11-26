# ADR-0003: Configurable 2026 TOEFL iBT Blueprint and Scoring Defaults

- **Status:** Accepted
- **Date:** 2026-11-26

## Context

ETS publishes high-level section totals, task types, and 0–5 holistic writing/speaking scoring guides for the 2026 TOEFL iBT (effective 21 January 2026), while leaving exact multistage module splits, raw-to-band conversion tables, and exact Build a Sentence timing unspecified in public documentation. `BUILD.md` §2 and §4.4 prescribe configurable defaults.

## Decision

1. **Externalized configuration:** All section ordering, module item compositions, timers, routing thresholds, and raw-to-band conversion tables live in `config/blueprint.yaml`, `config/scoring.yaml`, `config/difficulty.yaml`, and `config/grader.yaml` rather than application code.
2. **Default Reading split & timers:**
   - Router module: 30 items (2 CtW, 1 RDL `short`, 1 RDL `long`/`text_chain`, 1 Academic Passage), 1080 s (18 min).
   - Stage-2 module (lower or upper): 20 items (1 CtW, 1 RDL `short`, 1 RDL `long`/`text_chain`, 1 Academic Passage), 720 s (12 min).
   - Upper-module routing threshold: `router_percent_correct >= 0.70`.
3. **Default Writing & Speaking timers:**
   - Build a Sentence: 10 items, 350 s total (35 s/item target).
   - Write an Email: 420 s (7 min).
   - Academic Discussion: 600 s (10 min).
   - Take an Interview: 4 questions, 0 s prep time, text reading window `clamp(words / 3, 4, 10)` s, 45 s response recording per question.
4. **In-scope sections & partial labels:**
   - Listening and Listen-and-Repeat are excluded from v1 UI while `SectionId` keeps `listening` extensible in the domain model.
   - All reported bands are labeled **Estimated**, and Speaking/Overall bands carry explicit partial-assessment disclaimers (`config/scoring.yaml`).

## Consequences

- Updates to ETS specifications require editing YAML config files without altering TypeScript scoring or routing logic.
- Every UI screen displays the mandatory non-affiliation and estimate disclaimer.
