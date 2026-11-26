import {
  aggregateErrorLog,
  buildRecommendations,
  computeConstructedTrends,
  computeTagStats,
  type ConstructedGradeRecord,
  type ErrorLogAttemptInput,
  type ObjectiveAttemptRecord,
  type PracticeRecommendation,
} from "../analytics";
import type { ReadingItem } from "../exam/exam_session";
import type { McqOptionKey } from "../schemas/schema_common";
import type { ScoringConfig } from "../schemas/schema_config";
import type { GradeResult } from "../schemas/schema_grader";
import type {
  AcademicDiscussionItem,
  BuildASentenceItem,
  InterviewItem,
  WriteEmailItem,
} from "../schemas/schema_items";
import type { ReadingPath } from "../schemas/schema_session";
import {
  computeOverallBand,
  computeReadingBand,
  computeSpeakingInterviewBand,
  computeWritingBand,
  type OverallBandResult,
} from "./scorer_bands";
import {
  partitionScoredTotals,
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  type ItemRawScoreEntry,
} from "./scorer_objective";

const DEFAULT_TARGET_PACE_MS: Readonly<Record<string, number>> = {
  complete_the_words: 120_000,
  daily_life: 90_000,
  academic_passage: 300_000,
  build_a_sentence: 45_000,
};

/** Question-level or gap-level review entry for a Reading item. */
export interface ReadingQuestionReviewDetail {
  id: string;
  isCorrect: boolean;
  chosen?: McqOptionKey | null;
  correctAnswer?: McqOptionKey;
  tags: readonly string[];
}

/** Item-level Reading review entry included in the mock report. */
export interface ReadingItemReviewEntry {
  itemId: string;
  module: "router" | "stage2";
  taskType: ReadingItem["type"];
  isUnscored: boolean;
  correct: number;
  total: number;
  timeSpentMs: number;
  tags: readonly string[];
  difficulty: number;
  details: ReadingQuestionReviewDetail[];
}

/** Input payload for `buildMockScoreReport`. */
export interface MockScoreReportInput {
  nowMs?: number;
  scoringConfig: ScoringConfig;
  targetPaceByType?: Readonly<Record<string, number>>;
  reading?: {
    routerItems: readonly ReadingItem[];
    stage2Items: readonly ReadingItem[];
    path: ReadingPath;
    unscoredItemIds?: readonly string[];
    completeTheWordsAnswers?: Readonly<Record<string, readonly (string | undefined)[]>>;
    multipleChoiceAnswers?: Readonly<
      Record<string, Readonly<Record<string, McqOptionKey | null | undefined>>>
    >;
    timingsMs?: Readonly<Record<string, number>>;
    moduleTimingsMs?: { routerMs?: number; stage2Ms?: number };
  };
  writing?: {
    buildASentence: ReadonlyArray<{
      item: BuildASentenceItem;
      placedChunks: readonly (string | null | undefined)[];
      timeSpentMs?: number;
    }>;
    email?: {
      item: WriteEmailItem;
      grade: GradeResult | null;
      responseText?: string;
      timeSpentMs?: number;
    };
    academicDiscussion?: {
      item: AcademicDiscussionItem;
      grade: GradeResult | null;
      responseText?: string;
      timeSpentMs?: number;
    };
  };
  speaking?: {
    interview: {
      item: InterviewItem;
      grades: ReadonlyArray<GradeResult | null>;
      timingsMs?: readonly number[];
    };
  };
}

/** Complete section-by-section mock score report with review and top 3 recommendations. */
export interface MockScoreReport {
  reading: {
    path: ReadingPath;
    router: {
      scoredCorrect: number;
      scoredTotal: number;
      unscoredCorrect: number;
      unscoredTotal: number;
      percentCorrect: number;
    };
    stage2: {
      scoredCorrect: number;
      scoredTotal: number;
      unscoredCorrect: number;
      unscoredTotal: number;
    };
    totals: {
      scoredCorrect: number;
      scoredTotal: number;
      unscoredCorrect: number;
      unscoredTotal: number;
    };
    band: number;
    timings: {
      routerMs: number;
      stage2Ms: number;
      totalMs: number;
      perItemMs: Record<string, number>;
    };
    questionReview: ReadingItemReviewEntry[];
  } | null;
  writing: {
    buildASentence: {
      correct: number;
      total: number;
      perItem: Array<{ itemId: string; isCorrect: boolean; timeSpentMs: number }>;
    };
    email: {
      itemId: string;
      rubricScore: number | null;
      estimatedTaskBand: number | null;
      grade: GradeResult | null;
      timeSpentMs: number;
    } | null;
    academicDiscussion: {
      itemId: string;
      rubricScore: number | null;
      estimatedTaskBand: number | null;
      grade: GradeResult | null;
      timeSpentMs: number;
    } | null;
    band: number | null;
  } | null;
  speaking: {
    interview: {
      itemId: string;
      questionScores: Array<{
        questionN: number;
        rubricScore: number | null;
        estimatedTaskBand: number | null;
        grade: GradeResult | null;
        timeSpentMs: number;
      }>;
      rawTotal: number;
      maxRawTotal: number;
    };
    band: number | null;
    isPartial: true;
  } | null;
  overall: OverallBandResult;
  recommendations: PracticeRecommendation[];
}

