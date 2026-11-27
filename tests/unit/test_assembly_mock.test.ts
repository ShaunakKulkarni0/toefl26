import { describe, expect, it } from "vitest";
import {
  assembleAutoMock,
  buildMockPlan,
  type AutoMockDefinition,
  type BlueprintConfig,
  type Difficulty,
  type FixedMockDefinition,
  type Item,
} from "@/core";

function createBlueprintFixture(): BlueprintConfig {
  return {
    id: "default",
    section_order: ["reading", "writing", "speaking"],
    reading: {
      navigation: { within_module: "free", across_modules: "forward_only" },
      modules: {
        router: {
          time_limit_s: 1080,
          composition: [
            { type: "complete_the_words", count: 2 },
            { type: "daily_life", variants: ["short"], count: 1 },
            { type: "daily_life", variants: ["long", "text_chain"], count: 1 },
            { type: "academic_passage", questions: 5, count: 1 },
          ],
        },
        stage2: {
          time_limit_s: 720,
          composition: [
            { type: "complete_the_words", count: 1 },
            { type: "daily_life", variants: ["short"], count: 1 },
            { type: "daily_life", variants: ["long", "text_chain"], count: 1 },
            { type: "academic_passage", questions: 5, count: 1 },
          ],
        },
      },
      task_order_within_module: ["complete_the_words", "daily_life", "academic_passage"],
    },
    writing: {
      tasks: [
        { type: "build_a_sentence", count: 10, time_limit_s: 350 },
        { type: "write_email", count: 1, time_limit_s: 420 },
        { type: "academic_discussion", count: 1, time_limit_s: 600 },
      ],
    },
    speaking: {
      mic_check: true,
      tasks: [
        {
          type: "interview",
          count: 1,
          questions: 4,
          response_time_s: 45,
          prep_time_s: 0,
          reading_window: { min_s: 4, max_s: 10, words_per_second: 3 },
        },
      ],
    },
    practice_defaults: {
      complete_the_words_s: 165,
      daily_life_short_s: 90,
      daily_life_long_s: 180,
      daily_life_text_chain_s: 180,
      academic_passage_s: 300,
      build_a_sentence_s: 35,
      write_email_s: 420,
      academic_discussion_s: 600,
      interview_per_question_s: 45,
      email_target_words: [120, 150],
      email_target_sentences: [7, 12],
    },
    breaks: [],
  };
}

function makeMcq(id: string) {
  return {
    id,
    subtype: "detail" as const,
    stem: "Question stem?",
    options: { A: "A", B: "B", C: "C", D: "D" },
    answer: "A" as const,
    explanation: "A is correct.",
    distractor_rationale: { B: "No", C: "No", D: "No" },
  };
}

function makeCtw(idx: number, difficulty: Difficulty, subject: string, reviewed = true): Item {
  return {
    id: `ctw-${String(idx).padStart(4, "0")}`,
    version: 1,
    type: "complete_the_words",
    difficulty,
    cefr: "B2",
    topic: { domain: "academic", subject },
    tags: ["ctw_content_word"],
    source: "original",
    reviewed,
    author: "test",
    created: "2026-01-01",
    title: null,
    text: [
      "Intro sentence.",
      "[[one]] [[two]] [[three]] [[four]] [[five]]",
      "[[six]] [[seven]] [[eight]] [[nine]] [[ten]].",
    ].join(" "),
  };
}

function makeRdl(
  idx: number,
  variant: "short" | "long" | "text_chain",
  difficulty: Difficulty,
  subject: string,
  reviewed = true,
): Item {
  const qs =
    variant === "short"
      ? [makeMcq("q1"), makeMcq("q2")]
      : [makeMcq("q1"), makeMcq("q2"), makeMcq("q3")];
  return {
    id: `rdl-${String(idx).padStart(4, "0")}`,
    version: 1,
    type: "daily_life",
    variant,
    difficulty,
    cefr: "B2",
    topic: { domain: "daily_life", subject },
    tags: ["detail"],
    source: "original",
    reviewed,
    author: "test",
    created: "2026-01-01",
    time_limit_s: variant === "short" ? 90 : 180,
    stimulus: {
      genre: variant === "text_chain" ? "text_chain" : "notice",
      render: { body: "Sample notice text." },
      word_count: 3,
    },
    questions: qs,
  };
}

