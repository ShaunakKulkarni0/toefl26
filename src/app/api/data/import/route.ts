import { NextResponse } from "next/server";
import { z } from "zod";
import { getRepository, type ExportDataPayload } from "@/server/db/db_repository";
import { handleApiError } from "../../_shared";

export const runtime = "nodejs";

const importDataSchema = z.object({
  version: z.number().int().min(1),
  exportedAt: z.number().int(),
  settings: z.array(z.record(z.string(), z.unknown())),
  sessions: z.array(z.record(z.string(), z.unknown())),
  responses: z.array(z.record(z.string(), z.unknown())),
  grades: z.array(z.record(z.string(), z.unknown())),
  audio: z.array(z.record(z.string(), z.unknown())),
  reviewQueue: z.array(z.record(z.string(), z.unknown())),
  itemReports: z.array(z.record(z.string(), z.unknown())),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const parsed = importDataSchema.parse(await request.json());
    const repo = getRepository();
    repo.importAllData(parsed as unknown as ExportDataPayload);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
