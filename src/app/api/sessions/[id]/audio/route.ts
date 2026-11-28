import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computeGradeCacheKey,
  hashStringDeterministic,
  type GradeResult,
  type MockPlan,
} from "@/core";
import { saveAudioBlob } from "@/server/audio/audio_storage";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import {
  getDataDir,
  gradeSingleResponse,
  handleApiError,
  jsonError,
  safeJsonParse,
} from "../../../_shared";

export const runtime = "nodejs";

const audioFormSchema = z.object({
  itemId: z.string().min(1),
  questionN: z.coerce.number().int().min(1).max(10),
  durationMs: z.coerce.number().int().min(0),
  rmsPeak: z.coerce.number().min(0),
  silenceRatio: z.coerce.number().min(0).max(1),
  transcript: z.string().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id: sessionId } = await context.params;
    const repo = getRepository();
    const session = repo.getSession(sessionId);
    if (!session) {
      return jsonError(404, `Session not found: ${sessionId}`);
    }

    const plan = safeJsonParse<MockPlan | null>(session.resolvedMockJson, null);
    const formData = await request.formData();
    const fallbackItemId = plan?.speaking.interviewItem.id;
    const rawItemId = formData.get("itemId") ?? fallbackItemId;
    const rawQuestionN = formData.get("questionN") ?? formData.get("questionNumber");
    const rawRmsPeak = formData.get("rmsPeak") ?? "0.1";
    const rawSilence = formData.get("silenceRatio") ?? "0";

    const fields = audioFormSchema.parse({
      itemId: rawItemId,
      questionN: rawQuestionN,
      durationMs: formData.get("durationMs") ?? "0",
      rmsPeak: rawRmsPeak,
      silenceRatio: rawSilence,
      transcript: formData.get("transcript") ?? undefined,
    });

    const { index } = loadServerContent();
    const item = index.itemsById.get(fields.itemId);
    if (!item) {
      return jsonError(404, `Item not found: ${fields.itemId}`);
    }

    const fileEntry = formData.get("file") ?? formData.get("audio");
    let audioBuffer: Buffer | undefined;
    let audioMime = "audio/webm";
    let savedRelPath: string | null = null;

    if (fileEntry && typeof fileEntry === "object" && "arrayBuffer" in fileEntry) {
      const blob = fileEntry as Blob;
      audioBuffer = Buffer.from(await blob.arrayBuffer());
      audioMime = blob.type || "audio/webm";
      if (audioBuffer.byteLength > 0) {
        savedRelPath = saveAudioBlob(
          getDataDir(),
          sessionId,
          `${fields.itemId}_q${fields.questionN}`,
          audioBuffer,
          audioMime,
        );
      }
    }

    const questionId = `q${fields.questionN}`;
    const contentHash = hashStringDeterministic(JSON.stringify(item));
    const response = repo.upsertResponse({
      sessionId,
      itemId: fields.itemId,
      itemVersion: item.version ?? 1,
      contentHash,
      taskType: item.type,
      questionId,
      answerJson: JSON.stringify({
        questionN: fields.questionN,
        transcript: fields.transcript ?? "",
        durationMs: fields.durationMs,
        rmsPeak: fields.rmsPeak,
        silenceRatio: fields.silenceRatio,
        audioPath: savedRelPath,
      }),
      timeMs: fields.durationMs,
      changes: 0,
      origin: "app",
    });

    let audioId: string | null = null;
    if (savedRelPath) {
      const audioRow = repo.saveAudioRecord({
        responseId: response.id,
        path: savedRelPath,
        mime: audioMime,
        durationMs: fields.durationMs,
        rmsStatsJson: JSON.stringify({
          rmsPeak: fields.rmsPeak,
          silenceRatio: fields.silenceRatio,
        }),
      });
      audioId = audioRow.id;
    }

    if (fields.silenceRatio > 0.8) {
      const silenceResult: GradeResult = {
        rubric_score: 0,
        estimated_task_band: 1.0,
        confidence: "high",
        borderline: null,
        dimension_scores: {
          task_fulfilment: 0,
          elaboration: 0,
          fluency_pace: 0,
          pronunciation_intelligibility: 0,
          grammar_accuracy: 0,
          vocabulary_range_precision: 0,
        },
        task_checklist: [
          {
            requirement: `Answer question ${fields.questionN} intelligibly`,
            met: "no",
            evidence: "No speech detected in recording.",
          },
        ],
        errors: [],
        strengths: [],
        priorities: ["Speak clearly into the microphone during the 45-second response window."],
        model_answer: null,
        delivery: {
          transcript: "",
          words: 0,
          words_per_minute: 0,
          filler_count: 0,
          long_pauses: 1,
          pronunciation_notes: ["No speech detected."],
        },
        rater_notes: "No speech detected in the recording (>80% silence).",
      };
      const cacheKey = computeGradeCacheKey({
        promptVersion: "silence-shortcut",
        model: "deterministic",
        itemId: item.id,
        itemVersion: item.version ?? 1,
        payloadHash: hashStringDeterministic(`silence:${questionId}`),
      });
      const gradeRow = repo.createGrade({
        responseId: response.id,
        cacheKey,
        status: "succeeded",
        rubricScore: 0,
        resultJson: JSON.stringify(silenceResult),
        model: "deterministic",
        promptVersion: "silence-shortcut",
        latencyMs: 0,
        tokensIn: 0,
        tokensOut: 0,
        rawResponse: null,
      });

      return NextResponse.json({
        responseId: response.id,
        audioId,
        gradeId: gradeRow.id,
        status: gradeRow.status,
        model: gradeRow.model,
        result: silenceResult,
      });
    }

    const gradeRow = await gradeSingleResponse({
      repo,
      index,
      response,
      audioBuffer,
      audioMime,
    });

    return NextResponse.json({
      responseId: response.id,
      audioId,
      gradeId: gradeRow?.id ?? null,
      status: gradeRow?.status ?? "failed",
      model: gradeRow?.model ?? null,
      result: gradeRow?.resultJson
        ? safeJsonParse<GradeResult | null>(gradeRow.resultJson, null)
        : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
