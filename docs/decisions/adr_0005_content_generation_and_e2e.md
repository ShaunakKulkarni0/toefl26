# ADR 0005: Content Scale-Up, Draft Generation Workflow, and E2E Verification

## Status

Accepted (Milestones M7 and M8)

## Context

`BUILD.md` §14.2 specifies an original validated content bank of at least 126 items across all 7 in-scope TOEFL iBT 2026 task types (`>= 40%` at difficulty 4–5), plus LLM prompt templates in `docs/content-generation/`, an optional in-app draft generator + review workflow, accessibility hardening, performance validation, and a Playwright E2E suite running under `GRADER_MODE=fake`.

## Decisions

1. **Draft Isolation in `content/drafts/`**
   - `loadRawContentBankFromDisk()` scans both `content/items/` and `content/drafts/`.
   - Generated drafts always carry `source: llm_generated` and `reviewed: false`, keeping them excluded from Mock Test mode (`assembleAutoMock` and fixed mock validators reject `reviewed: false`) while usable in Practice Mode when "Include unreviewed AI drafts" is toggled on.
   - `approveDraftItem()` promotes a validated draft to `content/items/<TASK_TYPE_SUBDIR[type]>/<id>.yaml` with `reviewed: true` and removes the file from `content/drafts/`.

2. **Dual Offline/Gemini Draft Generator (`src/server/content/content_generator.ts`)**
   - In `GRADER_MODE=gemini` with `GEMINI_API_KEY`, generation invokes `@google/genai` using `docs/content-generation/<taskType>.md`.
   - When `GRADER_MODE=fake` (or offline), `buildOfflineDraftObject()` creates a schema-valid, deterministic starter item so UI/CI workflows remain testable with zero external API calls.

3. **E2E Harness & Accessibility Baseline**
   - `ShellAppFrame` adds a keyboard-focusable `"Skip to main content"` link targeting `<main id="main-content" tabIndex={-1}>` and exposes `Content` (`/content-health`) in top-level navigation.
   - Playwright runs sequentially against production `next start -p 3100` with `GRADER_MODE=fake`, isolated temp `DATA_DIR`, and fake media stream Chromium flags (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`).

## Performance Notes

- Validating and indexing the 126-item / 3-mock YAML seed bank completes in sub-second cold time on local Node 20 without external network calls.