function makeRap(idx: number, difficulty: Difficulty, subject: string, reviewed = true): Item {
  return {
    id: `rap-${String(idx).padStart(4, "0")}`,
    version: 1,
    type: "academic_passage",
    difficulty,
    cefr: "B2",
    topic: { domain: "academic", subject },
    tags: ["detail"],
    source: "original",
    reviewed,
    author: "test",
    created: "2026-01-01",
    title: `Passage ${idx}`,
    passage: "Paragraph one.\n\nParagraph two.",
    questions: [makeMcq("q1"), makeMcq("q2"), makeMcq("q3"), makeMcq("q4"), makeMcq("q5")],
  };
}

function makeBas(idx: number, subject: string, reviewed = true): Item {
  return {
    id: `bas-${String(idx).padStart(4, "0")}`,
    version: 1,
    type: "build_a_sentence",
    difficulty: 3,
    cefr: "B2",
    topic: { domain: "campus", subject },
    tags: ["bas_passive"],
    source: "original",
    reviewed,
    author: "test",
    created: "2026-01-01",
    speaker_a: { name: "Alex", line: "Where is the report?" },
    speaker_b: { name: "You" },
    template: ["_", "_", "."],
    chunks: ["it", "was sent", "sending"],
    answer: ["it", "was sent"],
    alternate_answers: [],
    distractors: ["sending"],
    explanation: "Passive past.",
  };
}

function makeEmail(idx: number, subject: string, reviewed = true): Item {
  return {
    id: `eml-${String(idx).padStart(4, "0")}`,
    version: 1,
    type: "write_email",
    difficulty: 3,
    cefr: "B2",
    topic: { domain: "campus", subject },
    tags: ["email_request"],
    source: "original",
    reviewed,
    author: "test",
    created: "2026-01-01",
    situation: "Request a lab extension.",
    category: "request",
    relationship: "professor",
    recipient: "Prof. Kim",
    to: "kim@univ.edu",
    subject: "Lab Extension",
    goals: ["Explain delay", "Request 2 days", "Propose plan"],
    register: "formal",
    time_limit_s: 420,
    model_answers: [],
    grading_notes: "Polite formal request.",
  };
}

function makeDiscussion(idx: number, subject: string, reviewed = true): Item {
  return {
    id: `acd-${String(idx).padStart(4, "0")}`,
    version: 1,
    type: "academic_discussion",
    difficulty: 3,
    cefr: "B2",
    topic: { domain: "academic", subject },
    tags: ["acd_policy"],
    source: "original",
    reviewed,
    author: "test",
    created: "2026-01-01",
    course: "Urban Planning",
    professor: { name: "Dr. Vance", post: "Should cities ban cars downtown?" },
    students: [
      { name: "Maya", post: "Yes, transit improves air quality." },
      { name: "Liam", post: "No, small shops lose deliveries." },
    ],
    min_words: 100,
    time_limit_s: 600,
    grading_notes: "Add novel point.",
    ideas_already_used: ["air quality", "shop deliveries"],
  };
}

function makeInterview(idx: number, reviewed = true): Item {
  return {
    id: `int-${String(idx).padStart(4, "0")}`,
    version: 1,
    type: "interview",
    difficulty: 3,
    cefr: "B2",
    topic: { domain: "daily_life", subject: `int_subj_${idx}` },
    tags: ["int_personal"],
    source: "original",
    reviewed,
    author: "test",
    created: "2026-01-01",
    scenario: "Research study on study habits.",
    interviewer: { name: "Dr. Patel" },
    questions: [
      { n: 1, function: "personal", text: "Where do you study?", audio: null },
      { n: 2, function: "experience", text: "Describe a busy week.", audio: null },
      { n: 3, function: "opinion", text: "Do libraries still matter?", audio: null },
      { n: 4, function: "societal", text: "How will study spaces evolve?", audio: null },
    ],
    response_time_s: 45,
    grading_notes: "Clear progression.",
  };
}

