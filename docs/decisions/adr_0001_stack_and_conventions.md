# ADR-0001: Stack Selection and Engineering Conventions

- **Status:** Accepted
- **Date:** 2026-11-26

## Context

`BUILD.md` specifies a local-first web application ("TOEFL26 Trainer") using TypeScript, Next.js App Router, Zod, YAML content banks, SQLite via Drizzle ORM, and Google Gemini grading. `AGENTS.md` prescribes strict software engineering principles (SOLID, DRY, KISS, DDD), a category-first file naming convention (`category_specific.ext`), structured logging, 99-character line limits, and rigorous testing.

## Decision

1. **Application stack (per `BUILD.md` §3.1):**
   - Language: TypeScript with `strict: true` and `noUncheckedIndexedAccess: true`.
   - Framework: Next.js 15 (App Router) with React 19 and Tailwind CSS v4.
   - Schemas: Zod v3 (`^3.24.2`) as the single source of truth, exporting JSON Schemas via `zod-to-json-schema`.
   - YAML: `yaml` (`parseDocument` with `LineCounter`) for line-numbered validation diagnostics.
   - Persistence: SQLite via Drizzle ORM (`better-sqlite3`), with database files and audio stored under `DATA_DIR`.
   - AI: `@google/genai`, invoked exclusively from server adapters behind the `Grader` port.
   - Testing & quality: Vitest, ESLint (`eslint-config-next`), Prettier (`printWidth: 99`), and Playwright (M8).

2. **Reconciliation of `AGENTS.md` and `BUILD.md`:**
   - **Category-first file naming:** All TypeScript modules in `src/core/`, `src/server/`, `src/ui/`, `scripts/`, and ADR files in `docs/decisions/` follow `category_specific.ts(x)` (e.g., `schema_items.ts`, `content_validator.ts`, `scorer_bands.ts`, `exam_timer.ts`, `script_validate_content.ts`).
   - **Framework-reserved files:** Next.js App Router requires exact filenames (`layout.tsx`, `page.tsx`, `route.ts`, `globals.css`) under `src/app/`. Those reserved files remain thin shells delegating to category-first modules.
   - **Content YAML filenames:** Item and mock filenames follow `BUILD.md` §4.1 (`<prefix>-<4-digit>.yaml`, `mock-01.yaml`) because product/content conventions take precedence per `BUILD.md` Precedence Rule #2.
   - **Hexagonal isolation:** `src/core/` contains zero imports from React, Next.js, Drizzle, `better-sqlite3`, or `@google/genai`. Node filesystem helpers reside in `src/core/content/content_fs.ts` and are never imported from browser-safe barrels.

## Consequences

- Every domain module can be imported and tested in pure Node/browser contexts without database or framework coupling.
- Exported JSON Schemas in `schemas/` remain synchronized with Zod schemas via CI (`npm run schemas:export`).
