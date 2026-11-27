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
  questionNumber: z.number().int().min(1).max(4).optional(),
  answer: z.unknown().optional(),
  responseText: z.string().optional(),
  transcript: z.string().optional(),
  timeMs: z.number().int().min(0).optional(),
  timeUsedMs: z.number().int().min(0).optional(),
  durationMs: z.number().int().min(0).optional(),
  changes: z.number().int().min(0).default(0),
  origin: z.enum(["app", "external", "practice"]).default("app"),
});

function extractTextAnswer(rawAnswer: unknown, fallbackText: string | undefined): string {
  if (typeof rawAnswer === "string") {
    return rawAnswer;
  }
  if (rawAnswer && typeof rawAnswer === "object" && "text" in rawAnswer) {
    const candidate = (rawAnswer as { text?: unknown }).text;
    if (typeof candidate === "string") {
      return candidate;
    }
  }
  return fallbackText ?? "";
}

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

    const resolvedTimeMs = body.timeMs ?? body.timeUsedMs ?? body.durationMs ?? 0;
    const resolvedQuestionId =
      body.questionId ?? (body.questionNumber ? `q${body.questionNumber}` : null);
    const normalizedOrigin: "app" | "external" = body.origin === "external" ? "external" : "app";

    let payloadAnswer: unknown;
    if (body.taskType === "interview") {
      const qN =
        body.questionNumber ??
        (resolvedQuestionId ? Number(resolvedQuestionId.replace(/^q/, "")) || 1 : 1);
      const transcript =
        body.transcript ??
        body.responseText ??
        (typeof body.answer === "string" ? body.answer : "");
      payloadAnswer = {
        transcript,
        questionN: qN,
        durationMs: resolvedTimeMs,
      };
    } else {
      const textAnswer = extractTextAnswer(body.answer, body.responseText);
      if (textAnswer.trim().length === 0) {
        return jsonError(400, "Please write a response before grading.");
      }
      payloadAnswer = textAnswer;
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

    const contentHash = hashStringDeterministic(JSON.stringify(item));
    const response = repo.upsertResponse({
      sessionId,
      itemId: body.itemId,
      itemVersion: item.version ?? 1,
      contentHash,
      taskType: body.taskType,
      questionId: resolvedQuestionId,
      answerJson: JSON.stringify(payloadAnswer),
      timeMs: resolvedTimeMs,
      changes: body.changes,
      origin: normalizedOrigin,
    });

    const gradeRow = await gradeSingleResponse({ repo, index, response });
    const result = safeJsonParse(gradeRow.resultJson, null);

    return NextResponse.json({
      sessionId,
      responseId: response.id,
      gradeId: gradeRow.id,
      status: gradeRow.status,
      model: gradeRow.model,
      result,
      errorMessage: gradeRow.errorMessage,
      ...(gradeRow.status === "failed"
        ? { error: gradeRow.errorMessage ?? "Grading failed" }
        : {}),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
