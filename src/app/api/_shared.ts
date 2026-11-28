import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  aggregateErrorLog,
  buildMockScoreReport,
  computeGradeCacheKey,
  computeReadingWindowSec,
  hashStringDeterministic,
  resolveStage2Items,
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  type AcademicPassageItem,
  type AnchorItem,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type ConstructedGradeRecord,
  type ContentIndex,
  type DailyLifeItem,
  type ErrorLogAttemptInput,
  type GradeExecutionResult,
  type GradeResult,
  type InterviewItem,
  type Item,
  type MockPlan,
  type MockScoreReport,
  type MockScoreReportInput,
  type ObjectiveAttemptRecord,
  type ReadingItem,
  type ReadingPath,
  type TaskType,
} from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository, type AppSettings, type Repository } from "@/server/db/db_repository";
import type { GradeRow, ResponseRow, SessionRow } from "@/server/db/db_schema";
import { createGrader, getGraderModeStatus } from "@/server/grader/grader_factory";

export function getDataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.resolve(process.cwd(), "data");
}

export function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : "Internal server error";
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  let safe = raw;
  if (apiKey && apiKey.length > 0) {
    safe = safe.split(apiKey).join("[REDACTED]");
  }
  return safe.slice(0, 500);
}

export function jsonError(status: number, message: string, details?: unknown): NextResponse {
  return NextResponse.json(
    details !== undefined ? { error: message, details } : { error: message },
    { status },
  );
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof z.ZodError) {
    return jsonError(400, "Invalid request payload", err.flatten());
  }
  return jsonError(500, sanitizeErrorMessage(err));
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapToRecord<T>(map: ReadonlyMap<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of map.entries()) {
    out[k] = v;
  }
  return out;
}

export function listAllItems(index: ContentIndex): Item[] {
  return Array.from(index.itemsById.values());
}

export function requireConfigs(index: ContentIndex) {
  const { blueprint, scoring, grader } = index.configs;
  if (!blueprint) {
    throw new Error("Blueprint config is not loaded");
  }
  if (!scoring) {
    throw new Error("Scoring config is not loaded");
  }
  if (!grader) {
    throw new Error("Grader config is not loaded");
  }
  return { blueprint, scoring, grader };
}

export function getTargetPaceByType(index: ContentIndex): Record<string, number> {
  const bp = index.configs.blueprint;
  const writingTask = (t: "build_a_sentence" | "write_email" | "academic_discussion") =>
    bp?.writing.tasks.find((task) => task.type === t);
  const bas = writingTask("build_a_sentence");
  const email = writingTask("write_email");
  const disc = writingTask("academic_discussion");
  const interview = bp?.speaking.tasks.find((task) => task.type === "interview");

  return {
    complete_the_words: 150,
    daily_life: 120,
    academic_passage: 300,
    build_a_sentence: bas ? Math.round(bas.time_limit_s / Math.max(1, bas.count)) : 35,
    write_email: email?.time_limit_s ?? 420,
    academic_discussion: disc?.time_limit_s ?? 600,
    interview: interview?.response_time_s ?? 45,
  };
}

export function normalizeCtwAnswers(raw: unknown): readonly (string | undefined)[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => (typeof v === "string" ? v : undefined));
  }
  if (raw && typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    const entries = Object.entries(rec)
      .map(([k, v]) => [Number(k), v] as const)
      .filter(([idx]) => Number.isInteger(idx) && idx >= 0);
    if (entries.length === 0) {
      return [];
    }
    const maxIdx = Math.max(...entries.map(([idx]) => idx));
    const arr: (string | undefined)[] = Array.from({ length: maxIdx + 1 });
    for (const [idx, val] of entries) {
      arr[idx] = typeof val === "string" ? val : undefined;
    }
    return arr;
  }
  return [];
}

export function normalizeMcqAnswers(
  raw: unknown,
): Readonly<Record<string, "A" | "B" | "C" | "D" | null | undefined>> {
  const out: Record<string, "A" | "B" | "C" | "D" | null | undefined> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return out;
  }
  for (const [qId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (val === "A" || val === "B" || val === "C" || val === "D" || val === null) {
      out[qId] = val;
    }
  }
  return out;
}

