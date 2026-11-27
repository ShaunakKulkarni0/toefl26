import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as gradePost } from "@/app/api/grade/route";
import { POST as retryPost } from "@/app/api/grade/[gradeId]/retry/route";
import { POST as attemptPost } from "@/app/api/practice/attempt/route";
import { GET, POST } from "@/app/api/practice/items/route";
import { PATCH as sessionPatch } from "@/app/api/sessions/[id]/route";
import { POST as sessionsPost } from "@/app/api/sessions/route";
import { computeReportForSession } from "@/app/api/_shared";
import {
  ALL_KNOWN_SKILL_TAGS,
  ERROR_TAXONOMY,
  TASK_TYPES,
  getSkillTagMeta,
  parseCtwText,
  type BuildASentenceItem,
  type MockPlan,
  type MockScoreReport,
  type ReadingItem,
  type TaskType,
} from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { closeDb } from "@/server/db/db_client";
import { getRepository } from "@/server/db/db_repository";
import { getGraderModeStatus } from "@/server/grader/grader_factory";

interface TaskTypeProgress {
  total: number;
  solved: number;
  mastered: number;
  attempts: number;
  accuracyPct: number | null;
}

interface PracticeGetResponse {
  items: Array<{ id: string; type: TaskType }>;
  strategies: Record<string, string>;
  readingWindowConfig: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
  recentlySeenIds: string[];
  weakTags: string[];
  progress: {
    totalItems: number;
    solvedCount: number;
    masteredCount: number;
    solvedItemIds: string[];
    masteredItemIds: string[];
    byTaskType: Record<TaskType, TaskTypeProgress>;
    dueReviewCount: number;
  };
}

interface PracticePostResponse {
  items: unknown[];
  strategyMarkdown: string;
  readingWindowConfig: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "toefl26-practice-api-"));
const originalDataDir = process.env.DATA_DIR;
const originalGraderMode = process.env.GRADER_MODE;

beforeEach(() => {
  closeDb();
  process.env.DATA_DIR = tempDir;
  process.env.GRADER_MODE = "fake";
});