function buildRichPool(): Item[] {
  const items: Item[] = [];
  let subjCounter = 1;
  const nextSubj = () => `subj_${subjCounter++}`;

  // CtW: 6 at diff 3, 4 at diff 2, 4 at diff 4
  for (let i = 1; i <= 6; i += 1) items.push(makeCtw(i, 3, nextSubj()));
  for (let i = 7; i <= 10; i += 1) items.push(makeCtw(i, 2, nextSubj()));
  for (let i = 11; i <= 14; i += 1) items.push(makeCtw(i, 4, nextSubj()));

  // RDL short: diff 3, 2, 4
  for (let i = 1; i <= 4; i += 1) items.push(makeRdl(i, "short", 3, nextSubj()));
  for (let i = 5; i <= 8; i += 1) items.push(makeRdl(i, "short", 2, nextSubj()));
  for (let i = 9; i <= 12; i += 1) items.push(makeRdl(i, "short", 4, nextSubj()));

  // RDL long/text_chain: diff 3, 2, 4
  for (let i = 13; i <= 16; i += 1) items.push(makeRdl(i, "long", 3, nextSubj()));
  for (let i = 17; i <= 20; i += 1) items.push(makeRdl(i, "text_chain", 2, nextSubj()));
  for (let i = 21; i <= 24; i += 1) items.push(makeRdl(i, "long", 4, nextSubj()));

  // RAP: diff 3, 2, 4
  for (let i = 1; i <= 4; i += 1) items.push(makeRap(i, 3, nextSubj()));
  for (let i = 5; i <= 8; i += 1) items.push(makeRap(i, 2, nextSubj()));
  for (let i = 9; i <= 12; i += 1) items.push(makeRap(i, 4, nextSubj()));

  // Writing & Speaking (with surplus for seed variation)
  for (let i = 1; i <= 18; i += 1) items.push(makeBas(i, nextSubj()));
  for (let i = 1; i <= 4; i += 1) items.push(makeEmail(i, nextSubj()));
  for (let i = 1; i <= 4; i += 1) items.push(makeDiscussion(i, nextSubj()));
  for (let i = 1; i <= 4; i += 1) items.push(makeInterview(i));

  // Unreviewed items that must never be picked
  items.push(makeCtw(999, 3, "unreviewed_subj", false));
  items.push(makeInterview(999, false));

  return items;
}

const baseAutoDef: AutoMockDefinition = {
  id: "auto-mock-01",
  kind: "auto",
  title: "Auto Mock",
  blueprint: "default",
  seed: 42,
  constraints: {
    avoid_recently_seen_days: 14,
    topic_diversity: true,
    difficulty_targets: {
      router: [3],
      stage2_lower: [1, 2],
      stage2_upper: [4, 5],
    },
  },
};

function collectAllMockIds(result: ReturnType<typeof assembleAutoMock>): string[] {
  const { sections } = result.mock;
  return [
    ...sections.reading.router,
    ...sections.reading.stage2_lower,
    ...sections.reading.stage2_upper,
    ...sections.writing.build_a_sentence,
    sections.writing.email,
    sections.writing.academic_discussion,
    sections.speaking.interview,
  ];
}

