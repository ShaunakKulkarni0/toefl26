import { afterEach, describe, expect, it } from "vitest";
import {
  FakeGrader,
  type AcademicDiscussionItem,
  type GraderConfig,
  type GradeResult,
  type InterviewItem,
  type ScoringConfig,
  type WriteEmailItem,
} from "@/core";
import { createDbForPath, type DbHandle } from "@/server/db/db_client";
import { createRepository } from "@/server/db/db_repository";
import { GeminiGrader, type GeminiGenerateContentFn } from "@/server/grader/grader_gemini";

const graderConfigFixture: GraderConfig = {
  temperature: 0.1,
  top_p: 0.9,
  max_output_tokens: 2048,
  prompt_version: "v1.0",
  max_retries: 1,
  backoff_ms: 1,
  timeout_ms: 5000,
  cache_enabled: true,
  include_model_answer: true,
  few_shot_anchors: 1,
  double_grading: false,
};

const scoringConfigFixture: ScoringConfig = {
  rounding: "nearest_half",
  routing: {
    reading: { metric: "router_percent_correct", upper_threshold: 0.7 },
  },
  band_tables: {
    reading: { upper: [[0.0, 3.0]], lower: [[0.0, 1.0]] },
    writing: [[0, 1.0]],
    speaking_interview_only: [[0, 1.0]],
  },
  task_level_bands: {
    rubric_5: { "5": 6.0, "4": 5.0, "3": 4.0, "2": 3.0, "1": 2.0, "0": 1.0 },
  },
  overall: {
    method: "mean_of_available_sections",
    label_when_partial: "Partial",
  },
};

const emailItemFixture: WriteEmailItem = {
  id: "eml-0001",
  type: "write_email",
  version: 1,
  difficulty: 3,
  cefr: "B2",
  reviewed: true,
  topic: { domain: "campus", subject: "lab_schedule" },
  tags: ["email_request"],
  source: "original",
  author: "test",
  created: "2026-05-01",
  situation: "You need to ask your professor to reschedule a lab presentation.",
  category: "scheduling",
  relationship: "professor",
  recipient: "Professor Chen",
  to: "chen@university.edu",
  subject: "Request to reschedule lab presentation",
  goals: [
    "Explain why you cannot attend the Tuesday lab presentation",
    "Propose an alternative presentation time later in the week",
    "Offer to share your slides ahead of time for review",
  ],
  register: "formal",
  time_limit_s: 420,
  model_answers: [
    "Dear Professor Chen, I am writing to request rescheduling my Tuesday lab presentation...",
  ],
  grading_notes: "Expect polite academic register and all three goals.",
};

const discussionItemFixture: AcademicDiscussionItem = {
  id: "acd-0001",
  type: "academic_discussion",
  version: 1,
  difficulty: 3,
  cefr: "B2",
  reviewed: true,
  topic: { domain: "academic", subject: "remote_learning" },
  tags: ["acd_education"],
  source: "original",
  author: "test",
  created: "2026-05-01",
  course: "Education Policy 201",
  professor: {
    name: "Dr. Patel",
    post: "Should universities keep hybrid lecture options permanently?",
  },
  students: [
    {
      name: "Maya",
      post: "Hybrid lectures reduce long daily commutes and improve scheduling flexibility.",
    },
    {
      name: "Liam",
      post: "In-person attendance fosters spontaneous peer discussion and stronger focus.",
    },
  ],
  min_words: 100,
  time_limit_s: 600,
  grading_notes: "Reward original reasoning beyond commute flexibility and peer focus.",
  ideas_already_used: [
    "Hybrid lectures reduce long daily commutes and improve scheduling flexibility",
    "In-person attendance fosters spontaneous peer discussion",
  ],
};

const interviewItemFixture: InterviewItem = {
  id: "int-0001",
  type: "interview",
  version: 1,
  difficulty: 3,
  cefr: "B2",
  reviewed: true,
  topic: { domain: "campus", subject: "study_habits" },
  tags: ["int_personal"],
  source: "original",
  author: "test",
  created: "2026-05-01",
  scenario: "A university researcher is interviewing students about study spaces.",
  interviewer: { name: "Dr. Gomez" },
  questions: [
    { n: 1, function: "personal", text: "Where do you prefer to study on campus?" },
    { n: 2, function: "experience", text: "Describe a memorable group project." },
    { n: 3, function: "opinion", text: "Should libraries stay open 24 hours?" },
    { n: 4, function: "societal", text: "How will digital tools change campus libraries?" },
  ],
  response_time_s: 45,
  grading_notes: "Assess task coverage, coherence, vocabulary, and delivery.",
};

