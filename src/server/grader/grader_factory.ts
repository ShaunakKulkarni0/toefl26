import { FakeGrader, type Grader } from "../../core/grading";
import type { GraderConfig, ScoringConfig } from "../../core/schemas/schema_config";
import type { AnchorItem } from "../../core/schemas/schema_grader";
import { GeminiGrader } from "./grader_gemini";

/** Current runtime grader mode and model diagnostics (never exposes API keys). */
export interface GraderModeStatus {
  mode: "gemini" | "fake";
  model: string;
  hasApiKey: boolean;
}

/**
 * Inspect `GRADER_MODE`, `GEMINI_API_KEY`, and `GEMINI_MODEL` without revealing secrets.
 */
export function getGraderModeStatus(): GraderModeStatus {
  const hasApiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const rawMode = (process.env.GRADER_MODE ?? "").trim().toLowerCase();
  const explicitlyFake = rawMode === "fake";
  const requestedGemini = rawMode === "" || rawMode === "gemini" || rawMode === "live";
  const mode: "gemini" | "fake" =
    !explicitlyFake && requestedGemini && hasApiKey ? "gemini" : "fake";
  const model = mode === "gemini" ? (process.env.GEMINI_MODEL?.trim() ?? "") : "fake-grader-v1";
  return { mode, model, hasApiKey };
}

/**
 * Create the active server `Grader` instance (`GeminiGrader` when `GRADER_MODE=gemini`
 * and `GEMINI_API_KEY` is configured; otherwise deterministic `FakeGrader`).
 */
export function createGrader(
  graderConfig: GraderConfig,
  scoringConfig: ScoringConfig,
  anchors?: AnchorItem[],
): Grader {
  const status = getGraderModeStatus();
  if (status.mode === "gemini") {
    return new GeminiGrader(graderConfig, scoringConfig, { anchors });
  }
  return new FakeGrader(graderConfig, scoringConfig);
}