afterAll(() => {
  closeDb();
  process.env.DATA_DIR = originalDataDir;
  process.env.GRADER_MODE = originalGraderMode;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("skill tag humanization registry", () => {
  it("maps every Appendix A tag and error category to a plain-English label and description", () => {
    for (const tag of [...ALL_KNOWN_SKILL_TAGS, ...ERROR_TAXONOMY]) {
      const meta = getSkillTagMeta(tag);
      expect(meta.id).toBe(tag);
      expect(meta.label.trim().length).toBeGreaterThan(0);
      expect(meta.label.includes("_")).toBe(false);
      expect(meta.description.trim().length).toBeGreaterThan(10);
      expect(meta.group.trim().length).toBeGreaterThan(0);
    }
  });

  it("formats unknown custom tags cleanly without prefix noise", () => {
    const meta = getSkillTagMeta("bas_custom_cleft_clause");
    expect(meta.label).toBe("Custom Cleft Clause");
    expect(meta.group).toBe("Sentence Structure");
  });
});

describe("practice items & attempt API", () => {
  it("GET returns items, config, and progress summary across all 7 task types", async () => {
    const response = await GET();
    expect(response.status).toBe(200);

    const data = (await response.json()) as PracticeGetResponse;
    expect(Array.isArray(data.items)).toBe(true);
    expect(data.items.length).toBeGreaterThan(0);
    expect(typeof data.strategies).toBe("object");
    expect(data.strategies).not.toBeNull();
    expect(typeof data.readingWindowConfig.min_s).toBe("number");
    expect(typeof data.readingWindowConfig.max_s).toBe("number");
    expect(typeof data.readingWindowConfig.words_per_second).toBe("number");
    expect(Array.isArray(data.recentlySeenIds)).toBe(true);
    expect(Array.isArray(data.weakTags)).toBe(true);

    expect(data.progress.totalItems).toBeGreaterThan(0);
    expect(Array.isArray(data.progress.solvedItemIds)).toBe(true);
    expect(Array.isArray(data.progress.masteredItemIds)).toBe(true);
    expect(typeof data.progress.dueReviewCount).toBe("number");
    for (const type of TASK_TYPES) {
      expect(data.progress.byTaskType[type]).toBeDefined();
      expect(typeof data.progress.byTaskType[type].total).toBe("number");
    }
  });

  it("POST /api/practice/attempt persists objective score and updates GET progress", async () => {
    const getBefore = await GET();
    const beforeData = (await getBefore.json()) as PracticeGetResponse;
    const basItem = beforeData.items.find(
      (i): i is BuildASentenceItem => i.type === "build_a_sentence",
    );
    expect(basItem).toBeDefined();

    const attemptReq = new Request("http://localhost/api/practice/attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itemId: basItem!.id,
        taskType: "build_a_sentence",
        answer: basItem!.answer,
        timeMs: 12_000,
      }),
    });
    const attemptRes = await attemptPost(attemptReq);
    expect(attemptRes.status).toBe(200);

    const attemptPayload = (await attemptRes.json()) as {
      sessionId: string;
      responseId: string;
      score: number;
      maxScore: number;
      correct: boolean;
    };
    expect(attemptPayload.sessionId).toBeTruthy();
    expect(attemptPayload.correct).toBe(true);
    expect(attemptPayload.score).toBe(1);
    expect(attemptPayload.maxScore).toBe(1);

    const getAfter = await GET();
    const afterData = (await getAfter.json()) as PracticeGetResponse;
    expect(afterData.progress.solvedItemIds).toContain(basItem!.id);
    expect(afterData.progress.masteredItemIds).toContain(basItem!.id);
  });

  it("POST /api/practice/items returns academic_passage response at difficulty 4", async () => {
    const request = new Request("http://localhost/api/practice/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskType: "academic_passage",
        difficulty: 4,
        count: 2,
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const data = (await response.json()) as PracticePostResponse;
    expect(Array.isArray(data.items)).toBe(true);
    expect(data.items.length).toBeLessThanOrEqual(2);
    expect(typeof data.strategyMarkdown).toBe("string");
    expect(typeof data.readingWindowConfig.min_s).toBe("number");
  });

  it("POST /api/practice/items returns selected complete_the_words items with adaptive difficulty", async () => {
    const request = new Request("http://localhost/api/practice/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskType: "complete_the_words",
        difficulty: "adaptive",
        count: 2,
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const data = (await response.json()) as PracticePostResponse;
    expect(Array.isArray(data.items)).toBe(true);
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items.length).toBeLessThanOrEqual(2);
    expect(typeof data.strategyMarkdown).toBe("string");
    expect(typeof data.readingWindowConfig.min_s).toBe("number");
    for (const item of data.items) {
      expect(item).toBeDefined();
    }
  });
});

describe("grade API payload normalization", () => {
  it("POST /api/grade succeeds for write_email with canonical and legacy payloads", async () => {
    const listRes = await GET();
    const listData = (await listRes.json()) as PracticeGetResponse;
    const emailItem = listData.items.find((i) => i.type === "write_email");
    expect(emailItem).toBeDefined();

    const sampleEmail =
      "Dear Dr. Lin,\n\nCould I briefly meet with you tomorrow to confirm our lab data format? " +
      "I checked the shared folder and noticed two files use different column headers.\n\nBest regards,\nAlex";

    const canonicalRes = await gradePost(
      new Request("http://localhost/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: emailItem!.id,
          taskType: "write_email",
          origin: "app",
          answer: sampleEmail,
          timeMs: 95_000,
        }),
      }),
    );
    expect(canonicalRes.status).toBe(200);
    const canonicalData = (await canonicalRes.json()) as {
      status: string;
      result: { rubric_score: number } | null;
      sessionId: string;
    };
    expect(canonicalData.status).toBe("succeeded");
    expect(canonicalData.result).not.toBeNull();

    const legacyRes = await gradePost(
      new Request("http://localhost/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: canonicalData.sessionId,
          itemId: emailItem!.id,
          taskType: "write_email",
          origin: "practice",
          responseText: sampleEmail,
        }),
      }),
    );
    expect(legacyRes.status).toBe(200);
    const legacyData = (await legacyRes.json()) as {
      status: string;
      result: { rubric_score: number } | null;
    };
    expect(legacyData.status).toBe("succeeded");
    expect(legacyData.result).not.toBeNull();
  });

  it("POST /api/grade rejects empty write_email text with a 400 error", async () => {
    const listRes = await GET();
    const listData = (await listRes.json()) as PracticeGetResponse;
    const emailItem = listData.items.find((i) => i.type === "write_email");
    expect(emailItem).toBeDefined();

    const emptyRes = await gradePost(
      new Request("http://localhost/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: emailItem!.id,
          taskType: "write_email",
          origin: "app",
          answer: "   ",
        }),
      }),
    );
    expect(emptyRes.status).toBe(400);
  });
});