function makeValidGradeJson(rubricScore: number, quote = "Dear Professor Chen"): string {
  const payload: GradeResult = {
    rubric_score: rubricScore,
    estimated_task_band: 4.0,
    confidence: "high",
    borderline: null,
    dimension_scores: {
      task_fulfilment: rubricScore,
      coherence: rubricScore,
    },
    task_checklist: [{ requirement: "Address goals", met: "yes", evidence: quote }],
    errors: [
      {
        category: "word_choice",
        quote,
        problem: "Minor phrasing check",
        correction: quote,
        severity: "minor",
      },
      {
        category: "article",
        quote: "nonexistent hallucinated phrase",
        problem: "Should be stripped by postProcessGradeResult",
        correction: "fixed",
        severity: "minor",
      },
    ],
    strengths: ["Clear purpose."],
    priorities: ["Vary sentence openings."],
    model_answer: "Dear Professor Chen...",
    rater_notes: `Rated ${rubricScore}/5.`,
  };
  return JSON.stringify(payload);
}

describe("SQLite :memory: repository integration", () => {
  const openHandles: DbHandle[] = [];

  afterEach(() => {
    while (openHandles.length > 0) {
      openHandles.pop()?.sqlite.close();
    }
  });

  function setupRepo() {
    const handle = createDbForPath(":memory:");
    openHandles.push(handle);
    return createRepository(handle.db);
  }

  it("supports session recovery, response upsert, review queue, and token totals", () => {
    const repo = setupRepo();
    const now = Date.UTC(2026, 4, 15, 10, 0, 0);

    const created = repo.createSession({
      mode: "mock",
      mockId: "mock-01",
      seed: 123,
      blueprintSnapshotJson: JSON.stringify({ id: "2026-v1" }),
      startedAt: now,
    });
    expect(created.status).toBe("in_progress");

    const updatedSession = repo.updateSession(created.id, {
      readingPath: "upper",
      currentPointerJson: JSON.stringify({ section: "reading", index: 2 }),
      status: "completed",
      endedAt: now + 600_000,
    });
    expect(updatedSession?.readingPath).toBe("upper");
    expect(repo.getSession(created.id)?.status).toBe("completed");
    expect(repo.listSessions("mock")).toHaveLength(1);

    // Response upsert: initial insert then update for null and non-null questionId
    const r1 = repo.upsertResponse({
      sessionId: created.id,
      itemId: "bas-0001",
      itemVersion: 1,
      contentHash: "h1",
      taskType: "build_a_sentence",
      questionId: null,
      answerJson: JSON.stringify(["submitted"]),
      correct: false,
      timeMs: 12_000,
      changes: 1,
      createdAt: now,
    });
    const r1Updated = repo.upsertResponse({
      sessionId: created.id,
      itemId: "bas-0001",
      itemVersion: 1,
      contentHash: "h1",
      taskType: "build_a_sentence",
      questionId: null,
      answerJson: JSON.stringify(["submitted it"]),
      correct: true,
      timeMs: 15_000,
      changes: 2,
    });
    expect(r1Updated.id).toBe(r1.id);
    expect(r1Updated.correct).toBe(true);

    const r2 = repo.upsertResponse({
      sessionId: created.id,
      itemId: "rdl-0001",
      itemVersion: 1,
      contentHash: "h2",
      taskType: "daily_life",
      questionId: "q1",
      answerJson: JSON.stringify("A"),
      correct: false,
      timeMs: 20_000,
      changes: 0,
      createdAt: now + 1000,
    });
    expect(repo.listResponsesBySession(created.id)).toHaveLength(2);
    expect(repo.getRecentlySeenItemIds(7, now + 2000).sort()).toEqual(["bas-0001", "rdl-0001"]);

    // Grades & token totals
    repo.createGrade({
      responseId: r2.id,
      cacheKey: "cache-1",
      status: "graded",
      rubricScore: 4,
      resultJson: makeValidGradeJson(4),
      model: "fake-grader-v1",
      promptVersion: "v1.0",
      latencyMs: 12,
      tokensIn: 150,
      tokensOut: 200,
      createdAt: now + 2000,
    });
    expect(repo.getGradeByCacheKey("cache-1")?.rubricScore).toBe(4);
    expect(repo.listGradesBySession(created.id)).toHaveLength(1);
    expect(repo.getTokenUsageTotals()).toEqual({
      tokensIn: 150,
      tokensOut: 200,
      totalTokens: 350,
      count: 1,
    });

    // Review queue
    repo.upsertReviewItem({
      itemId: "rdl-0001",
      taskType: "daily_life",
      dueAt: now - 1000,
      intervalDays: 1,
      streak: 0,
    });
    expect(repo.listDueReviewItems(now)).toHaveLength(1);
    expect(repo.removeReviewItem("rdl-0001")).toBe(true);
    expect(repo.listAllReviewItems()).toHaveLength(0);
  });

  it("exports, wipes, and re-imports full database state atomically", () => {
    const repo = setupRepo();
    repo.updateSettings({ testDate: "2026-09-01", dailyCapMin: 120, theme: "dark" });
    const session = repo.createSession({
      mode: "practice",
      blueprintSnapshotJson: "{}",
    });
    const response = repo.upsertResponse({
      sessionId: session.id,
      itemId: "eml-0001",
      itemVersion: 1,
      contentHash: "abc",
      taskType: "write_email",
      answerJson: JSON.stringify({ text: "Dear Professor..." }),
      timeMs: 45_000,
      changes: 3,
    });
    repo.createItemReport("eml-0001", "Typo check");

    const exported = repo.exportAllData();
    expect(exported.sessions).toHaveLength(1);
    expect(exported.responses).toHaveLength(1);
    expect(exported.itemReports).toHaveLength(1);

    repo.deleteAllData();
    expect(repo.listSessions()).toHaveLength(0);
    expect(repo.listAllResponses()).toHaveLength(0);
    expect(repo.getSettings().testDate).toBeNull();

    repo.importAllData(exported);
    expect(repo.listSessions()).toHaveLength(1);
    expect(repo.listAllResponses()[0]?.id).toBe(response.id);
    expect(repo.getSettings().testDate).toBe("2026-09-01");
    expect(repo.getSettings().theme).toBe("dark");
    expect(repo.listItemReports()).toHaveLength(1);
  });
});

