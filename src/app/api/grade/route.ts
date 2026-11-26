import { NextResponse } from "next/server";
import { z } from "zod";
import { hashStringDeterministic } from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import {
  gradeSingleResponse,
  handleApiError,
  jsonError,
  requireConfigs,
  safeJsonParse,
} from "../_shared";

export const runtime = "nodejs";

const gradeRequestSchema = z.object({
  sessionId: z.string().min(1).optional(),
  itemId: z.string().min(1),
  taskType: z.enum(["write_email", "academic_discussion", "interview"]),
  questionId: z.string().nullable().optional(),
  answer: z.unknown().optional(),
  transcript: z.string().optional(),
  timeMs: z.number().int().min(0).default(0),
  changes: z.number().int().min(0).default(0),
  origin: z.enum(["app", "external"]).default("app"),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = gradeRequestSchema.parse(await request.json());
    const repo = getRepository();
    const { index } = loadServerContent();
    const { blueprint } = requireConfigs(index);

    const item = index.itemsById.get(body.itemId);
    if (!item) {
      return jsonError(404, `Item not found: ${body.itemId}`);
    }

    let sessionId = body.sessionId;
    if (sessionId) {
      const existingSession = repo.getSession(sessionId);
      if (!existingSession) {
        return jsonError(404, `Session not found: ${sessionId}`);
      }
    } else {
      const created = repo.createSession({
        mode: "practice",
        blueprintSnapshotJson: JSON.stringify(blueprint),
      });
      sessionId = created.id;
    }

    const payloadAnswer =
      body.taskType === "interview"
        ? {
            transcript: body.transcript ?? (typeof body.answer === "string" ? body.answer : ""),
            questionN: body.questionId ? Number(body.questionId.replace(/^q/, "")) || 1 : 1,
          }
        : (body.answer ?? "");

    const contentHash = hashStringDeterministic(JSON.stringify(item));
    const response = repo.upsertResponse({
      sessionId,
      itemId: body.itemId,
      itemVersion: item.version ?? 1,
      contentHash,
      taskType: body.taskType,
      questionId: body.questionId ?? null,
      answerJson: JSON.stringify(payloadAnswer),
      timeMs: body.timeMs,
      changes: body.changes,
      origin: body.origin,
    });

    const gradeRow = await gradeSingleResponse({ repo, index, response });

    return NextResponse.json({
      sessionId,
      responseId: response.id,
      gradeId: gradeRow.id,
      status: gradeRow.status,
      result: safeJsonParse(gradeRow.resultJson, null),
      errorMessage: gradeRow.errorMessage,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