function countWords(text: string | undefined, grade: GradeResult | null): number {
  if (grade?.text_stats?.words !== undefined) {
    return grade.text_stats.words;
  }
  if (grade?.delivery?.words !== undefined) {
    return grade.delivery.words;
  }
  if (!text) {
    return 0;
  }
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed.split(/\s+/).length : 0;
}

function scoreReadingItem(
  item: ReadingItem,
  module: "router" | "stage2",
  unscoredSet: ReadonlySet<string>,
  ctwAnswers: Readonly<Record<string, readonly (string | undefined)[]>>,
  mcqAnswers: Readonly<Record<string, Readonly<Record<string, McqOptionKey | null | undefined>>>>,
  timeSpentMs: number,
): { entry: ItemRawScoreEntry; review: ReadingItemReviewEntry } {
  const isUnscored = unscoredSet.has(item.id);
  if (item.type === "complete_the_words") {
    const res = scoreCompleteTheWords(item, ctwAnswers[item.id] ?? []);
    const details: ReadingQuestionReviewDetail[] = res.perGapCorrect.map((ok, idx) => ({
      id: `gap-${idx}`,
      isCorrect: ok,
      tags: item.gap_tags?.[String(idx)] ?? item.tags,
    }));
    return {
      entry: { itemId: item.id, correct: res.score, total: res.maxScore },
      review: {
        itemId: item.id,
        module,
        taskType: item.type,
        isUnscored,
        correct: res.score,
        total: res.maxScore,
        timeSpentMs,
        tags: item.tags,
        difficulty: item.difficulty,
        details,
      },
    };
  }

  const chosenMap = mcqAnswers[item.id] ?? {};
  const res = scoreMultipleChoiceSet(item.questions, chosenMap);
  const details: ReadingQuestionReviewDetail[] = item.questions.map((q) => ({
    id: q.id,
    isCorrect: res.perQuestionCorrect[q.id] ?? false,
    chosen: chosenMap[q.id] ?? null,
    correctAnswer: q.answer,
    tags: q.tags ?? item.tags,
  }));
  return {
    entry: { itemId: item.id, correct: res.score, total: res.maxScore },
    review: {
      itemId: item.id,
      module,
      taskType: item.type,
      isUnscored,
      correct: res.score,
      total: res.maxScore,
      timeSpentMs,
      tags: item.tags,
      difficulty: item.difficulty,
      details,
    },
  };
}

