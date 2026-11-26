import { NextResponse } from "next/server";
import { z } from "zod";
import { generateDraftItem, listDraftItems } from "@/server/content/content_generator";
import { handleApiError } from "../../_shared";

export const runtime = "nodejs";

const generateDraftSchema = z.object({
  taskType: z.enum([
    "complete_the_words",
    "daily_life",
    "academic_passage",
    "build_a_sentence",
    "write_email",
    "academic_discussion",
    "interview",
  ]),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  subject: z.string().max(80).optional(),
});

export async function GET(): Promise<NextResponse> {
  try {
    const drafts = listDraftItems();
    return NextResponse.json({ drafts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = generateDraftSchema.parse(await request.json());
    const created = await generateDraftItem({
      taskType: body.taskType,
      difficulty: body.difficulty,
      subject: body.subject,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
