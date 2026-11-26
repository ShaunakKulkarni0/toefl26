import { NextResponse } from "next/server";
import { z } from "zod";
import type { GradeResult, Item, TutorObjectiveKey } from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { createGrader } from "@/server/grader/grader_factory";
import { handleApiError, jsonError, requireConfigs } from "../_shared";

export const runtime = "nodejs";

const tutorRequestSchema = z.object({
  itemId: z.string().min(1),
  questionId: z.string().optional(),
  userAnswer: z.unknown().optional(),
  gradeResult: z.unknown().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "model"]),
        content: z.string().optional(),
        text: z.string().optional(),
      }),
    )
    .optional(),
  question: z.string().min(1),
});

function buildObjectiveKey(item: Item, questionId?: string): TutorObjectiveKey | undefined {
  if (item.type === "complete_the_words") {
    return {
      correctAnswer: item.text,
    };
  }
  if (item.type === "daily_life" || item.type === "academic_passage") {
    const questions = questionId
      ? item.questions.filter((q) => q.id === questionId)
      : item.questions;
    const first = questions[0];
    return {
      correctAnswer: first?.answer ?? "",
      explanation: first?.explanation,
    };
  }
  if (item.type === "build_a_sentence") {
    return {
      correctAnswer: item.answer.join(" "),
      explanation: item.explanation,
    };
  }
  return undefined;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = tutorRequestSchema.parse(await request.json());
    const { index } = loadServerContent();
    const item = index.itemsById.get(body.itemId);
    if (!item) {
      return jsonError(404, `Item not found: ${body.itemId}`);
    }

    const { grader: graderConfig, scoring } = requireConfigs(index);
    const grader = createGrader(graderConfig, scoring);
    const objectiveKey = buildObjectiveKey(item, body.questionId);
    const history = (body.history ?? []).map((turn) => ({
      role: (turn.role === "user" ? "user" : "assistant") as "user" | "assistant",
      text: turn.text ?? turn.content ?? "",
    }));

    const learnerAnswer =
      body.userAnswer === undefined
        ? ""
        : typeof body.userAnswer === "string"
          ? body.userAnswer
          : JSON.stringify(body.userAnswer);

    const explanation = await grader.explain({
      item,
      question: body.question,
      learnerAnswer,
      gradeResult: body.gradeResult as GradeResult | undefined,
      objectiveKey,
      history,
    });

    return NextResponse.json(explanation);
  } catch (err) {
    return handleApiError(err);
  }
}
