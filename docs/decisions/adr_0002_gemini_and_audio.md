# ADR-0002: Gemini Model Selection and Audio Pipeline Constraints

- **Status:** Accepted
- **Date:** 2026-11-26

## Context

`BUILD.md` §1.4 and §3.1 require:

- No TTS or synthetic spoken audio generation in v1.
- Speaking ("Take an Interview") accepts learner microphone recordings, uploads them to the server, and sends audio to Google Gemini for verbatim transcription and rubric grading alongside structured JSON output.
- Model IDs must come from environment configuration (`GEMINI_MODEL`) and never be hardcoded in application logic.

## Decision

1. **Default model:** `.env.example` specifies `GEMINI_MODEL=gemini-2.5-pro` as the default model because it is a generally available Gemini model supporting native audio input alongside structured JSON output (`responseSchema`). `gemini-2.5-flash` may be configured via `GEMINI_MODEL` when lower latency or cost is preferred.
2. **Offline / test mode:** `GRADER_MODE=fake` selects a deterministic `FakeGrader` adapter implementing the `Grader` port so unit, integration, and E2E tests run without an API key.
3. **Reserved schema field:** Interview items in `src/core/schemas/schema_items.ts` permit `audio?: null` (must be `null` or omitted in v1, enforced by validation) so pre-recorded interviewer audio can be added in a future release without schema migration.
4. **Audio format fallback:** Client recording uses `MediaRecorder` (`audio/webm;codecs=opus` with browser-supported fallback). Server-side transcoding via `ffmpeg` is reserved for M4 if a configured model rejects a browser container format.

## Consequences

- Model upgrades require only changing `GEMINI_MODEL` and re-running `npm run grader:calibrate`.
- Zero ETS or synthetic TTS audio is generated or distributed in v1.