export function normalizeBasChunks(raw: unknown): readonly (string | null | undefined)[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => (typeof v === "string" ? v : null));
  }
  if (raw && typeof raw === "object") {
    const placed = (raw as { placedChunks?: unknown }).placedChunks;
    if (Array.isArray(placed)) {
      return placed.map((v) => (typeof v === "string" ? v : null));
    }
  }
  return [];
}

export function buildAnchorsForTask(index: ContentIndex, taskType: TaskType): AnchorItem[] {
  const anchors: AnchorItem[] = [];
  for (const item of index.itemsById.values()) {
    if (item.type === taskType && "anchors" in item && Array.isArray(item.anchors)) {
      for (const anchor of item.anchors) {
        anchors.push(anchor as AnchorItem);
      }
    }
  }
  return anchors;
}

function getLatestGradeMap(grades: readonly GradeRow[]): Map<string, GradeRow> {
  const map = new Map<string, GradeRow>();
  for (const g of grades) {
    const prev = map.get(g.responseId);
    if (!prev || g.createdAt >= prev.createdAt) {
      map.set(g.responseId, g);
    }
  }
  return map;
}

export function computeReportForSession(
  session: SessionRow,
  responses: readonly ResponseRow[],
  grades: readonly GradeRow[],
  index: ContentIndex,
): MockScoreReport | null {
  if (session.status !== "completed") {
    return null;
  }
  const scoringConfig = index.configs.scoring;
  if (!scoringConfig) {
    return null;
  }

  const plan = safeJsonParse<MockPlan | null>(session.resolvedMockJson, null);
  if (!plan) {
    return null;
  }

  const readingPath: ReadingPath = session.readingPath === "upper" ? "upper" : "lower";
  let stage2Items: ReadingItem[] = plan.resolvedStage2?.[readingPath] ?? [];
  if (stage2Items.length === 0 && session.mockId) {
    const mockDef = index.mocksById.get(session.mockId);
    if (mockDef && mockDef.kind === "fixed") {
      try {
        const itemsByIdObj: Record<string, Item> = Object.fromEntries(index.itemsById);
        stage2Items = resolveStage2Items(
          mockDef,
          readingPath,
          itemsByIdObj,
          index.configs.blueprint ?? undefined,
        );
      } catch {
        stage2Items = [];
      }
    }
  }

  const responsesByItem = new Map<string, ResponseRow[]>();
  for (const r of responses) {
    const list = responsesByItem.get(r.itemId) ?? [];
    list.push(r);
    responsesByItem.set(r.itemId, list);
  }

  const gradeByRespId = getLatestGradeMap(grades);
  const ctwAnswers: Record<string, readonly (string | undefined)[]> = {};
  const mcqAnswers: Record<
    string,
    Readonly<Record<string, "A" | "B" | "C" | "D" | null | undefined>>
  > = {};
  const readingTimingsMs: Record<string, number> = {};

  const readingItems = [...plan.reading.routerItems, ...stage2Items];
  for (const rItem of readingItems) {
    const itemResps = responsesByItem.get(rItem.id) ?? [];
    let totalMs = 0;
    for (const resp of itemResps) {
      totalMs += resp.timeMs;
      const parsed = safeJsonParse<unknown>(resp.answerJson, null);
      if (rItem.type === "complete_the_words") {
        ctwAnswers[rItem.id] = normalizeCtwAnswers(parsed);
      } else {
        const merged = { ...(mcqAnswers[rItem.id] ?? {}) };
        if (resp.questionId && typeof parsed === "string") {
          const opt = parsed;
          if (opt === "A" || opt === "B" || opt === "C" || opt === "D") {
            merged[resp.questionId] = opt;
          }
        } else {
          Object.assign(merged, normalizeMcqAnswers(parsed));
        }
        mcqAnswers[rItem.id] = merged;
      }
    }
    readingTimingsMs[rItem.id] = totalMs;
  }

  const buildASentenceEntries = plan.writing.buildASentenceItems.map((item) => {
    const resp = (responsesByItem.get(item.id) ?? [])[0];
    const parsed = resp ? safeJsonParse<unknown>(resp.answerJson, []) : [];
    return {
      item,
      placedChunks: normalizeBasChunks(parsed),
      timeMs: resp?.timeMs ?? 0,
    };
  });

  const emailResp = (responsesByItem.get(plan.writing.emailItem.id) ?? [])[0];
  const emailGradeRow = emailResp ? gradeByRespId.get(emailResp.id) : undefined;
  const emailGrade =
    emailGradeRow?.status === "succeeded"
      ? safeJsonParse<GradeResult | null>(emailGradeRow.resultJson, null)
      : null;
  const emailParsed = emailResp ? safeJsonParse<unknown>(emailResp.answerJson, "") : "";
  const emailText =
    typeof emailParsed === "string"
      ? emailParsed
      : String((emailParsed as { text?: unknown } | null)?.text ?? "");

  const discResp = (responsesByItem.get(plan.writing.academicDiscussionItem.id) ?? [])[0];
  const discGradeRow = discResp ? gradeByRespId.get(discResp.id) : undefined;
  const discGrade =
    discGradeRow?.status === "succeeded"
      ? safeJsonParse<GradeResult | null>(discGradeRow.resultJson, null)
      : null;
  const discParsed = discResp ? safeJsonParse<unknown>(discResp.answerJson, "") : "";
  const discText =
    typeof discParsed === "string"
      ? discParsed
      : String((discParsed as { text?: unknown } | null)?.text ?? "");

  const interviewItem = plan.speaking.interviewItem;
  const interviewResps = responsesByItem.get(interviewItem.id) ?? [];
  const interviewGrades: (GradeResult | null)[] = [null, null, null, null];
  const interviewTimingsMs: number[] = [0, 0, 0, 0];

  for (const resp of interviewResps) {
    const parsed = safeJsonParse<{ questionN?: number } | null>(resp.answerJson, null);
    const qN =
      parsed?.questionN ?? (Number(String(resp.questionId ?? "q1").replace(/^q/, "")) || 1);
    const idx = qN - 1;
    if (idx >= 0 && idx < 4) {
      interviewTimingsMs[idx] = resp.timeMs;
      const gRow = gradeByRespId.get(resp.id);
      if (gRow?.status === "succeeded") {
        interviewGrades[idx] = safeJsonParse<GradeResult | null>(gRow.resultJson, null);
      }
    }
  }

  const moduleTimings = safeJsonParse<Record<string, number>>(session.moduleTimingsJson, {});

  const input: MockScoreReportInput = {
    nowMs: session.endedAt ?? Date.now(),
    scoringConfig,
    targetPaceByType: getTargetPaceByType(index),
    reading: {
      routerItems: plan.reading.routerItems,
      stage2Items,
      path: readingPath,
      unscoredItemIds: plan.reading.unscoredItemIds,
      completeTheWordsAnswers: ctwAnswers,
      multipleChoiceAnswers: mcqAnswers,
      timingsMs: readingTimingsMs,
      moduleTimingsMs: {
        routerMs: moduleTimings.readingRouterMs ?? 0,
        stage2Ms: moduleTimings.readingStage2Ms ?? 0,
      },
    },
    writing: {
      buildASentence: buildASentenceEntries,
      email: {
        item: plan.writing.emailItem,
        grade: emailGrade,
        responseText: emailText,
      },
      academicDiscussion: {
        item: plan.writing.academicDiscussionItem,
        grade: discGrade,
        responseText: discText,
      },
    },
    speaking: {
      interview: {
        item: interviewItem,
        grades: interviewGrades,
        timingsMs: interviewTimingsMs,
      },
    },
  };

  return buildMockScoreReport(input);
}