function buildReadingAnswersPayload(items: readonly ReadingItem[]) {
  const completeTheWords: Record<string, string[]> = {};
  const multipleChoice: Record<string, Record<string, "A" | "B" | "C" | "D">> = {};
  for (const item of items) {
    if (item.type === "complete_the_words") {
      completeTheWords[item.id] = parseCtwText(item.text).gaps.map((g) =>
        (g.acceptedAnswers[0] ?? "").slice(g.visible.length),
      );
    } else {
      const qs: Record<string, "A" | "B" | "C" | "D"> = {};
      for (const q of item.questions) {
        qs[q.id] = q.answer;
      }
      multipleChoice[item.id] = qs;
    }
  }
  return { completeTheWords, multipleChoice };
}

describe("mock session skip speaking completion", () => {
  it("completes and scores Reading + Writing immediately when Speaking is skipped", async () => {
    const createRes = await sessionsPost(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "mock", mockId: "mock-01" }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { sessionId: string; plan: MockPlan };
    expect(created.sessionId).toBeTruthy();

    const routerAnswers = buildReadingAnswersPayload(created.plan.reading.routerItems);
    const routerRes = await sessionPatch(
      new Request(`http://localhost/api/sessions/${created.sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "finish_reading_router",
          answers: { reading: routerAnswers },
        }),
      }),
      { params: Promise.resolve({ id: created.sessionId }) },
    );
    expect(routerRes.status).toBe(200);
    const routerData = (await routerRes.json()) as { stage2Items: ReadingItem[] };
    const stage2Answers = buildReadingAnswersPayload(routerData.stage2Items);

    const buildASentence: Record<string, string[]> = {};
    for (const bas of created.plan.writing.buildASentenceItems) {
      buildASentence[bas.id] = [...bas.answer];
    }

    const completeRes = await sessionPatch(
      new Request(`http://localhost/api/sessions/${created.sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete",
          currentPointer: { step: "test_end", slotIndex: 0, moduleStartedAtMs: {} },
          answers: {
            reading: {
              completeTheWords: {
                ...routerAnswers.completeTheWords,
                ...stage2Answers.completeTheWords,
              },
              multipleChoice: {
                ...routerAnswers.multipleChoice,
                ...stage2Answers.multipleChoice,
              },
            },
            writing: {
              buildASentence,
              email:
                "Dear Professor Rivera,\n\nI am writing to confirm our research presentation " +
                "time and request feedback on our preliminary dataset.\n\nBest,\nJordan",
              academicDiscussion:
                "Public study spaces remain essential because they offer structured peer " +
                "accountability and reliable quiet zones that many shared apartments lack. " +
                "Extending late-night library hours directly supports working students.",
            },
            speaking: { completedQuestions: [], audioIds: {}, transcripts: {} },
          },
        }),
      }),
      { params: Promise.resolve({ id: created.sessionId }) },
    );
    expect(completeRes.status).toBe(200);

    const completed = (await completeRes.json()) as {
      ok: boolean;
      session: { status: string };
      report: MockScoreReport;
    };
    expect(completed.ok).toBe(true);
    expect(completed.session.status).toBe("completed");
    expect(completed.report.reading?.router.scoredTotal).toBe(30);
    expect(completed.report.reading?.stage2.scoredTotal).toBe(20);
    expect(completed.report.reading?.totals.scoredTotal).toBe(50);
    expect(completed.report.reading?.stage2.scoredCorrect).toBe(20);
    expect(completed.report.reading?.band).toBeGreaterThanOrEqual(1);
    expect(completed.report.reading?.band).toBeLessThanOrEqual(6);
    expect(completed.report.writing?.band).toBeGreaterThanOrEqual(1);
    expect(completed.report.writing?.band).toBeLessThanOrEqual(6);
    expect(completed.report.speaking?.band).toBeNull();
    expect(completed.report.overall.band).toBeGreaterThanOrEqual(1);
    expect(completed.report.overall.isPartial).toBe(true);
    expect(completed.report.overall.availableSections).toEqual(["reading", "writing"]);

    // Legacy fixed-mock fallback: strip resolvedStage2 from session JSON and verify Stage 2 still scores
    const repo = getRepository();
    const { index } = loadServerContent();
    const savedSession = repo.getSession(created.sessionId)!;
    const strippedPlan = JSON.parse(savedSession.resolvedMockJson ?? "{}") as Record<
      string,
      unknown
    >;
    delete strippedPlan.resolvedStage2;
    const legacySession = { ...savedSession, resolvedMockJson: JSON.stringify(strippedPlan) };
    const legacyReport = computeReportForSession(
      legacySession,
      repo.listResponsesBySession(created.sessionId),
      repo.listGradesBySession(created.sessionId),
      index,
    );
    expect(legacyReport?.reading?.router.scoredTotal).toBe(30);
    expect(legacyReport?.reading?.stage2.scoredTotal).toBe(20);
    expect(legacyReport?.reading?.totals.scoredTotal).toBe(50);
    expect(legacyReport?.reading?.stage2.scoredCorrect).toBe(20);
  });
});

