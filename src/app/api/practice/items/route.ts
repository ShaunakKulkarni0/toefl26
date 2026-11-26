import { NextResponse } from "next/server";
import { z } from "zod";
import {
  TASK_TYPES,
  computeTagStats,
  selectPracticeItems,
  type Item,
  type TaskType,
} from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import type { GradeRow, ResponseRow } from "@/server/db/db_schema";
import {
  buildObjectiveAttemptRecords,
  getTargetPaceByType,
  handleApiError,
  listAllItems,
} from "../../_shared";

export const runtime = "nodejs";

interface TaskTypeProgressEntry {
  total: number;
  solved: number;
  mastered: number;
  attempts: number;
  accuracyPct: number | null;
}

const OBJECTIVE_TYPE_SET = new Set<string>([
  "complete_the_words",
  "daily_life",
  "academic_passage",
  "build_a_sentence",
]);

function buildProgressSummary(
  allItems: readonly Item[],
  allResponses: readonly ResponseRow[],
  allGrades: readonly GradeRow[],
  dueReviewCount: number,
) {
  const latestGradeByResponse = new Map<string, GradeRow>();
  for (const grade of allGrades) {
    const prev = latestGradeByResponse.get(grade.responseId);
    if (!prev || grade.createdAt >= prev.createdAt) {
      latestGradeByResponse.set(grade.responseId, grade);
    }
  }

  const itemById = new Map<string, Item>();
  for (const item of allItems) {
    itemById.set(item.id, item);
  }

  const solvedSet = new Set<string>();
  const latestMasteryByItem = new Map<string, boolean>();
  const attemptsByType = new Map<TaskType, { total: number; correct: number }>();

  for (const type of TASK_TYPES) {
    attemptsByType.set(type, { total: 0, correct: 0 });
  }

  for (const resp of allResponses) {
    const item = itemById.get(resp.itemId);
    if (!item) {
      continue;
    }

    const bucket = attemptsByType.get(item.type);
    if (OBJECTIVE_TYPE_SET.has(item.type)) {
      solvedSet.add(item.id);
      const isCorrect = Boolean(resp.correct);
      latestMasteryByItem.set(item.id, isCorrect);
      if (bucket) {
        bucket.total += 1;
        if (isCorrect) bucket.correct += 1;
      }
    } else {
      const grade = latestGradeByResponse.get(resp.id);
      if (grade && grade.status === "succeeded") {
        solvedSet.add(item.id);
        const isMastered = (grade.rubricScore ?? 0) >= 3.5;
        latestMasteryByItem.set(item.id, isMastered);
        if (bucket) {
          bucket.total += 1;
          if (isMastered) bucket.correct += 1;
        }
      }
    }
  }

  const byTaskType = {} as Record<TaskType, TaskTypeProgressEntry>;
  for (const type of TASK_TYPES) {
    byTaskType[type] = {
      total: 0,
      solved: 0,
      mastered: 0,
      attempts: attemptsByType.get(type)?.total ?? 0,
      accuracyPct: null,
    };
  }

  let totalItems = 0;
  const solvedItemIds: string[] = [];
  const masteredItemIds: string[] = [];

  for (const item of allItems) {
    const entry = byTaskType[item.type];
    const isSolved = solvedSet.has(item.id);
    const isMastered = latestMasteryByItem.get(item.id) === true;

    if (item.reviewed) {
      totalItems += 1;
      entry.total += 1;
      if (isSolved) entry.solved += 1;
      if (isMastered) entry.mastered += 1;
    }
    if (isSolved) solvedItemIds.push(item.id);
    if (isMastered) masteredItemIds.push(item.id);
  }

  for (const type of TASK_TYPES) {
    const attemptBucket = attemptsByType.get(type);
    if (attemptBucket && attemptBucket.total > 0) {
      byTaskType[type].accuracyPct = Math.round(
        (attemptBucket.correct / attemptBucket.total) * 100,
      );
    }
  }

  const solvedCount = allItems.filter((item) => item.reviewed && solvedSet.has(item.id)).length;
  const masteredCount = allItems.filter(
    (item) => item.reviewed && latestMasteryByItem.get(item.id) === true,
  ).length;

  return {
    totalItems,
    solvedCount,
    masteredCount,
    solvedItemIds,
    masteredItemIds,
    byTaskType,
    dueReviewCount,
  };
}

const practiceItemsSchema = z.object({
  taskType: z
    .enum([
      "complete_the_words",
      "daily_life",
      "academic_passage",
      "build_a_sentence",
      "write_email",
      "academic_discussion",
      "interview",
    ])
    .optional(),
  count: z.number().int().min(1).max(30).default(5),
  difficulty: z
    .union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.enum(["mixed", "adaptive"]),
    ])
    .default("mixed"),
  adaptiveDifficulty: z.number().min(1).max(5).optional(),
  focusTag: z.string().optional(),
  topicSubject: z.string().optional(),
  includeDrafts: z.boolean().default(false),
  focusWeakTags: z.boolean().default(true),
  seed: z.number().int().optional(),
});

export async function GET(): Promise<NextResponse> {
  try {
    const repo = getRepository();
    const { index, strategies } = loadServerContent();
    const settings = repo.getSettings();
    const recentlySeenIds = repo.getRecentlySeenItemIds(14);
    const allResponses = repo.listAllResponses();
    const allGrades = repo.listAllGrades();
    const dueReviewCount = repo.listDueReviewItems().length;
    const allItems = listAllItems(index);

    const objRecords = buildObjectiveAttemptRecords(allResponses, index);
    const tagStats = computeTagStats(objRecords, getTargetPaceByType(index));
    const weakTags = tagStats.filter((t) => t.smoothedAccuracy < 0.75).map((t) => t.tag);
    const progress = buildProgressSummary(allItems, allResponses, allGrades, dueReviewCount);

    return NextResponse.json({
      items: allItems,
      strategies,
      readingWindowConfig: settings.interviewReadingWindow,
      recentlySeenIds,
      weakTags,
      progress,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = practiceItemsSchema.parse(await request.json());
    const repo = getRepository();
    const { index, strategies } = loadServerContent();
    const settings = repo.getSettings();
    const readingWindowConfig = settings.interviewReadingWindow;

    const recentIds = repo.getRecentlySeenItemIds(14);
    const allResponses = repo.listAllResponses();
    const objRecords = buildObjectiveAttemptRecords(allResponses, index);
    const tagStats = computeTagStats(objRecords, getTargetPaceByType(index));

    const weakTags = body.focusWeakTags
      ? tagStats.filter((t) => t.smoothedAccuracy < 0.75).map((t) => t.tag)
      : [];

    const items = selectPracticeItems(
      listAllItems(index),
      {
        taskType: body.taskType,
        difficulty: body.difficulty,
        adaptiveDifficulty: body.adaptiveDifficulty,
        quantity: body.count,
        focusTag: body.focusTag,
        topicSubject: body.topicSubject,
        includeDrafts: body.includeDrafts,
      },
      recentIds,
      weakTags,
      body.seed ?? Date.now(),
    );

    const strategyMarkdown = body.taskType ? (strategies[body.taskType] ?? "") : "";

    return NextResponse.json({
      items,
      strategyMarkdown,
      readingWindowConfig,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
