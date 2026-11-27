import type { BuildASentenceItem, CompleteTheWordsItem } from "../schemas/schema_items";
import type { McqOptionKey, McqQuestion } from "../schemas/schema_common";
import { parseCtwText } from "../content/content_autogap";

/** Detailed scoring breakdown for a Complete the Words passage. */
export interface CtwScoreResult {
  score: number;
  maxScore: number;
  perGapCorrect: boolean[];
}

/** Detailed scoring breakdown for an MCQ question set (RDL or RAP). */
export interface McqScoreResult {
  score: number;
  maxScore: number;
  perQuestionCorrect: Record<string, boolean>;
}

/**
 * Score a Complete the Words item.
 * Each gap yields 1 point iff `visible + userSuffix` matches the target or an alternate
 * (case-insensitive, trimmed). Zero partial credit.
 */
export function scoreCompleteTheWords(
  item: CompleteTheWordsItem,
  userSuffixes: readonly (string | undefined)[],
): CtwScoreResult {
  const { gaps } = parseCtwText(item.text);
  const perGapCorrect = gaps.map((gap, index) => {
    const rawSuffix = userSuffixes[index] ?? "";
    const reconstructed = (gap.visible + rawSuffix.trim()).toLowerCase();
    return gap.acceptedAnswers.some((accepted) => accepted.toLowerCase() === reconstructed);
  });
  const score = perGapCorrect.filter(Boolean).length;
  return {
    score,
    maxScore: gaps.length,
    perGapCorrect,
  };
}

/**
 * Score a set of multiple-choice questions (Read in Daily Life or Academic Passage).
 * Supports excluding specific question/item scores when handled at the module level.
 */
export function scoreMultipleChoiceSet(
  questions: readonly McqQuestion[],
  userAnswers: Readonly<Record<string, McqOptionKey | null | undefined>>,
): McqScoreResult {
  const perQuestionCorrect: Record<string, boolean> = {};
  let score = 0;

  for (const question of questions) {
    const chosen = userAnswers[question.id] ?? null;
    const isCorrect = chosen !== null && chosen === question.answer;
    perQuestionCorrect[question.id] = isCorrect;
    if (isCorrect) {
      score += 1;
    }
  }

  return {
    score,
    maxScore: questions.length,
    perQuestionCorrect,
  };
}

function normalizeChunkSequence(chunks: readonly string[]): string[] {
  return chunks.map((chunk) => chunk.trim().toLowerCase());
}

function sequencesEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((val, idx) => val === b[idx]);
}

/**
 * Score a Build a Sentence item.
 * Awards 1 point iff the placed chunk sequence matches `answer` or any `alternate_answers`
 * (case-insensitive to accommodate UI auto-capitalisation of the first slot); otherwise 0.
 */
export function scoreBuildASentence(
  item: BuildASentenceItem,
  placedChunks: readonly (string | null | undefined)[],
): number {
  if (placedChunks.some((chunk) => typeof chunk !== "string" || chunk.trim().length === 0)) {
    return 0;
  }

  const normalizedUser = normalizeChunkSequence(placedChunks as string[]);
  const candidates = [item.answer, ...item.alternate_answers];

  if (placedChunks.length === item.answer.length) {
    const matched = candidates.some((candidate) =>
      sequencesEqual(normalizedUser, normalizeChunkSequence(candidate)),
    );
    return matched ? 1 : 0;
  }

  // Backward-compatible fallback for historical DB responses saved with legacy multi-word chunks.
  const hasMultiWordLegacyChunk =
    placedChunks.length > 0 && placedChunks.some((chunk) => /\s/.test((chunk ?? "").trim()));
  if (!hasMultiWordLegacyChunk) {
    return 0;
  }

  const normalizeLegacyText = (seq: readonly string[]) =>
    normalizeChunkSequence(seq).join(" ").replace(/,/g, "").replace(/\s+/g, " ").trim();
  const joinedUser = normalizeLegacyText(placedChunks as string[]);
  const legacyMatched = candidates.some(
    (candidate) => normalizeLegacyText(candidate) === joinedUser,
  );
  return legacyMatched ? 1 : 0;
}

/** Partition item results into scored and unscored totals (for pretest `unscored` mock items). */
export interface ItemRawScoreEntry {
  itemId: string;
  correct: number;
  total: number;
}

/** Aggregate scored vs unscored totals across a Reading module or section. */
export function partitionScoredTotals(
  entries: readonly ItemRawScoreEntry[],
  unscoredItemIds: readonly string[],
): {
  scoredCorrect: number;
  scoredTotal: number;
  unscoredCorrect: number;
  unscoredTotal: number;
} {
  const unscoredSet = new Set(unscoredItemIds);
  let scoredCorrect = 0;
  let scoredTotal = 0;
  let unscoredCorrect = 0;
  let unscoredTotal = 0;

  for (const entry of entries) {
    if (unscoredSet.has(entry.itemId)) {
      unscoredCorrect += entry.correct;
      unscoredTotal += entry.total;
    } else {
      scoredCorrect += entry.correct;
      scoredTotal += entry.total;
    }
  }

  return { scoredCorrect, scoredTotal, unscoredCorrect, unscoredTotal };
}
