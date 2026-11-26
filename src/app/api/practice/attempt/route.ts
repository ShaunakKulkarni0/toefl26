import { NextResponse } from "next/server";
import { z } from "zod";
import {
  hashStringDeterministic,
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  type AcademicPassageItem,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type DailyLifeItem,
} from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import {
  handleApiError,
  jsonError,
  normalizeBasChunks,
  normalizeCtwAnswers,
  normalizeMcqAnswers,
  requireConfigs,
} from "../../_shared";

export const runtime = "nodejs";

const DAY_MS = 24 * 60 * 60 * 1000;

const attemptRequestSchema = z.object({
  sessionId: z.string().min(1).optional(),
  itemId: z.string().min(1),
  taskType: z.enum(["complete_the_words", "daily_life", "academic_passage", "build_a_sentence"]),
  answer: z.unknown(),
  timeMs: z.number().int().min(0).default(0),
  changes: z.number().int().min(0).default(0),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = attemptRequestSchema.parse(await request.json());
    const repo = getRepository();
    const { index } = loadServerContent();
    const { blueprint } = requireConfigs(index);

    const item = index.itemsById.get(body.itemId);
    if (!item) {
      return jsonError(404, `Item not found: ${body.itemId}`);
    }
    if (item.type !== body.taskType) {
      return jsonError(
        400,
        `Task type mismatch for ${body.itemId}: expected ${item.type}, got ${body.taskType}`,
      );
    }

    let sessionId = body.sessionId;
    if (sessionId) {
      const existing = repo.getSession(sessionId);
      if (!existing) {
        return jsonError(404, `Session not found: ${sessionId}`);
      }
    } else {
      const created = repo.createSession({
        mode: "practice",
        blueprintSnapshotJson: JSON.stringify(blueprint),
      });
      sessionId = created.id;
    }

    let score = 0;
    let maxScore = 1;
    if (item.type === "complete_the_words") {
      const scored = scoreCompleteTheWords(
        item as CompleteTheWordsItem,
        normalizeCtwAnswers(body.answer),
      );
      score = scored.score;
      maxScore = scored.maxScore;
    } else if (item.type === "daily_life" || item.type === "academic_passage") {
      const mcItem = item as DailyLifeItem | AcademicPassageItem;
      const scored = scoreMultipleChoiceSet(mcItem.questions, normalizeMcqAnswers(body.answer));
      score = scored.score;
      maxScore = scored.maxScore;
    } else if (item.type === "build_a_sentence") {
      score = scoreBuildASentence(item as BuildASentenceItem, normalizeBasChunks(body.answer));
      maxScore = 1;
    }

    const correct = score === maxScore;
    const now = Date.now();
    const contentHash = hashStringDeterministic(JSON.stringify(item));
    const response = repo.upsertResponse({
      sessionId,
      itemId: item.id,
      itemVersion: item.version ?? 1,
      contentHash,
      taskType: item.type,
      questionId: null,
      answerJson: JSON.stringify(body.answer ?? null),
      correct,
      timeMs: body.timeMs,
      changes: body.changes,
      origin: "app",
      createdAt: now,
    });

    if (!correct) {
      repo.upsertReviewItem({
        itemId: item.id,
        taskType: item.type,
        dueAt: now + DAY_MS,
        intervalDays: 1,
        streak: 0,
        lastReviewedAt: now,
      });
    }

    return NextResponse.json({
      sessionId,
      responseId: response.id,
      score,
      maxScore,
      correct,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
