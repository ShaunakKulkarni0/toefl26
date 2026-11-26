# TOEFL26 Trainer

A local-first preparation application for the **2026 TOEFL iBT** format (Reading, Writing, and Take an Interview Speaking), built with Next.js App Router, TypeScript, Zod, YAML content banks, SQLite (Drizzle ORM), and Google Gemini grading.

> Not affiliated with or endorsed by ETS. TOEFL and TOEFL iBT are registered trademarks of ETS. All scores are estimates.

## Scope

- **Reading** (two-stage adaptive): Complete the Words, Read in Daily Life (`short`, `long`, `text_chain`), Read an Academic Passage.
- **Writing** (linear): Build a Sentence, Write an Email, Write for an Academic Discussion.
- **Speaking** (partial): Take an Interview (4 questions, text-presented in v1 with microphone recording).
- **Excluded in v1:** Listening section and Listen and Repeat speaking task.

## Prerequisites

- Node.js `>= 20`
- npm `>= 10`

## Setup

```bash
npm install
cp .env.example .env
```

Set `GEMINI_API_KEY` and `GRADER_MODE=gemini` in `.env` for live AI grading, or keep `GRADER_MODE=fake` for offline/deterministic grading.

## Commands

| Command                                                                                    | Purpose                                                                  |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `npm run dev`                                                                              | Validate content bank and start the Next.js dev server                   |
| `npm run build`                                                                            | Build the production Next.js app                                         |
| `npm run typecheck`                                                                        | Run TypeScript type checking (`tsc --noEmit`)                            |
| `npm run lint`                                                                             | Run ESLint                                                               |
| `npm run format:check`                                                                     | Verify Prettier formatting (99-char line width)                          |
| `npm test`                                                                                 | Run Vitest unit and integration tests                                    |
| `npm run content:validate`                                                                 | Validate all YAML configs, items, and mocks with `file:line` diagnostics |
| `npm run schemas:export`                                                                   | Regenerate JSON Schemas in `schemas/` from Zod schemas                   |
| `npm run content:autogap -- <file>`                                                        | Propose Complete-the-Words C-test gaps from a plain-text file            |
| `npm run content:new -- --type <taskType> [--difficulty 3]`                                | Scaffold a new YAML item file with the next available ID                 |
| `npm run mock:assemble -- --blueprint default --seed 42 --out content/mocks/auto-042.yaml` | Materialize an auto-assembled mock to a fixed YAML file                  |
| `npm run grader:calibrate`                                                                 | Run grader calibration against anchor responses (Milestone M4)           |

## Repository Layout

- `config/` — Blueprint, scoring tables, difficulty rubric, and grader parameters (`*.yaml`)
- `content/items/` — Original TOEFL26 practice items in YAML
- `content/mocks/` — Fixed and auto-assembled mock definitions (`*.yaml`)
- `content/strategies/` — Editable Markdown strategy tips per task type
- `schemas/` — Generated JSON Schema definitions for LLM and editor authoring
- `src/core/` — Framework-free domain logic (schemas, YAML validation, scoring, routing, assembly, timers)
- `src/server/` — Server adapters (database, Gemini grader, audio storage)
- `src/app/` — Next.js App Router UI shell and routes
- `scripts/` — CLI utilities for content validation, schema export, and item scaffolding
- `docs/decisions/` — Architecture Decision Records (ADRs)
- `tests/` — Unit, integration, and E2E test suites

## Known Limitations (v1)

- Listening and Listen-and-Repeat are not implemented; Speaking and Overall bands are partial estimates.
- Interview prompts are displayed as text with a timed reading window rather than synthesized audio.
- All raw-to-band conversions are configurable approximations (`config/scoring.yaml`), not official ETS score tables.
