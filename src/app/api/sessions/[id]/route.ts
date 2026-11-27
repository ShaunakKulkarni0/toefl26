import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computeNextReviewState,
  determineReadingPath,
  hashStringDeterministic,
  resolveStage2Items,
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  type AcademicPassageItem,
  type BlueprintConfig,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type DailyLifeItem,
  type Item,
  type McqOptionKey,
  type MockPlan,
  type ReadingItem,
} from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository, type Repository } from "@/server/db/db_repository";
import type { AudioRow, GradeRow, ResponseRow } from "@/server/db/db_schema";
import { getGraderModeStatus } from "@/server/grader/grader_factory";
import {
  computeReportForSession,
  gradeSingleResponse,
  handleApiError,
  jsonError,
  mapToRecord,
  normalizeBasChunks,
  normalizeCtwAnswers,
  normalizeMcqAnswers,
  requireConfigs,
  safeJsonParse,
} from "../../_shared";

export const runtime = "nodejs";

const answerInputSchema = z.object({
  itemId: z.string().min(1),
  itemVersion: z.number().int().positive().optional(),
  taskType: z.string().min(1),
  questionId: z.string().nullable().optional(),
  answer: z.unknown(),
  timeMs: z.number().int().min(0).default(0),
  changes: z.number().int().min(0).default(0),
  origin: z.enum(["app", "external"]).optional(),
});

const patchSessionSchema = z.object({
  pointer: z.record(z.string(), z.unknown()).optional(),
  currentPointer: z.record(z.string(), z.unknown()).optional(),
  moduleTimings: z.record(z.string(), z.unknown()).optional(),
  timingsMs: z.record(z.string(), z.number()).optional(),
  answers: z.union([z.array(answerInputSchema), z.record(z.string(), z.unknown())]).optional(),
  action: z.enum(["save", "finish_reading_router", "complete"]).optional(),
});

function collectPlanItemIds(plan: MockPlan | null): string[] {
  if (!plan) return [];
  const ids: string[] = [];
  for (const item of plan.reading.routerItems) ids.push(item.id);
  if (plan.resolvedStage2) {
    for (const item of plan.resolvedStage2.lower) ids.push(item.id);
    for (const item of plan.resolvedStage2.upper) ids.push(item.id);
  }
  for (const item of plan.writing.buildASentenceItems) ids.push(item.id);
  ids.push(plan.writing.emailItem.id);
  ids.push(plan.writing.academicDiscussionItem.id);
  ids.push(plan.speaking.interviewItem.id);
  return ids;
}

function buildSyntheticFixedMock(plan: MockPlan) {
  return {
    id: plan.mockId,
    title: plan.title,
    kind: "fixed" as const,
    blueprint: plan.blueprintId,
    sections: {
      reading: {
        router: plan.reading.routerItems.map((i) => i.id),
        stage2_lower: (plan.resolvedStage2?.lower ?? []).map((i) => i.id),
        stage2_upper: (plan.resolvedStage2?.upper ?? []).map((i) => i.id),
        unscored: plan.reading.unscoredItemIds,
      },
      writing: {
        build_a_sentence: plan.writing.buildASentenceItems.map((i) => i.id),
        email: plan.writing.emailItem.id,
        academic_discussion: plan.writing.academicDiscussionItem.id,
      },
      speaking: {
        interview: plan.speaking.interviewItem.id,
      },
    },
  };
}

