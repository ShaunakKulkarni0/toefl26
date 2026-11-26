import { NextResponse } from "next/server";
import { z } from "zod";
import { computeTagStats, selectPracticeItems } from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import {
  buildObjectiveAttemptRecords,
  getTargetPaceByType,
  handleApiError,
  listAllItems,
} from "../../_shared";

export const runtime = "nodejs";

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
    const objRecords = buildObjectiveAttemptRecords(allResponses, index);
    const tagStats = computeTagStats(objRecords, getTargetPaceByType(index));
    const weakTags = tagStats.filter((t) => t.smoothedAccuracy < 0.75).map((t) => t.tag);

    return NextResponse.json({
      items: listAllItems(index),
      strategies,
      readingWindowConfig: settings.interviewReadingWindow,
      recentlySeenIds,
      weakTags,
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