export async function gradeSingleResponse(params: {
  repo: Repository;
  index: ContentIndex;
  response: ResponseRow;
  audioBuffer?: Buffer;
  audioMime?: string;
  bypassCache?: boolean;
}): Promise<GradeRow> {
  const { repo, index, response, audioBuffer, audioMime, bypassCache = false } = params;
  const item = index.itemsById.get(response.itemId);
  const graderStatus = getGraderModeStatus();

  if (!item) {
    return repo.createGrade({
      responseId: response.id,
      cacheKey: hashStringDeterministic(`${response.id}:${Date.now()}`),
      status: "failed",
      model: graderStatus.model,
      promptVersion: "v1",
      latencyMs: 0,
      tokensIn: 0,
      tokensOut: 0,
      errorMessage: `Item not found: ${response.itemId}`,
    });
  }

  const { scoring, grader: graderConfig } = requireConfigs(index);
  const anchors = buildAnchorsForTask(index, item.type);
  const grader = createGrader(graderConfig, scoring, anchors);
  const promptVersion = graderConfig.prompt_version;
  const payloadHash = hashStringDeterministic(response.answerJson);
  const cacheKey = computeGradeCacheKey({
    promptVersion,
    model: graderStatus.model,
    itemId: item.id,
    itemVersion: item.version,
    payloadHash,
  });

  const cached = !bypassCache ? repo.getGradeByCacheKey(cacheKey) : undefined;
  if (cached && cached.status === "succeeded") {
    return repo.createGrade({
      responseId: response.id,
      cacheKey,
      status: "succeeded",
      rubricScore: cached.rubricScore,
      resultJson: cached.resultJson,
      model: cached.model,
      promptVersion: cached.promptVersion,
      latencyMs: 0,
      tokensIn: 0,
      tokensOut: 0,
      rawResponse: cached.rawResponse,
      errorMessage: null,
    });
  }

  const parsedAnswer = safeJsonParse<unknown>(response.answerJson, {});
  const start = Date.now();
  try {
    let graded: GradeExecutionResult;

    if (item.type === "write_email") {
      const text =
        typeof parsedAnswer === "string"
          ? parsedAnswer
          : String((parsedAnswer as { text?: unknown }).text ?? "");
      graded = await grader.gradeEmail({
        item,
        responseText: text,
        timeUsedMs: response.timeMs,
      });
    } else if (item.type === "academic_discussion") {
      const text =
        typeof parsedAnswer === "string"
          ? parsedAnswer
          : String((parsedAnswer as { text?: unknown }).text ?? "");
      graded = await grader.gradeDiscussion({
        item,
        responseText: text,
        timeUsedMs: response.timeMs,
      });
    } else if (item.type === "interview") {
      const ansObj = (parsedAnswer ?? {}) as {
        transcript?: string;
        questionN?: number;
        durationMs?: number;
        silenceRatio?: number;
      };
      const qN =
        ansObj.questionN ?? (Number(String(response.questionId ?? "q1").replace(/^q/, "")) || 1);
      graded = await grader.gradeInterviewAnswer({
        item: item as InterviewItem,
        questionNumber: qN,
        transcript: ansObj.transcript,
        audioBase64: audioBuffer ? audioBuffer.toString("base64") : undefined,
        audioMimeType: audioMime,
        durationMs: ansObj.durationMs ?? response.timeMs,
        silenceRatio: ansObj.silenceRatio,
        transcriptOnly: !audioBuffer,
      });
    } else {
      throw new Error(`Unsupported constructed task type: ${item.type}`);
    }

    const latencyMs = graded.latencyMs || Date.now() - start;
    return repo.createGrade({
      responseId: response.id,
      cacheKey,
      status: "succeeded",
      rubricScore: graded.result.rubric_score,
      resultJson: JSON.stringify(graded.result),
      model: graded.model,
      promptVersion: graded.promptVersion,
      latencyMs,
      tokensIn: graded.tokensIn,
      tokensOut: graded.tokensOut,
      rawResponse: graded.rawResponse,
      errorMessage: null,
    });
  } catch (err) {
    return repo.createGrade({
      responseId: response.id,
      cacheKey,
      status: "failed",
      model: graderStatus.model,
      promptVersion,
      latencyMs: Date.now() - start,
      tokensIn: 0,
      tokensOut: 0,
      errorMessage: sanitizeErrorMessage(err),
    });
  }
}

