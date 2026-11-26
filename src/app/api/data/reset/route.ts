import { NextResponse } from "next/server";
import { clearAllAudio } from "@/server/audio/audio_storage";
import { getRepository } from "@/server/db/db_repository";
import { getDataDir, handleApiError } from "../../_shared";

export const runtime = "nodejs";

export async function POST(): Promise<NextResponse> {
  try {
    const repo = getRepository();
    repo.deleteAllData();
    clearAllAudio(getDataDir());
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