describe("assembleAutoMock", () => {
  const blueprint = createBlueprintFixture();

  it("produces identical item IDs for the same (autoDef, seed)", () => {
    const pool = buildRichPool();
    const run1 = assembleAutoMock(baseAutoDef, blueprint, pool, new Set(), 777);
    const run2 = assembleAutoMock(baseAutoDef, blueprint, pool, new Set(), 777);

    expect(run1.mock.sections).toEqual(run2.mock.sections);
    expect(run1.relaxedConstraints).toEqual([]);
  });

  it("varies selection order across different seeds", () => {
    const pool = buildRichPool();
    const runA = assembleAutoMock(baseAutoDef, blueprint, pool, new Set(), 101);
    const runB = assembleAutoMock(baseAutoDef, blueprint, pool, new Set(), 202);

    expect(collectAllMockIds(runA)).not.toEqual(collectAllMockIds(runB));
  });

  it("never duplicates item IDs across modules and excludes unreviewed items", () => {
    const pool = buildRichPool();
    const result = assembleAutoMock(baseAutoDef, blueprint, pool, new Set(), 123);
    const allIds = collectAllMockIds(result);

    expect(new Set(allIds).size).toBe(allIds.length);
    expect(allIds).not.toContain("ctw-0999");
    expect(allIds).not.toContain("int-0999");
  });

  it("logs constraint relaxations in exact order when pool is tight", () => {
    // Minimal exact-count pool where all items share one subject, are marked recently seen,
    // and have difficulty 5 while router targets [1].
    // Forces: recency -> topic_diversity -> difficulty_expanded_plus_minus_1
    // -> difficulty_unrestricted.
    const tightPool: Item[] = [
      // Router needs 2 CtW ([1]), stage2_lower needs 1 CtW ([1]), stage2_upper needs 1 CtW ([1]).
      // Put 4 CtW items all sharing subject "shared_subj" and all recently seen:
      makeCtw(1, 1, "shared_subj"), // picked in router via recency (diff 1, fresh subject)
      makeCtw(2, 1, "shared_subj"), // picked in router via topic_diversity (diff 1, dup subject)
      makeCtw(3, 2, "shared_subj"), // picked in stage2_lower via difficulty_expanded_plus_minus_1
      makeCtw(4, 5, "shared_subj"), // picked in stage2_upper via difficulty_unrestricted

      // RDL short: need 3 total (1 router, 1 lower, 1 upper)
      makeRdl(1, "short", 1, "shared_subj"),
      makeRdl(2, "short", 1, "shared_subj"),
      makeRdl(3, "short", 1, "shared_subj"),

      // RDL long: need 3 total
      makeRdl(4, "long", 1, "shared_subj"),
      makeRdl(5, "long", 1, "shared_subj"),
      makeRdl(6, "long", 1, "shared_subj"),

      // RAP: need 3 total
      makeRap(1, 1, "shared_subj"),
      makeRap(2, 1, "shared_subj"),
      makeRap(3, 1, "shared_subj"),

      // Writing & Speaking minimal exact counts
      ...Array.from({ length: 10 }, (_, i) => makeBas(i + 1, "shared_subj")),
      makeEmail(1, "shared_subj"),
      makeDiscussion(1, "shared_subj"),
      makeInterview(1),
    ];

    const recentlySeen = new Set(tightPool.map((item) => item.id));
    const tightAutoDef: AutoMockDefinition = {
      ...baseAutoDef,
      constraints: {
        avoid_recently_seen_days: 14,
        topic_diversity: true,
        difficulty_targets: {
          router: [1],
          stage2_lower: [1],
          stage2_upper: [1],
        },
      },
    };

    const result = assembleAutoMock(tightAutoDef, blueprint, tightPool, recentlySeen, 9);

    // Check that relaxation tiers appear in the documented order for CtW across the tight pool
    expect(result.relaxedConstraints).toContain("reading.router.complete_the_words:recency");
    expect(result.relaxedConstraints).toContain(
      "reading.router.complete_the_words:topic_diversity",
    );
    expect(result.relaxedConstraints).toContain(
      "reading.stage2_lower.complete_the_words:difficulty_expanded_plus_minus_1",
    );
    expect(result.relaxedConstraints).toContain(
      "reading.stage2_upper.complete_the_words:difficulty_unrestricted",
    );

    const reasonsOrder = result.relaxedConstraints.map((entry) => entry.split(":")[1]);
    const idxRecency = reasonsOrder.indexOf("recency");
    const idxTopic = reasonsOrder.indexOf("topic_diversity");
    const idxPlusMinus = reasonsOrder.indexOf("difficulty_expanded_plus_minus_1");
    const idxUnrestricted = reasonsOrder.indexOf("difficulty_unrestricted");

    expect(idxRecency).toBeGreaterThanOrEqual(0);
    expect(idxTopic).toBeGreaterThan(idxRecency);
    expect(idxPlusMinus).toBeGreaterThan(idxTopic);
    expect(idxUnrestricted).toBeGreaterThan(idxPlusMinus);
  });

  it("throws when reviewed items cannot satisfy blueprint counts", () => {
    const emptyPool: Item[] = [];
    expect(() => assembleAutoMock(baseAutoDef, blueprint, emptyPool, new Set(), 1)).toThrow(
      /Insufficient reviewed items/,
    );
  });

  it("populates resolvedStage2 lower and upper branches for fixed mocks in buildMockPlan", () => {
    const pool = buildRichPool();
    const assembled = assembleAutoMock(baseAutoDef, blueprint, pool, new Set(), 42);
    const fixedMock: FixedMockDefinition = { ...assembled.mock, kind: "fixed" };
    const itemsById: Record<string, Item> = Object.fromEntries(
      pool.map((item) => [item.id, item]),
    );

    const plan = buildMockPlan(fixedMock, itemsById, blueprint);
    expect(plan.resolvedStage2?.lower.map((i) => i.id)).toEqual(
      expect.arrayContaining(fixedMock.sections.reading.stage2_lower),
    );
    expect(plan.resolvedStage2?.upper.map((i) => i.id)).toEqual(
      expect.arrayContaining(fixedMock.sections.reading.stage2_upper),
    );
    expect(plan.resolvedStage2?.lower).toHaveLength(
      fixedMock.sections.reading.stage2_lower.length,
    );
    expect(plan.resolvedStage2?.upper).toHaveLength(
      fixedMock.sections.reading.stage2_upper.length,
    );
  });
});
