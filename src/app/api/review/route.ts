import { NextResponse } from "next/server";
import { z } from "zod";
import { computeNextReviewState, type ReviewState } from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import { handleApiError, jsonError } from "../_shared";

export const runtime = "nodejs";

const reviewPostSchema = z.object({
  action: z.enum(["add", "answer"]).optional(),
  itemId: z.string().min(1),
  questionId: z.string().optional(),
  taskType: z.string().min(1).optional(),
  correct: z.boolean().optional(),
  isCorrect: z.boolean().optional(),
});

function toReviewState(row: {
  streak: number;
  intervalDays: number;
  dueAt: number;
  lastReviewedAt: number | null;
}): ReviewState {
  const intervalDays: 1 | 3 | 7 = row.intervalDays === 7 ? 7 : row.intervalDays === 3 ? 3 : 1;
  return {
    streak: row.streak,
    intervalDays,
    dueAt: row.dueAt,
    lastReviewedAt: row.lastReviewedAt ?? row.dueAt,
  };
}

export async function GET(): Promise<NextResponse> {
  try {
    const repo = getRepository();
    const { index } = loadServerContent();
    const now = Date.now();
    const dueRows = repo.listDueReviewItems(now);
    const allRows = repo.listAllReviewItems();

    const dueItems = dueRows.map((row) => ({
      ...row,
      consecutiveCorrect: row.streak,
      dueAtIso: new Date(row.dueAt).toISOString(),
      item: index.itemsById.get(row.itemId) ?? null,
    }));

    return NextResponse.json({
      dueItems,
      items: dueItems,
      due: dueItems,
      totalQueued: allRows.length,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = reviewPostSchema.parse(await request.json());
    const repo = getRepository();
    const { index } = loadServerContent();
    const item = index.itemsById.get(body.itemId);
    const now = Date.now();

    const taskType = body.taskType ?? item?.type;
    if (!taskType) {
      return jsonError(404, `Item not found: ${body.itemId}`);
    }

    const existing = repo.listAllReviewItems().find((r) => r.itemId === body.itemId) ?? null;
    const prevState = existing ? toReviewState(existing) : null;

    const wasCorrect = body.correct ?? body.isCorrect;
    const action = body.action ?? (wasCorrect !== undefined ? "answer" : "add");

    if (action === "add") {
      const decision = computeNextReviewState(prevState, false, now);
      if (decision.remove) {
        return NextResponse.json({ ok: true, removed: true, streak: decision.streak });
      }
      const saved = repo.upsertReviewItem({
        itemId: body.itemId,
        taskType,
        dueAt: decision.state.dueAt,
        intervalDays: decision.state.intervalDays,
        streak: decision.state.streak,
        lastReviewedAt: decision.state.lastReviewedAt,
      });
      return NextResponse.json({ ok: true, item: saved });
    }

    if (wasCorrect === undefined) {
      return jsonError(400, "correct is required when action is 'answer'");
    }

    const decision = computeNextReviewState(prevState, wasCorrect, now);
    if (decision.remove) {
      repo.removeReviewItem(body.itemId);
      return NextResponse.json({
        ok: true,
        removed: true,
        streak: decision.streak,
        item: null,
      });
    }

    const saved = repo.upsertReviewItem({
      itemId: body.itemId,
      taskType,
      dueAt: decision.state.dueAt,
      intervalDays: decision.state.intervalDays,
      streak: decision.state.streak,
      lastReviewedAt: decision.state.lastReviewedAt,
    });

    return NextResponse.json({ ok: true, removed: false, item: saved });
  } catch (err) {
    return handleApiError(err);
  }
}