function reconstructStructuredAnswers(
  plan: MockPlan | null,
  responses: readonly ResponseRow[],
  audioRecords: readonly AudioRow[],
) {
  const completeTheWords: Record<string, string[]> = {};
  const multipleChoice: Record<string, Record<string, McqOptionKey | null>> = {};
  const buildASentence: Record<string, (string | null)[]> = {};
  let email = "";
  let academicDiscussion = "";
  const completedQuestions: number[] = [];
  const audioIds: Record<string, string> = {};
  const transcripts: Record<string, string> = {};

  const audioByRespId = new Map<string, AudioRow>();
  for (const a of audioRecords) {
    audioByRespId.set(a.responseId, a);
  }

  for (const resp of responses) {
    const parsed = safeJsonParse<unknown>(resp.answerJson, null);
    if (resp.taskType === "complete_the_words") {
      completeTheWords[resp.itemId] = normalizeCtwAnswers(parsed).map((v) => v ?? "");
    } else if (resp.taskType === "daily_life" || resp.taskType === "academic_passage") {
      const merged: Record<string, McqOptionKey | null> = {
        ...(multipleChoice[resp.itemId] ?? {}),
      };
      if (
        resp.questionId &&
        (parsed === "A" || parsed === "B" || parsed === "C" || parsed === "D")
      ) {
        merged[resp.questionId] = parsed;
      } else {
        for (const [qId, choice] of Object.entries(normalizeMcqAnswers(parsed))) {
          merged[qId] = choice ?? null;
        }
      }
      multipleChoice[resp.itemId] = merged;
    } else if (resp.taskType === "build_a_sentence") {
      buildASentence[resp.itemId] = normalizeBasChunks(parsed).map((v) => v ?? null);
    } else if (resp.taskType === "write_email") {
      email =
        typeof parsed === "string"
          ? parsed
          : String((parsed as { text?: unknown } | null)?.text ?? "");
    } else if (resp.taskType === "academic_discussion") {
      academicDiscussion =
        typeof parsed === "string"
          ? parsed
          : String((parsed as { text?: unknown } | null)?.text ?? "");
    } else if (resp.taskType === "interview") {
      const obj = parsed as { questionN?: number; transcript?: string } | null;
      const qN =
        obj?.questionN ?? (Number(String(resp.questionId ?? "q1").replace(/^q/, "")) || 1);
      if (!completedQuestions.includes(qN)) {
        completedQuestions.push(qN);
      }
      const audio = audioByRespId.get(resp.id);
      if (audio) {
        audioIds[String(qN)] = audio.id;
      }
      if (obj?.transcript) {
        transcripts[String(qN)] = obj.transcript;
      }
    }
  }

  if (plan) {
    for (const item of plan.reading.routerItems) {
      if (item.type === "complete_the_words" && !completeTheWords[item.id]) {
        completeTheWords[item.id] = [];
      }
    }
  }

  return {
    reading: { completeTheWords, multipleChoice },
    writing: { buildASentence, email, academicDiscussion },
    speaking: { completedQuestions, audioIds, transcripts },
  };
}

function buildGradeJobsMap(
  plan: MockPlan | null,
  responses: readonly ResponseRow[],
  grades: readonly GradeRow[],
) {
  const gradeByRespId = new Map<string, GradeRow>();
  for (const g of grades) {
    const prev = gradeByRespId.get(g.responseId);
    if (!prev || g.createdAt >= prev.createdAt) {
      gradeByRespId.set(g.responseId, g);
    }
  }

  const jobs: Record<string, { id: string; status: string; model?: string; error?: string }> = {};
  for (const resp of responses) {
    const g = gradeByRespId.get(resp.id);
    if (!g) continue;
    let key = resp.itemId;
    if (plan && resp.itemId === plan.writing.emailItem.id) key = "email";
    else if (plan && resp.itemId === plan.writing.academicDiscussionItem.id)
      key = "academic_discussion";
    else if (resp.taskType === "interview" && resp.questionId) key = resp.questionId;

    jobs[key] = {
      id: g.id,
      status: g.status,
      model: g.model,
      error: g.errorMessage ?? undefined,
    };
  }
  return jobs;
}

