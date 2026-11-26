import { NextResponse } from "next/server";
import { readAudioFile } from "@/server/audio/audio_storage";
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

export async function POST(
  _request: Request,
  context: { params: Promise<{ gradeId: string }> },
): Promise<NextResponse> {
  try {
    const { gradeId } = await context.params;
    const repo = getRepository();
    const existingGrade = repo.getGrade(gradeId);
    if (!existingGrade) {
      return jsonError(404, `Grade not found: ${gradeId}`);
    }
    if (existingGrade.status !== "failed") {
      return NextResponse.json({
        gradeId: existingGrade.id,
        status: existingGrade.status,
        result: safeJsonParse(existingGrade.resultJson, null),
        errorMessage: existingGrade.errorMessage,
      });
    }

    const response = repo.listAllResponses().find((r) => r.id === existingGrade.responseId);
    if (!response) {
      return jsonError(404, `Response not found: ${existingGrade.responseId}`);
    }

    const { index } = loadServerContent();
    const audioRecord = repo
      .listAudioBySession(response.sessionId)
      .find((a) => a.responseId === response.id);
    const audioBuffer = audioRecord
      ? (readAudioFile(getDataDir(), audioRecord.path) ?? undefined)
      : undefined;

    const fresh = await gradeSingleResponse({
      repo,
      index,
      response,
      audioBuffer,
      audioMime: audioRecord?.mime,
    });

    const updated = repo.updateGrade(gradeId, {
      status: fresh.status,
      rubricScore: fresh.rubricScore,
      resultJson: fresh.resultJson,
      model: fresh.model,
      promptVersion: fresh.promptVersion,
      latencyMs: fresh.latencyMs,
      tokensIn: fresh.tokensIn,
      tokensOut: fresh.tokensOut,
      rawResponse: fresh.rawResponse,
      errorMessage: fresh.errorMessage,
    });

    const finalRow = updated ?? fresh;
    return NextResponse.json({
      gradeId: existingGrade.id,
      status: finalRow.status,
      result: safeJsonParse(finalRow.resultJson, null),
      errorMessage: finalRow.errorMessage,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