export function buildObjectiveAttemptRecords(
  responses: readonly ResponseRow[],
  index: ContentIndex,
  sessionLabels?: ReadonlyMap<string, string>,
): ObjectiveAttemptRecord[] {
  const records: ObjectiveAttemptRecord[] = [];
  for (const r of responses) {
    const item = index.itemsById.get(r.itemId);
    if (!item) {
      continue;
    }
    const parsed = safeJsonParse<unknown>(r.answerJson, null);
    let correctCount: number | undefined;
    let totalCount: number | undefined;
    let isCorrect = Boolean(r.correct);

    if (item.type === "complete_the_words") {
      const scored = scoreCompleteTheWords(
        item as CompleteTheWordsItem,
        normalizeCtwAnswers(parsed),
      );
      correctCount = scored.score;
      totalCount = scored.maxScore;
      isCorrect = scored.score === scored.maxScore;
    } else if (item.type === "daily_life" || item.type === "academic_passage") {
      const mcItem = item as DailyLifeItem | AcademicPassageItem;
      const scored = scoreMultipleChoiceSet(mcItem.questions, normalizeMcqAnswers(parsed));
      correctCount = scored.score;
      totalCount = scored.maxScore;
      isCorrect = scored.score === scored.maxScore;
    } else if (item.type === "build_a_sentence") {
      const score = scoreBuildASentence(item as BuildASentenceItem, normalizeBasChunks(parsed));
      correctCount = score;
      totalCount = 1;
      isCorrect = score === 1;
    } else {
      continue;
    }

    records.push({
      itemId: item.id,
      taskType: item.type,
      tags: item.tags,
      difficulty: item.difficulty,
      isCorrect,
      timeSpentMs: r.timeMs,
      timestampMs: r.createdAt,
      correctCount,
      totalCount,
      sessionId: r.sessionId,
      sessionLabel: sessionLabels?.get(r.sessionId),
    });
  }
  return records;
}