function upsertStructuredAnswers(
  repo: Repository,
  sessionId: string,
  plan: MockPlan | null,
  itemsById: ReadonlyMap<string, Item>,
  structured: Record<string, unknown>,
  timingsMs: Record<string, number>,
): void {
  const upsertItem = (
    itemId: string,
    taskType: string,
    answer: unknown,
    questionId: string | null = null,
  ) => {
    const item = itemsById.get(itemId);
    const contentHash = hashStringDeterministic(JSON.stringify(item ?? { id: itemId }));
    repo.upsertResponse({
      sessionId,
      itemId,
      itemVersion: item?.version ?? 1,
      contentHash,
      taskType,
      questionId,
      answerJson: JSON.stringify(answer),
      timeMs: timingsMs[itemId] ?? 0,
      changes: 0,
      origin: "app",
    });
  };

  const reading = structured.reading as Record<string, unknown> | undefined;
  if (reading) {
    const ctw = reading.completeTheWords as Record<string, unknown> | undefined;
    if (ctw) {
      for (const [itemId, val] of Object.entries(ctw)) {
        upsertItem(itemId, "complete_the_words", val);
      }
    }
    const mcq = reading.multipleChoice as Record<string, unknown> | undefined;
    if (mcq) {
      for (const [itemId, val] of Object.entries(mcq)) {
        const item = itemsById.get(itemId);
        upsertItem(itemId, item?.type ?? "daily_life", val);
      }
    }
  }

  const writing = structured.writing as Record<string, unknown> | undefined;
  if (writing) {
    const bas = writing.buildASentence as Record<string, unknown> | undefined;
    if (bas) {
      for (const [itemId, val] of Object.entries(bas)) {
        upsertItem(itemId, "build_a_sentence", val);
      }
    }
    if (typeof writing.email === "string" && plan) {
      upsertItem(plan.writing.emailItem.id, "write_email", writing.email);
    }
    if (typeof writing.academicDiscussion === "string" && plan) {
      upsertItem(
        plan.writing.academicDiscussionItem.id,
        "academic_discussion",
        writing.academicDiscussion,
      );
    }
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const repo = getRepository();
    const session = repo.getSession(id);
    if (!session) {
      return jsonError(404, `Session not found: ${id}`);
    }

    const { index, strategies } = loadServerContent();
    const resolvedMock = safeJsonParse<MockPlan | null>(session.resolvedMockJson, null);
    const blueprint = safeJsonParse<BlueprintConfig | null>(session.blueprintSnapshotJson, null);
    const responses = repo.listResponsesBySession(id);
    const grades = repo.listGradesBySession(id);
    const audioRecords = repo.listAudioBySession(id);

    const itemIds = new Set<string>(collectPlanItemIds(resolvedMock));
    for (const r of responses) {
      itemIds.add(r.itemId);
    }

    const itemsById: Record<string, Item> = {};
    for (const itemId of itemIds) {
      const found = index.itemsById.get(itemId);
      if (found) {
        itemsById[itemId] = found;
      }
    }

    let stage2Items: ReadingItem[] = [];
    if (resolvedMock && (session.readingPath === "lower" || session.readingPath === "upper")) {
      stage2Items = resolvedMock.resolvedStage2?.[session.readingPath] ?? [];
      if (stage2Items.length === 0 && blueprint) {
        const mockFromBank = existingMockOrSynthetic(
          existingMockId(session.mockId, index),
          resolvedMock,
        );
        stage2Items = resolveStage2Items(
          mockFromBank,
          session.readingPath,
          mapToRecord(index.itemsById),
          blueprint,
        );
      }
    }

    const isCompleted = session.status === "completed";
    const readingPath = isCompleted ? session.readingPath : null;
    const report = isCompleted ? computeReportForSession(session, responses, grades, index) : null;

    const safeSession = isCompleted ? session : { ...session, readingPath: null };
    const answers = reconstructStructuredAnswers(resolvedMock, responses, audioRecords);
    const currentPointer = safeJsonParse<unknown>(session.currentPointerJson, null);
    const timingsMs = safeJsonParse<Record<string, number>>(session.moduleTimingsJson, {});
    const readingWindowConfig = blueprint?.speaking.tasks[0]?.reading_window ?? {
      min_s: 4,
      max_s: 10,
      words_per_second: 3,
    };

    const gradeJobs = buildGradeJobsMap(resolvedMock, responses, grades);
    const audioByQuestion = answers.speaking.audioIds;

    return NextResponse.json({
      session: safeSession,
      plan: resolvedMock,
      resolvedMock,
      blueprint,
      stage2Items,
      readingWindowConfig,
      currentPointer,
      answers,
      timingsMs,
      itemsById,
      responses,
      grades,
      audioRecords,
      gradeJobs,
      graderStatus: getGraderModeStatus(),
      audioByQuestion,
      strategies,
      readingPath,
      report,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

function existingMockId(
  mockId: string | null,
  index: ReturnType<typeof loadServerContent>["index"],
) {
  return mockId ? index.mocksById.get(mockId) : undefined;
}

function existingMockOrSynthetic(mockFromBank: ReturnType<typeof existingMockId>, plan: MockPlan) {
  return mockFromBank && mockFromBank.kind === "fixed"
    ? mockFromBank
    : buildSyntheticFixedMock(plan);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = patchSessionSchema.parse(await request.json());
    const repo = getRepository();
    const existing = repo.getSession(id);
    if (!existing) {
      return jsonError(404, `Session not found: ${id}`);
    }

    const { index } = loadServerContent();
    const { blueprint, scoring } = requireConfigs(index);
    const resolvedMock = safeJsonParse<MockPlan | null>(existing.resolvedMockJson, null);
    const timingsMap = body.timingsMs ?? {};

    if (Array.isArray(body.answers)) {
      for (const ans of body.answers) {
        const item = index.itemsById.get(ans.itemId);
        const contentHash = hashStringDeterministic(JSON.stringify(item ?? { id: ans.itemId }));
        repo.upsertResponse({
          sessionId: id,
          itemId: ans.itemId,
          itemVersion: ans.itemVersion ?? item?.version ?? 1,
          contentHash,
          taskType: ans.taskType,
          questionId: ans.questionId ?? null,
          answerJson: JSON.stringify(ans.answer),
          timeMs: ans.timeMs,
          changes: ans.changes,
          origin: ans.origin ?? "app",
        });
      }
    } else if (body.answers && typeof body.answers === "object") {
      upsertStructuredAnswers(repo, id, resolvedMock, index.itemsById, body.answers, timingsMap);
    }

    const pointerVal = body.pointer ?? body.currentPointer;
    const timingsVal = body.moduleTimings ?? body.timingsMs;
    const sessionPatch: {
      currentPointerJson?: string;
      moduleTimingsJson?: string;
    } = {};
    if (pointerVal !== undefined) {
      sessionPatch.currentPointerJson = JSON.stringify(pointerVal);
    }
    if (timingsVal !== undefined) {
      sessionPatch.moduleTimingsJson = JSON.stringify(timingsVal);
    }
    if (Object.keys(sessionPatch).length > 0) {
      repo.updateSession(id, sessionPatch);
    }

    const action = body.action ?? "save";

    if (action === "finish_reading_router") {
      const responses = repo.listResponsesBySession(id);
      if (!resolvedMock) {
        return jsonError(400, "Session does not have a resolved mock plan");
      }

      const unscoredSet = new Set(resolvedMock.reading.unscoredItemIds);
      const routerItemIds = new Set(resolvedMock.reading.routerItems.map((i) => i.id));
      let routerCorrect = 0;
      let routerTotal = 0;

      for (const resp of responses) {
        if (!routerItemIds.has(resp.itemId) || unscoredSet.has(resp.itemId)) {
          continue;
        }
        const item = index.itemsById.get(resp.itemId);
        if (!item) {
          continue;
        }
        const parsedAnswer = safeJsonParse<unknown>(resp.answerJson, null);
        if (item.type === "complete_the_words") {
          const scored = scoreCompleteTheWords(
            item as CompleteTheWordsItem,
            normalizeCtwAnswers(parsedAnswer),
          );
          routerCorrect += scored.score;
          routerTotal += scored.maxScore;
        } else if (item.type === "daily_life" || item.type === "academic_passage") {
          const mcItem = item as DailyLifeItem | AcademicPassageItem;
          const scored = scoreMultipleChoiceSet(
            mcItem.questions,
            normalizeMcqAnswers(parsedAnswer),
          );
          routerCorrect += scored.score;
          routerTotal += scored.maxScore;
        }
      }

      const readingPath = determineReadingPath(routerCorrect, routerTotal, scoring);
      repo.updateSession(id, { readingPath });

      const mockFromBank = existing.mockId ? index.mocksById.get(existing.mockId) : undefined;
      const fixedMock = existingMockOrSynthetic(mockFromBank, resolvedMock);
      const stage2Items = resolveStage2Items(
        fixedMock,
        readingPath,
        mapToRecord(index.itemsById),
        blueprint,
      );

      return NextResponse.json({
        ok: true,
        stage2Items,
        stage2TimeLimitS: resolvedMock.reading.stage2TimeLimitS,
      });
    }

    if (action === "complete") {
      const now = Date.now();
      const responses = repo.listResponsesBySession(id);

      for (const resp of responses) {
        const item = index.itemsById.get(resp.itemId);
        if (!item) {
          continue;
        }
        const parsedAnswer = safeJsonParse<unknown>(resp.answerJson, null);
        let isCorrect: boolean | null = null;

        if (item.type === "complete_the_words") {
          const res = scoreCompleteTheWords(
            item as CompleteTheWordsItem,
            normalizeCtwAnswers(parsedAnswer),
          );
          isCorrect = res.score === res.maxScore;
        } else if (item.type === "daily_life" || item.type === "academic_passage") {
          const mcItem = item as DailyLifeItem | AcademicPassageItem;
          const res = scoreMultipleChoiceSet(mcItem.questions, normalizeMcqAnswers(parsedAnswer));
          isCorrect = res.score === res.maxScore;
        } else if (item.type === "build_a_sentence") {
          const score = scoreBuildASentence(
            item as BuildASentenceItem,
            normalizeBasChunks(parsedAnswer),
          );
          isCorrect = score === 1;
        }

        if (isCorrect !== null) {
          repo.upsertResponse({
            sessionId: id,
            itemId: resp.itemId,
            itemVersion: resp.itemVersion,
            contentHash: resp.contentHash,
            taskType: resp.taskType,
            questionId: resp.questionId,
            answerJson: resp.answerJson,
            correct: isCorrect,
            timeMs: resp.timeMs,
            changes: resp.changes,
            origin: resp.origin as "app" | "external",
          });

          if (!isCorrect) {
            const decision = computeNextReviewState(null, false, now);
            if (!decision.remove) {
              repo.upsertReviewItem({
                itemId: item.id,
                taskType: item.type,
                dueAt: decision.state.dueAt,
                intervalDays: decision.state.intervalDays,
                streak: decision.state.streak,
                lastReviewedAt: decision.state.lastReviewedAt,
              });
            }
          }
        }
      }

      const existingGrades = repo.listGradesBySession(id);
      const succeededResponseIds = new Set(
        existingGrades.filter((g) => g.status === "succeeded").map((g) => g.responseId),
      );

      for (const resp of responses) {
        if (
          (resp.taskType === "write_email" || resp.taskType === "academic_discussion") &&
          !succeededResponseIds.has(resp.id)
        ) {
          await gradeSingleResponse({ repo, index, response: resp });
        }
      }

      const updatedSession = repo.updateSession(id, {
        status: "completed",
        endedAt: now,
      });

      const finalResponses = repo.listResponsesBySession(id);
      const finalGrades = repo.listGradesBySession(id);
      const report = updatedSession
        ? computeReportForSession(updatedSession, finalResponses, finalGrades, index)
        : null;

      return NextResponse.json({
        ok: true,
        session: updatedSession,
        report,
      });
    }

    const latest = repo.getSession(id);
    return NextResponse.json({
      ok: true,
      session: latest && latest.status !== "completed" ? { ...latest, readingPath: null } : latest,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