/** Aggregate section raw scores, band conversions, review details, and top 3 recommendations. */
export function buildMockScoreReport(input: MockScoreReportInput): MockScoreReport {
  const nowMs = input.nowMs ?? Date.now();
  const objectiveRecords: ObjectiveAttemptRecord[] = [];
  const gradeRecords: ConstructedGradeRecord[] = [];
  const errorAttempts: ErrorLogAttemptInput[] = [];

  let readingReport: MockScoreReport["reading"] = null;
  if (input.reading) {
    const unscoredIds = input.reading.unscoredItemIds ?? [];
    const unscoredSet = new Set(unscoredIds);
    const ctwAnswers = input.reading.completeTheWordsAnswers ?? {};
    const mcqAnswers = input.reading.multipleChoiceAnswers ?? {};
    const timings = input.reading.timingsMs ?? {};

    const routerEntries: ItemRawScoreEntry[] = [];
    const stage2Entries: ItemRawScoreEntry[] = [];
    const questionReview: ReadingItemReviewEntry[] = [];
    const perItemMs: Record<string, number> = {};

    let routerItemSumMs = 0;
    for (const item of input.reading.routerItems) {
      const timeMs = Math.max(0, timings[item.id] ?? 0);
      perItemMs[item.id] = timeMs;
      routerItemSumMs += timeMs;
      const { entry, review } = scoreReadingItem(
        item,
        "router",
        unscoredSet,
        ctwAnswers,
        mcqAnswers,
        timeMs,
      );
      routerEntries.push(entry);
      questionReview.push(review);
      objectiveRecords.push({
        itemId: item.id,
        taskType: item.type,
        tags: item.tags,
        difficulty: item.difficulty,
        isCorrect: entry.correct === entry.total && entry.total > 0,
        correctCount: entry.correct,
        totalCount: entry.total,
        timeSpentMs: timeMs,
        timestampMs: nowMs,
      });
    }

    let stage2ItemSumMs = 0;
    for (const item of input.reading.stage2Items) {
      const timeMs = Math.max(0, timings[item.id] ?? 0);
      perItemMs[item.id] = timeMs;
      stage2ItemSumMs += timeMs;
      const { entry, review } = scoreReadingItem(
        item,
        "stage2",
        unscoredSet,
        ctwAnswers,
        mcqAnswers,
        timeMs,
      );
      stage2Entries.push(entry);
      questionReview.push(review);
      objectiveRecords.push({
        itemId: item.id,
        taskType: item.type,
        tags: item.tags,
        difficulty: item.difficulty,
        isCorrect: entry.correct === entry.total && entry.total > 0,
        correctCount: entry.correct,
        totalCount: entry.total,
        timeSpentMs: timeMs,
        timestampMs: nowMs,
      });
    }

    const routerPartition = partitionScoredTotals(routerEntries, unscoredIds);
    const stage2Partition = partitionScoredTotals(stage2Entries, unscoredIds);
    const totalPartition = partitionScoredTotals(
      [...routerEntries, ...stage2Entries],
      unscoredIds,
    );
    const routerPct =
      routerPartition.scoredTotal > 0
        ? routerPartition.scoredCorrect / routerPartition.scoredTotal
        : 0;
    const band = computeReadingBand(
      totalPartition.scoredCorrect,
      totalPartition.scoredTotal,
      input.reading.path,
      input.scoringConfig,
    );

    const routerMs = input.reading.moduleTimingsMs?.routerMs ?? routerItemSumMs;
    const stage2Ms = input.reading.moduleTimingsMs?.stage2Ms ?? stage2ItemSumMs;

    readingReport = {
      path: input.reading.path,
      router: { ...routerPartition, percentCorrect: routerPct },
      stage2: stage2Partition,
      totals: totalPartition,
      band,
      timings: {
        routerMs,
        stage2Ms,
        totalMs: routerMs + stage2Ms,
        perItemMs,
      },
      questionReview,
    };
  }

  let writingReport: MockScoreReport["writing"] = null;
  if (input.writing) {
    const basResults = input.writing.buildASentence.map((entry) => {
      const score = scoreBuildASentence(entry.item, entry.placedChunks);
      const isCorrect = score === 1;
      const timeSpentMs = Math.max(0, entry.timeSpentMs ?? 0);
      objectiveRecords.push({
        itemId: entry.item.id,
        taskType: "build_a_sentence",
        tags: entry.item.tags,
        difficulty: entry.item.difficulty,
        isCorrect,
        timeSpentMs,
        timestampMs: nowMs,
      });
      return { itemId: entry.item.id, isCorrect, timeSpentMs };
    });

    const basCorrect = basResults.filter((r) => r.isCorrect).length;
    const emailInput = input.writing.email;
    const adInput = input.writing.academicDiscussion;

    if (emailInput?.grade) {
      gradeRecords.push({
        attemptId: `mock-email-${emailInput.item.id}`,
        itemId: emailInput.item.id,
        taskType: "write_email",
        timestampMs: nowMs,
        rubricScore: emailInput.grade.rubric_score,
        estimatedTaskBand: emailInput.grade.estimated_task_band,
        dimensionScores: emailInput.grade.dimension_scores,
        wordCount: countWords(emailInput.responseText, emailInput.grade),
      });
      errorAttempts.push({
        attemptId: `mock-email-${emailInput.item.id}`,
        itemId: emailInput.item.id,
        taskType: "write_email",
        timestampMs: nowMs,
        wordCount: countWords(emailInput.responseText, emailInput.grade),
        errors: emailInput.grade.errors,
      });
    }

    if (adInput?.grade) {
      gradeRecords.push({
        attemptId: `mock-ad-${adInput.item.id}`,
        itemId: adInput.item.id,
        taskType: "academic_discussion",
        timestampMs: nowMs,
        rubricScore: adInput.grade.rubric_score,
        estimatedTaskBand: adInput.grade.estimated_task_band,
        dimensionScores: adInput.grade.dimension_scores,
        wordCount: countWords(adInput.responseText, adInput.grade),
      });
      errorAttempts.push({
        attemptId: `mock-ad-${adInput.item.id}`,
        itemId: adInput.item.id,
        taskType: "academic_discussion",
        timestampMs: nowMs,
        wordCount: countWords(adInput.responseText, adInput.grade),
        errors: adInput.grade.errors,
      });
    }

    const emailScore = emailInput?.grade?.rubric_score ?? null;
    const adScore = adInput?.grade?.rubric_score ?? null;
    const writingBand =
      emailScore !== null && adScore !== null
        ? computeWritingBand(basCorrect, emailScore, adScore, input.scoringConfig)
        : null;

    writingReport = {
      buildASentence: {
        correct: basCorrect,
        total: basResults.length,
        perItem: basResults,
      },
      email: emailInput
        ? {
            itemId: emailInput.item.id,
            rubricScore: emailScore,
            estimatedTaskBand: emailInput.grade?.estimated_task_band ?? null,
            grade: emailInput.grade,
            timeSpentMs: Math.max(0, emailInput.timeSpentMs ?? 0),
          }
        : null,
      academicDiscussion: adInput
        ? {
            itemId: adInput.item.id,
            rubricScore: adScore,
            estimatedTaskBand: adInput.grade?.estimated_task_band ?? null,
            grade: adInput.grade,
            timeSpentMs: Math.max(0, adInput.timeSpentMs ?? 0),
          }
        : null,
      band: writingBand,
    };
  }

  let speakingReport: MockScoreReport["speaking"] = null;
  if (input.speaking) {
    const { item, grades, timingsMs } = input.speaking.interview;
    const questionScores = item.questions.map((question, index) => {
      const grade = grades[index] ?? null;
      const timeSpentMs = Math.max(0, timingsMs?.[index] ?? 0);
      if (grade) {
        gradeRecords.push({
          attemptId: `mock-int-${item.id}-q${question.n}`,
          itemId: item.id,
          taskType: "interview",
          timestampMs: nowMs + index,
          rubricScore: grade.rubric_score,
          estimatedTaskBand: grade.estimated_task_band,
          dimensionScores: grade.dimension_scores,
          wordCount: grade.delivery?.words,
        });
        errorAttempts.push({
          attemptId: `mock-int-${item.id}-q${question.n}`,
          itemId: item.id,
          taskType: "interview",
          timestampMs: nowMs + index,
          wordCount: grade.delivery?.words ?? 0,
          errors: grade.errors,
        });
      }
      return {
        questionN: question.n,
        rubricScore: grade?.rubric_score ?? null,
        estimatedTaskBand: grade?.estimated_task_band ?? null,
        grade,
        timeSpentMs,
      };
    });

    const numericScores = questionScores
      .map((q) => q.rubricScore)
      .filter((s): s is number => s !== null);
    const rawTotal = numericScores.reduce((sum, s) => sum + s, 0);
    const speakingBand =
      numericScores.length > 0
        ? computeSpeakingInterviewBand(numericScores, input.scoringConfig)
        : null;

    speakingReport = {
      interview: {
        itemId: item.id,
        questionScores,
        rawTotal,
        maxRawTotal: item.questions.length * 5,
      },
      band: speakingBand,
      isPartial: true,
    };
  }

  const overall = computeOverallBand(
    {
      reading: readingReport?.band ?? null,
      writing: writingReport?.band ?? null,
      speaking: speakingReport?.band ?? null,
    },
    input.scoringConfig,
  );

  const tagStats = computeTagStats(
    objectiveRecords,
    input.targetPaceByType ?? DEFAULT_TARGET_PACE_MS,
  );
  const errorRows = aggregateErrorLog(errorAttempts);
  const constructedTrends = computeConstructedTrends(gradeRecords);
  const recommendations = buildRecommendations(tagStats, errorRows, constructedTrends);

  return {
    reading: readingReport,
    writing: writingReport,
    speaking: speakingReport,
    overall,
    recommendations,
  };
}
