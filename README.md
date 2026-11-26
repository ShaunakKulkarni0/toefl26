# TOEFL26 Trainer

A local-first preparation application for the **2026 TOEFL iBT** format (**Reading**, **Writing**, and **Take an Interview Speaking**), built with Next.js 15 App Router, TypeScript, Zod, YAML content banks, SQLite (`better-sqlite3` + Drizzle ORM), Recharts analytics, and Google Gemini grading (`@google/genai`).

> Not affiliated with or endorsed by ETS. TOEFL and TOEFL iBT are registered trademarks of ETS. All scores are estimates.

---

## Scope

- **Reading** (two-stage adaptive): Complete the Words (`15` passages), Read in Daily Life (`21` items across `short`, `long`, and `text_chain` across 13 genres), Read an Academic Passage (`12` passages).
- **Writing** (linear): Build a Sentence (`50` items covering all 17 grammar targets), Write an Email (`10` prompts), Write for an Academic Discussion (`10` prompts).
- **Speaking** (partial): Take an Interview (`8` 4-question sets, text-presented with reading window, audio beep, and browser mic recording).
- **Seed Bank**: **126** validated original items (`>= 40%` at difficulty 4–5), **2** disjoint fixed mocks (`mock-01`, `mock-02`), **1** auto-assembled mock (`auto-standard`), and **18** calibration anchors.
- **Excluded in v1:** Listening section and Listen and Repeat speaking task.

---

## Setup & Running Locally

### Prerequisites

- Node.js `>= 20`
- npm `>= 10`

### Installation

```bash
npm install
cp .env.example .env
```

Configure `.env`:

- **Offline / deterministic testing (default):** leave `GRADER_MODE=fake`.
- **Live AI grading & Gemini draft generation:** set `GEMINI_API_KEY=<your-key>` and `GRADER_MODE=gemini`.

Start the app (runs content validation pre-start check):

```bash
npm run dev
```

Open `http://localhost:3000`.

---

## Adding Content by Hand

1. Scaffold a new item with the next unused ID:

```bash
npm run content:new -- --type build_a_sentence --difficulty 3
```

2. For **Complete the Words**, generate candidate C-test `[[word]]` gaps from plain text:

```bash
npm run content:autogap -- path/to/paragraph.txt
```

3. Edit the generated YAML under `content/items/<section>/<task>/`, then validate schemas, word counts, answer balance, and near-duplicates:

```bash
npm run content:validate
```

4. View bank coverage and validation diagnostics in the app at `/content-health`.

---

## Adding Fixed & Auto Mocks

- **Fixed Mock:** create a new YAML file under `content/mocks/<id>.yaml` referencing existing `reviewed: true` item IDs matching `config/blueprint.yaml`. Restart or refresh `/mock`—new valid mocks appear automatically with zero code changes.
- **Auto Mock:** run the CLI assembler to freeze a seeded run to disk:

```bash
npm run mock:assemble -- --blueprint default --seed 42 --out content/mocks/auto-042.yaml
```

---

## Generating Content with an LLM

### Copy-Paste External LLM Workflow

Prompt templates for all 7 task types live in [`docs/content-generation/`](docs/content-generation/README.md). Each template includes the JSON Schema reference, CEFR/difficulty rubric, task constraints, an example item, and a self-check list.

Save LLM output into `content/drafts/<id>.yaml` with `source: llm_generated` and `reviewed: false`, validate with `npm run content:validate`, and test in Practice Mode by enabling **Include unreviewed AI drafts**.

### In-App Draft Generator & Review Queue

Visit **`/content-health`** (also linked from the Practice Hub header as **Content & Drafts**):

1. Choose a task type, difficulty (`1–5`), and optional topic subject.
2. Click **Generate Draft** (`POST /api/content/drafts`).
3. Edit the raw YAML inline if needed (**Save YAML**), **Approve to Bank** (promotes into `content/items/...` with `reviewed: true`), or **Reject** to delete the draft.

---

## Calibrating the Grader

Anchor responses (scores `1–5`) live under `content/anchors/{write_email,academic_discussion,interview}/`. Measure grader agreement (`exact`, `within-1`, QWK, systematic bias, quote verification) and save a report to `docs/grading-calibration.md`:

```bash
npm run grader:calibrate
```

See [docs/grading.md](docs/grading.md) for rubric details, caching, double-check mode, and prompt versioning.

---

## Commands & Verification

| Command                    | Purpose                                                    |
| -------------------------- | ---------------------------------------------------------- |
| `npm run dev`              | Validate content bank and start development server         |
| `npm run build`            | Production Next.js build                                   |
| `npm run start`            | Serve production build                                     |
| `npm run typecheck`        | Run TypeScript (`tsc --noEmit`)                            |
| `npm run lint`             | Run ESLint                                                 |
| `npm run format:check`     | Check Prettier formatting (99-char line width)             |
| `npm test`                 | Run Vitest unit and integration suites                     |
| `npm run test:e2e`         | Run Playwright E2E suite under `GRADER_MODE=fake`          |
| `npm run content:validate` | Validate configs, 126+ items, mocks, balance, and coverage |
| `npm run schemas:export`   | Regenerate JSON Schemas in `schemas/` from Zod             |
| `npm run grader:calibrate` | Run calibration benchmark against anchor responses         |

---

## Known Limitations (v1)

- Listening and Listen-and-Repeat are not implemented; Speaking and Overall mock bands are **partial estimates**.
- Take an Interview prompts are text-presented with a timed reading window rather than TTS/audio playback; browser recording relies on `MediaRecorder` support.
- Raw-to-band conversion tables (`config/scoring.yaml`) are configurable approximations, not official ETS equating tables.
- Practice & Mock modes use SQLite stored locally at `./data/toefl26.db` (configurable via `DATA_DIR`).
