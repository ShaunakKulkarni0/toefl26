import type { ScoringConfig } from "../schemas/schema_config";
import type { GradeResult } from "../schemas/schema_grader";
import { computeTaskLevelBand } from "../scoring/scorer_bands";

/** Context needed for server/core post-validation of an AI `GradeResult`. */
export interface PostProcessContext {
  taskType: "write_email" | "academic_discussion" | "interview";
  responseText: string;
  scoringConfig: ScoringConfig;
  durationMs?: number;
  silenceRatio?: number;
  transcriptOnly?: boolean;
  includeModelAnswer?: boolean;
}

/** Deterministic word and sentence counts for constructed written responses. */
export function countResponseTextStats(text: string): { words: number; sentences: number } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { words: 0, sentences: 0 };
  }
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const sentenceParts = trimmed
    .split(/[.!?]+(?:\s+|$)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const sentences = Math.max(1, sentenceParts.length);
  return { words, sentences };
}

function normalizeForQuoteMatch(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampDimensionScores(
  scores: GradeResult["dimension_scores"],
  transcriptOnly: boolean | undefined,
  taskType: PostProcessContext["taskType"],
): GradeResult["dimension_scores"] {
  const clamped: GradeResult["dimension_scores"] = {};
  for (const [key, val] of Object.entries(scores)) {
    if (typeof val === "number" && Number.isFinite(val)) {
      (clamped as Record<string, number | null | undefined>)[key] =
        Math.round(clamp(val, 0, 5) * 10) / 10;
    } else if (val === null && key === "pronunciation_intelligibility") {
      clamped.pronunciation_intelligibility = null;
    }
  }
  if (taskType === "interview" && transcriptOnly) {
    clamped.pronunciation_intelligibility = null;
  }
  return clamped;
}

function countSpokenWords(transcript: string): number {
  const withoutPauseMarkers = transcript.replace(/\[pause[^\]]*\]/gi, " ").trim();
  if (!withoutPauseMarkers) {
    return 0;
  }
  return withoutPauseMarkers.split(/\s+/).filter(Boolean).length;
}

function buildSilenceZeroResult(scoringConfig: ScoringConfig): GradeResult {
  return {
    rubric_score: 0,
    estimated_task_band: computeTaskLevelBand(0, scoringConfig),
    confidence: "high",
    borderline: null,
    dimension_scores: {
      task_fulfilment: 0,
      elaboration: 0,
      coherence: 0,
      grammar_accuracy: 0,
      vocabulary_range_precision: 0,
      fluency_pace: 0,
      pronunciation_intelligibility: 0,
    },
    task_checklist: [
      {
        requirement: "Provide an audible spoken response to the interview question.",
        met: "no",
        evidence: "No speech detected in recording.",
      },
    ],
    errors: [],
    strengths: [],
    priorities: ["Speak clearly into your microphone and retry the recording."],
    model_answer: null,
    delivery: {
      transcript: "",
      words: 0,
      words_per_minute: 0,
      filler_count: 0,
      long_pauses: 0,
      pronunciation_notes: ["No speech detected in recording."],
    },
    rater_notes: "No speech detected in recording.",
  };
}

/**
 * Enforce all §8.4 server-side post-validations on a `GradeResult`:
 * - Short-circuit to deterministic score 0 when `silenceRatio > 0.8`.
 * - Clamp `rubric_score` (`0..5` int) and `dimension_scores` (`0..5`).
 * - Filter `errors[]` so every `quote` is a whitespace-normalized case-insensitive
 *   substring of the learner's response/transcript.
 * - Overwrite `text_stats` in code for `write_email` and `academic_discussion`.
 * - Overwrite `delivery.words` and `delivery.words_per_minute` from transcript + `durationMs`
 *   for `interview`, and set `pronunciation_intelligibility: null` if `transcriptOnly`.
 * - Compute `estimated_task_band` from `rubric_score` via `computeTaskLevelBand`.
 */
export function postProcessGradeResult(raw: GradeResult, ctx: PostProcessContext): GradeResult {
  if (ctx.silenceRatio !== undefined && ctx.silenceRatio > 0.8) {
    return buildSilenceZeroResult(ctx.scoringConfig);
  }

  let rubricScore = Math.round(clamp(raw.rubric_score, 0, 5));
  if (
    ctx.taskType === "academic_discussion" &&
    raw.contribution_check?.novelty === "repeats_classmate" &&
    rubricScore > 3
  ) {
    rubricScore = 3;
  }

  const dimensionScores = clampDimensionScores(
    raw.dimension_scores,
    ctx.transcriptOnly,
    ctx.taskType,
  );

  const referenceText =
    ctx.taskType === "interview"
      ? raw.delivery?.transcript && raw.delivery.transcript.trim().length > 0
        ? raw.delivery.transcript
        : ctx.responseText
      : ctx.responseText;
  const normalizedRef = normalizeForQuoteMatch(referenceText);

  const validatedErrors = raw.errors.filter((err) => {
    const normalizedQuote = normalizeForQuoteMatch(err.quote);
    return normalizedQuote.length > 0 && normalizedRef.includes(normalizedQuote);
  });

  const strengths = raw.strengths.filter((s) => s.trim().length > 0).slice(0, 3);
  const rawPriorities = raw.priorities.filter((p) => p.trim().length > 0).slice(0, 3);
  const priorities =
    rawPriorities.length > 0
      ? rawPriorities
      : ["Develop ideas with more specific supporting detail and accurate phrasing."];

  const borderline = raw.borderline
    ? {
        lower: Math.round(clamp(raw.borderline.lower, 0, 5)),
        upper: Math.round(clamp(raw.borderline.upper, 0, 5)),
      }
    : null;

  const result: GradeResult = {
    ...raw,
    rubric_score: rubricScore,
    estimated_task_band: computeTaskLevelBand(rubricScore, ctx.scoringConfig),
    borderline,
    dimension_scores: dimensionScores,
    errors: validatedErrors,
    strengths,
    priorities,
    model_answer: ctx.includeModelAnswer === false ? null : raw.model_answer,
  };

  if (ctx.taskType === "write_email" || ctx.taskType === "academic_discussion") {
    result.text_stats = countResponseTextStats(ctx.responseText);
    delete result.delivery;
  } else {
    const transcript = raw.delivery?.transcript ?? ctx.responseText;
    const words = countSpokenWords(transcript);
    const durationMinutes =
      ctx.durationMs !== undefined && ctx.durationMs > 0 ? ctx.durationMs / 60_000 : 0;
    const wordsPerMinute =
      durationMinutes > 0 ? Math.round((words / durationMinutes) * 10) / 10 : 0;

    const existingNotes = raw.delivery?.pronunciation_notes ?? [];
    const pronunciationNotes =
      ctx.transcriptOnly && existingNotes.length === 0
        ? ["Graded from transcript only; pronunciation could not be assessed."]
        : existingNotes;

    result.delivery = {
      transcript,
      words,
      words_per_minute: wordsPerMinute,
      filler_count: Math.max(0, Math.round(raw.delivery?.filler_count ?? 0)),
      long_pauses: Math.max(0, Math.round(raw.delivery?.long_pauses ?? 0)),
      pronunciation_notes: pronunciationNotes,
    };
    delete result.text_stats;
  }

  return result;
}