describe("FakeGrader and GeminiGrader integration", () => {
  it("runs FakeGrader across email, discussion repetition cap, interview, and tutor", async () => {
    const grader = new FakeGrader(graderConfigFixture, scoringConfigFixture);

    const emailRes = await grader.gradeEmail({
      item: emailItemFixture,
      responseText:
        "Dear Professor Chen,\n\n" +
        "I am writing to explain why i cannot attend the Tuesday lab presentation because of " +
        "a medical appointment. Could we reschedule to Thursday afternoon, which is an " +
        "alternative presentation time later in the week? I would be glad to share my slides " +
        "ahead of time for your review before the session. Please let me know if Thursday " +
        "works for your schedule.\n\nSincerely,\nAlex",
    });
    expect(emailRes.result.rubric_score).toBeGreaterThanOrEqual(3);
    expect(emailRes.result.errors.some((e) => e.quote === "i")).toBe(true);

    const repeatedAd = await grader.gradeDiscussion({
      item: discussionItemFixture,
      responseText:
        "I think hybrid lectures reduce long daily commutes and improve scheduling flexibility. " +
        "Reducing daily commutes helps flexibility. Also, in-person attendance fosters " +
        "spontaneous peer discussion and peer focus. For example, scheduling flexibility and " +
        "commutes matter because daily commutes reduce scheduling flexibility for students " +
        "every single semester across campus.",
    });
    expect(repeatedAd.result.contribution_check?.novelty).toBe("repeats_classmate");
    expect(repeatedAd.result.rubric_score).toBeLessThanOrEqual(3);

    const silentInterview = await grader.gradeInterviewAnswer({
      item: interviewItemFixture,
      questionNumber: 1,
      durationMs: 45_000,
      silenceRatio: 0.92,
      transcript: "",
    });
    expect(silentInterview.result.rubric_score).toBe(0);
    expect(silentInterview.result.estimated_task_band).toBe(1.0);

    const tutor = await grader.explain({
      item: emailItemFixture,
      question: "I think the key is wrong here — why?",
      gradeResult: emailRes.result,
    });
    expect(tutor.suggestReportItem).toBe(true);
  });

  it("handles GeminiGrader valid JSON, single retry, double failure, and double-grading", async () => {
    const validFn: GeminiGenerateContentFn = async () => ({
      text: makeValidGradeJson(4, "Dear Professor Chen"),
      tokensIn: 210,
      tokensOut: 140,
    });
    const validGrader = new GeminiGrader(graderConfigFixture, scoringConfigFixture, {
      model: "gemini-2.5-flash",
      generateContentFn: validFn,
    });
    const okRes = await validGrader.gradeEmail({
      item: emailItemFixture,
      responseText: "Dear Professor Chen, I am writing to request an alternative time.",
    });
    expect(okRes.result.rubric_score).toBe(4);
    expect(okRes.result.estimated_task_band).toBe(5.0);
    // Hallucinated error stripped by postProcessGradeResult
    expect(okRes.result.errors).toHaveLength(1);
    expect(okRes.tokensIn).toBe(210);
    expect(okRes.tokensOut).toBe(140);

    // Invalid JSON on attempt 1 -> retry succeeds on attempt 2
    let retryCallCount = 0;
    const retryFn: GeminiGenerateContentFn = async (req) => {
      retryCallCount += 1;
      if (retryCallCount === 1) {
        return { text: "{bad json", tokensIn: 100, tokensOut: 20 };
      }
      const lastPart = req.contents[req.contents.length - 1];
      expect(lastPart && "text" in lastPart ? lastPart.text : "").toContain(
        "failed JSON/schema validation",
      );
      return {
        text: makeValidGradeJson(5, "Dear Professor Chen"),
        tokensIn: 150,
        tokensOut: 120,
      };
    };
    const retryGrader = new GeminiGrader(graderConfigFixture, scoringConfigFixture, {
      model: "gemini-2.5-flash",
      generateContentFn: retryFn,
    });
    const retryRes = await retryGrader.gradeEmail({
      item: emailItemFixture,
      responseText: "Dear Professor Chen, please see my attached slides.",
    });
    expect(retryCallCount).toBe(2);
    expect(retryRes.result.rubric_score).toBe(5);
    expect(retryRes.tokensIn).toBe(250);
    expect(retryRes.tokensOut).toBe(140);

    // Double invalid JSON -> throws
    const alwaysBadGrader = new GeminiGrader(graderConfigFixture, scoringConfigFixture, {
      model: "gemini-2.5-flash",
      generateContentFn: async () => ({ text: "not-json", tokensIn: 50, tokensOut: 10 }),
    });
    await expect(
      alwaysBadGrader.gradeEmail({
        item: emailItemFixture,
        responseText: "Dear Professor Chen...",
      }),
    ).rejects.toThrow(/failed schema validation after retry/i);

    // Double-grading with divergence >= 2 runs 3rd call, takes median, and sets confidence "low"
    const scores = [5, 2, 4];
    let dgIdx = 0;
    const doubleGrader = new GeminiGrader(
      { ...graderConfigFixture, double_grading: true },
      scoringConfigFixture,
      {
        model: "gemini-2.5-flash",
        generateContentFn: async () => {
          const score = scores[dgIdx] ?? 3;
          dgIdx += 1;
          return {
            text: makeValidGradeJson(score, "Dear Professor Chen"),
            tokensIn: 100,
            tokensOut: 50,
          };
        },
      },
    );
    const dgRes = await doubleGrader.gradeEmail({
      item: emailItemFixture,
      responseText: "Dear Professor Chen, thank you for considering my request.",
    });
    expect(dgIdx).toBe(3);
    expect(dgRes.result.rubric_score).toBe(4);
    expect(dgRes.result.confidence).toBe("low");
    expect(dgRes.tokensIn).toBe(300);
    expect(dgRes.tokensOut).toBe(150);

    // Transient 503 on primary model falls back cleanly to configured fallbackModel
    const requestedModels: string[] = [];
    const fallbackGrader = new GeminiGrader(graderConfigFixture, scoringConfigFixture, {
      model: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.6-flash",
      generateContentFn: async (req) => {
        requestedModels.push(req.model);
        if (req.model === "gemini-4-hydrogen") {
          throw new Error("got status: 503 Service Unavailable");
        }
        return {
          text: makeValidGradeJson(4, "Dear Professor Chen"),
          tokensIn: 110,
          tokensOut: 60,
        };
      },
    });
    const fbRes = await fallbackGrader.gradeEmail({
      item: emailItemFixture,
      responseText: "Dear Professor Chen, thank you for reviewing this request.",
    });
    expect(requestedModels).toEqual([
      "gemini-4-hydrogen",
      "gemini-4-hydrogen",
      "gemini-3.6-flash",
    ]);
    expect(fbRes.model).toBe("gemini-3.6-flash");
    expect(fbRes.result.rubric_score).toBe(4);
  });
});