export function buildConstructedAnalyticsData(
  responses: readonly ResponseRow[],
  grades: readonly GradeRow[],
  sessionLabels?: ReadonlyMap<string, string>,
): {
  constructedRecords: ConstructedGradeRecord[];
  errorAttempts: ErrorLogAttemptInput[];
} {
  const latestGrades = getLatestGradeMap(grades);
  const constructedRecords: ConstructedGradeRecord[] = [];
  const errorAttempts: ErrorLogAttemptInput[] = [];

  for (const r of responses) {
    if (
      r.taskType !== "write_email" &&
      r.taskType !== "academic_discussion" &&
      r.taskType !== "interview"
    ) {
      continue;
    }
    const grade = latestGrades.get(r.id);
    if (!grade || grade.status !== "succeeded") {
      continue;
    }
    const parsed = safeJsonParse<GradeResult | null>(grade.resultJson, null);
    if (!parsed) {
      continue;
    }
    const wordCount = parsed.text_stats?.words ?? 0;

    constructedRecords.push({
      attemptId: r.id,
      itemId: r.itemId,
      taskType: r.taskType,
      timestampMs: r.createdAt,
      rubricScore: parsed.rubric_score,
      estimatedTaskBand: parsed.estimated_task_band,
      dimensionScores: parsed.dimension_scores,
      wordCount,
      sessionId: r.sessionId,
      sessionLabel: sessionLabels?.get(r.sessionId),
    });

    errorAttempts.push({
      attemptId: r.id,
      itemId: r.itemId,
      taskType: r.taskType,
      timestampMs: r.createdAt,
      wordCount,
      errors: parsed.errors ?? [],
    });
  }

  return { constructedRecords, errorAttempts };
}

export function getAggregatedErrorRows(
  responses: readonly ResponseRow[],
  grades: readonly GradeRow[],
  sessionLabels?: ReadonlyMap<string, string>,
) {
  const { constructedRecords, errorAttempts } = buildConstructedAnalyticsData(
    responses,
    grades,
    sessionLabels,
  );
  const errorLog = aggregateErrorLog(errorAttempts);
  return { constructedRecords, errorLog };
}

export function getReadingWindowSec(prompt: string, settings: AppSettings): number {
  return computeReadingWindowSec(prompt, settings.interviewReadingWindow);
}

export function getServerContext() {
  const repo = getRepository();
  const content = loadServerContent();
  const settings = repo.getSettings();
  return { repo, content, settings };
}