describe("grader mode status & fake-grade retry guard", () => {
  it("resolves getGraderModeStatus accurately from GEMINI_API_KEY and GRADER_MODE", () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    const prevMode = process.env.GRADER_MODE;
    try {
      process.env.GEMINI_API_KEY = "test-key";
      process.env.GEMINI_MODEL = "gemini-2.5-pro";
      process.env.GRADER_MODE = "fake";
      expect(getGraderModeStatus()).toEqual({
        mode: "fake",
        model: "fake-grader-v1",
        hasApiKey: true,
      });

      process.env.GRADER_MODE = "gemini";
      expect(getGraderModeStatus()).toEqual({
        mode: "gemini",
        model: "gemini-2.5-pro",
        hasApiKey: true,
      });

      process.env.GRADER_MODE = "";
      expect(getGraderModeStatus()).toEqual({
        mode: "gemini",
        model: "gemini-2.5-pro",
        hasApiKey: true,
      });

      process.env.GRADER_MODE = "gemini";
      process.env.GEMINI_API_KEY = "";
      expect(getGraderModeStatus()).toEqual({
        mode: "fake",
        model: "fake-grader-v1",
        hasApiKey: false,
      });
    } finally {
      process.env.GEMINI_API_KEY = prevKey;
      process.env.GEMINI_MODEL = prevModel;
      process.env.GRADER_MODE = prevMode;
    }
  });

  it("POST /api/grade/[gradeId]/retry on a fake grade returns 400 when Gemini is inactive", async () => {
    const listRes = await GET();
    const listData = (await listRes.json()) as PracticeGetResponse;
    const emailItem = listData.items.find((i) => i.type === "write_email");
    expect(emailItem).toBeDefined();

    const gradeRes = await gradePost(
      new Request("http://localhost/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: emailItem!.id,
          taskType: "write_email",
          origin: "app",
          answer:
            "Dear Professor,\n\nCould I reschedule tomorrow's lab presentation due to a conference " +
            "conflict? I can present Thursday instead.\n\nBest,\nAlex",
        }),
      }),
    );
    expect(gradeRes.status).toBe(200);
    const graded = (await gradeRes.json()) as { gradeId: string; model: string };
    expect(graded.model).toBe("fake-grader-v1");

    const retryRes = await retryPost(
      new Request(`http://localhost/api/grade/${graded.gradeId}/retry`, { method: "POST" }),
      { params: Promise.resolve({ gradeId: graded.gradeId }) },
    );
    expect(retryRes.status).toBe(400);
    const errPayload = (await retryRes.json()) as { error: string };
    expect(errPayload.error).toContain("GEMINI_API_KEY");
  });
});
