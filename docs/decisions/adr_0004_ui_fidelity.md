# ADR-0004: UI/UX Test-Day Fidelity and `[verify]` Layout Config Defaults

- **Status:** Accepted
- **Date:** 2026-11-26

## Context

`UI-UX.md` specifies exact layout, color, typography, keyboard, and timing presentation rules for **TOEFL26 Trainer** ("Test-day fidelity first") and requires placing every parameter marked `[verify]` into a single central layout config (`src/ui/exam/layout_config.ts`). Additionally, `docs/ui-reference/` was empty at implementation time.

## Decision

1. **Centralized `[verify]` configuration (`src/ui/exam/layout_config.ts`):**
   - Header height `48px`, dark navy `#1F3A5F` background, `#FFFFFF` foreground; sub-bar height `36px`, `#E9EDF2` background.
   - Font stack `"Segoe UI", Arial, "Helvetica Neue", Helvetica, sans-serif` (no webfonts inside exam shell).
   - Timer format `HH:MM:SS`, auto-reappears once when `<= 5:00` remain (`autoShowTimerAtFiveMin: true`), time-up modal auto-continues after `10s`.
   - `ctwGapStyle: "boxes"` (toggleable to `"underscores"` in one place).
   - `showReviewButtonInReading: true` (`Review` button placed left of `Back` in header).
   - `showOptionLetters: false` (options omit `A`/`B`/`C`/`D` prefixes on screen while `1–4` shortcuts remain active).
   - `allowBackInBas: true` (within the 10-item Build a Sentence block).
   - Split pane ratios: Reading Academic Passage `55/45`, Daily Life `50/50`, Write an Email `45/55`, Academic Discussion `50/50`.
   - Interview audio cue `440 Hz` for `150 ms`; response label `"Response Time"`; sub-bar timer shows response countdown during recording and stays blank during reading.
2. **Exam Shell Isolation:**
   - Active mock exam routes (`/mock/[sessionId]`, excluding `/report`) suppress outer site navigation and footer via `ShellAppFrame` so Mock Mode displays only the exam shell.
   - Mock Mode enforces `.exam-light-lock` (always light theme, flat radius <= 4px, zero transitions).

## Consequences

- Any verified ETS layout adjustment requires editing only `src/ui/exam/layout_config.ts` and updating this ADR.
