import type { ScoringConfig } from "../schemas/schema_config";
import type { ReadingPath } from "../schemas/schema_session";

/**
 * Round a numeric band score to the nearest 0.5 step; exact .25/.75 ties round up.
 * Clamps the output to `[1.0, 6.0]`.
 */
export function roundToNearestHalf(value: number): number {
  const clamped = Math.min(6.0, Math.max(1.0, value));
  return Math.floor(clamped * 2 + 0.5 + 1e-9) / 2;
}

/**
 * Look up a band score in a descending threshold table `[minValue, band][]`.
 */
export function lookupBand(
  value: number,
  table: ReadonlyArray<readonly [number, number]>,
): number {
  const sorted = [...table].sort((a, b) => b[0] - a[0]);
  for (const [threshold, band] of sorted) {
    if (value >= threshold) {
      return band;
    }
  }
  const fallback = sorted[sorted.length - 1];
  return fallback ? fallback[1] : 1.0;
}

/** Compute estimated Reading section band from scored items and Stage-2 path. */
export function computeReadingBand(
  scoredCorrect: number,
  scoredTotal: number,
  path: ReadingPath,
  scoringConfig: ScoringConfig,
): number {
  const ratio = scoredTotal > 0 ? scoredCorrect / scoredTotal : 0;
  const table =
    path === "upper"
      ? scoringConfig.band_tables.reading.upper
      : scoringConfig.band_tables.reading.lower;
  return lookupBand(ratio, table);
}

/** Compute estimated Writing section band from BaS (0..10), Email (0..5), and AD (0..5). */
export function computeWritingBand(
  buildASentenceCorrect: number,
  emailRubricScore: number,
  discussionRubricScore: number,
  scoringConfig: ScoringConfig,
): number {
  const rawTotal =
    Math.max(0, buildASentenceCorrect) +
    Math.max(0, emailRubricScore) +
    Math.max(0, discussionRubricScore);
  return lookupBand(rawTotal, scoringConfig.band_tables.writing);
}

/** Compute partial Speaking band (Take an Interview only, 4 questions x 0..5 = 0..20). */
export function computeSpeakingInterviewBand(
  questionRubricScores: readonly number[],
  scoringConfig: ScoringConfig,
): number {
  const rawTotal = questionRubricScores.reduce((sum, score) => sum + Math.max(0, score), 0);
  return lookupBand(rawTotal, scoringConfig.band_tables.speaking_interview_only);
}

/** Map a single 0..5 holistic rubric score to a practice task-level band estimate. */
export function computeTaskLevelBand(rubricScore: number, scoringConfig: ScoringConfig): number {
  const clamped = Math.min(5, Math.max(0, Math.round(rubricScore)));
  const key = String(clamped) as "0" | "1" | "2" | "3" | "4" | "5";
  return scoringConfig.task_level_bands.rubric_5[key] ?? 1.0;
}

/** Input bands per section for overall aggregation. */
export interface SectionBandsInput {
  reading?: number | null;
  listening?: number | null;
  writing?: number | null;
  speaking?: number | null;
}

/** Overall estimated band report including partial-coverage labeling. */
export interface OverallBandResult {
  band: number | null;
  availableSections: Array<"reading" | "listening" | "writing" | "speaking">;
  isPartial: boolean;
  label: string;
}

/**
 * Compute overall band as the rounded-to-0.5 mean of available section bands.
 * Marks `isPartial: true` whenever fewer than all 4 TOEFL sections are present.
 */
export function computeOverallBand(
  sections: SectionBandsInput,
  scoringConfig: ScoringConfig,
): OverallBandResult {
  const entries: Array<["reading" | "listening" | "writing" | "speaking", number]> = [];
  if (typeof sections.reading === "number") entries.push(["reading", sections.reading]);
  if (typeof sections.listening === "number") entries.push(["listening", sections.listening]);
  if (typeof sections.writing === "number") entries.push(["writing", sections.writing]);
  if (typeof sections.speaking === "number") entries.push(["speaking", sections.speaking]);

  if (entries.length === 0) {
    return {
      band: null,
      availableSections: [],
      isPartial: true,
      label: scoringConfig.overall.label_when_partial,
    };
  }

  const mean = entries.reduce((sum, [, band]) => sum + band, 0) / entries.length;
  const isPartial = entries.length < 4;

  return {
    band: roundToNearestHalf(mean),
    availableSections: entries.map(([section]) => section),
    isPartial,
    label: isPartial ? scoringConfig.overall.label_when_partial : "Estimated overall band",
  };
}
