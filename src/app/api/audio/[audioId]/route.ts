import { NextResponse } from "next/server";
import { readAudioFile } from "@/server/audio/audio_storage";
import { getRepository } from "@/server/db/db_repository";
import { getDataDir, handleApiError, jsonError } from "../../_shared";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ audioId: string }> },
): Promise<NextResponse> {
  try {
    const { audioId } = await context.params;
    const repo = getRepository();
    const record = repo.getAudioRecord(audioId);
    if (!record) {
      return jsonError(404, `Audio record not found: ${audioId}`);
    }

    const bytes = readAudioFile(getDataDir(), record.path);
    if (!bytes) {
      return jsonError(404, "Audio file missing on disk");
    }

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": record.mime || "application/octet-stream",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
