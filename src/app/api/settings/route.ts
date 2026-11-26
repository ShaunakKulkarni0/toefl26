import { NextResponse } from "next/server";
import { z } from "zod";
import { getRepository } from "@/server/db/db_repository";
import { getGraderModeStatus } from "@/server/grader/grader_factory";
import { handleApiError } from "../_shared";

export const runtime = "nodejs";

const updateSettingsSchema = z.object({
  testDate: z.string().nullable().optional(),
  dailyCapMin: z.number().int().min(10).max(720).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  interviewReadingWindow: z
    .object({
      min_s: z.number().int().min(1).max(60).optional(),
      max_s: z.number().int().min(1).max(120).optional(),
      words_per_second: z.number().min(0.5).max(15).optional(),
    })
    .optional(),
  graderDoubleCheck: z.boolean().optional(),
});

export async function GET(): Promise<NextResponse> {
  try {
    const repo = getRepository();
    const settings = repo.getSettings();
    const graderStatus = getGraderModeStatus();
    const tokenUsage = repo.getTokenUsageTotals();
    return NextResponse.json({ settings, graderStatus, tokenUsage });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  try {
    const body = updateSettingsSchema.parse(await request.json());
    const repo = getRepository();
    const current = repo.getSettings();

    const settings = repo.updateSettings({
      testDate: body.testDate !== undefined ? body.testDate : current.testDate,
      dailyCapMin: body.dailyCapMin ?? current.dailyCapMin,
      theme: body.theme ?? current.theme,
      interviewReadingWindow: {
        min_s: body.interviewReadingWindow?.min_s ?? current.interviewReadingWindow.min_s,
        max_s: body.interviewReadingWindow?.max_s ?? current.interviewReadingWindow.max_s,
        words_per_second:
          body.interviewReadingWindow?.words_per_second ??
          current.interviewReadingWindow.words_per_second,
      },
      graderDoubleCheck: body.graderDoubleCheck ?? current.graderDoubleCheck,
    });

    const graderStatus = getGraderModeStatus();
    const tokenUsage = repo.getTokenUsageTotals();
    return NextResponse.json({ settings, graderStatus, tokenUsage });
  } catch (err) {
    return handleApiError(err);
  }
}
