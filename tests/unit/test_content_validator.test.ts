import { describe, expect, it } from "vitest";
import { validateContentBank, type RawContentBank } from "@/core";
import { validateContentBankFromDisk } from "@/core/content/content_fs";

function makeValidCtwYaml(id = "ctw-0001", textOverride?: string): string {
  const defaultText = [
    "Marine biologists have long studied coastal kelp ecosystems along temperate shores.",
    "This [[remarkable]] habitat [[depends]] on [[microscopic]] algae [[that]] thrive [[inside]]",
    "cold [[ocean]] currents [[every]] single [[year]] without [[human]] help.",
    "Dense underwater forests shelter young fish and absorb excess carbon during violent winter",
    "storms along rocky coastlines around the northern hemisphere. Careful seasonal monitoring",
    "consistently reveals how gradually warming waters alter fragile marine food webs.",
  ].join(" ");

  const text = textOverride ?? defaultText;
  return [
    `id: ${id}`,
    "version: 1",
    "type: complete_the_words",
    "difficulty: 3",
    "cefr: B2",
    "topic:",
    "  domain: academic",
    "  subject: marine_biology",
    "tags: [ctw_content_word]",
    "source: original",
    "reviewed: true",
    "author: test",
    'created: "2026-01-01"',
    "title: null",
    `text: "${text.replace(/"/g, '\\"')}"`,
  ].join("\n");
}

function makeMcqYamlBlock(
  id: string,
  subtype: string,
  stem: string,
  answer: "A" | "B" | "C" | "D",
  highlight?: { start: string; end: string },
): string[] {
  const lines = [`  - id: ${id}`, `    subtype: ${subtype}`, `    stem: "${stem}"`];
  if (highlight) {
    lines.push(
      "    highlight:",
      `      start_phrase: "${highlight.start}"`,
      `      end_phrase: "${highlight.end}"`,
    );
  }
  lines.push(
    "    options:",
    '      A: "Option alpha"',
    '      B: "Option beta"',
    '      C: "Option gamma"',
    '      D: "Option delta"',
    `    answer: ${answer}`,
    '    explanation: "Matches passage details."',
    "    distractor_rationale:",
  );
  for (const key of ["A", "B", "C", "D"] as const) {
    if (key !== answer) {
      lines.push(`      ${key}: "Incorrect option ${key}."`);
    }
  }
  return lines;
}

function makeValidRdlYaml(opts?: {
  id?: string;
  variant?: "short" | "long" | "text_chain";
  questionCount?: number;
  declaredWordCount?: number;
}): string {
  const id = opts?.id ?? "rdl-0001";
  const variant = opts?.variant ?? "short";
  const qCount = opts?.questionCount ?? (variant === "short" ? 2 : 3);
  const wordCount = opts?.declaredWordCount ?? 15;
  const qs: string[] = [];
  const answers = ["A", "B", "C"] as const;
  for (let i = 0; i < qCount; i += 1) {
    qs.push(
      ...makeMcqYamlBlock(
        `q${i + 1}`,
        "detail",
        `Detail question ${i + 1}?`,
        answers[i % 3] ?? "A",
      ),
    );
  }

  return [
    `id: ${id}`,
    "version: 1",
    "type: daily_life",
    `variant: ${variant}`,
    "difficulty: 2",
    "cefr: B1",
    "topic:",
    "  domain: campus",
    "  subject: library_hours",
    "tags: [detail]",
    "source: original",
    "reviewed: true",
    "author: test",
    'created: "2026-01-01"',
    "time_limit_s: 90",
    "stimulus:",
    "  genre: notice",
    `  word_count: ${wordCount}`,
    "  render:",
    '    title: "Library Notice"',
    '    body: "The main campus science library closes early Friday for maintenance."',
    "questions:",
    ...qs,
  ].join("\n");
}

function makeValidRapYaml(opts?: {
  id?: string;
  passage?: string;
  questionsLines?: string[];
}): string {
  const id = opts?.id ?? "rap-0001";
  const p1 =
    "Urban heat islands develop when dense concrete surfaces absorb solar radiation throughout " +
    "the afternoon and release thermal energy slowly after sunset across major metropolitan " +
    "districts. Engineers measure substantial temperature differences between downtown plazas " +
    "and nearby rural valleys during summer heat waves in temperate climates worldwide.";
  const p2 =
    "Municipal planners increasingly install reflective roof coatings and expand shaded street " +
    "canopies to reduce peak cooling demand during humid August afternoons. Field studies in " +
    "several coastal cities demonstrate that vegetated corridors lower surface temperatures " +
    "while improving pedestrian comfort along busy transit routes.";
  const p3 =
    "Economic evaluations further indicate that cool pavement initiatives offset maintenance " +
    "budgets by extending asphalt longevity under intense ultraviolet exposure. Consequently, " +
    "regional agencies now combine satellite thermal mapping with neighborhood tree-planting " +
    "grants to prioritize vulnerable blocks efficiently.";

  const passage = opts?.passage ?? `${p1}\n\n${p2}\n\n${p3}`;
  const defaultQuestions = [
    ...makeMcqYamlBlock("q1", "main_idea", "What is the main topic of the passage?", "A"),
    ...makeMcqYamlBlock("q2", "detail", "According to paragraph 3, what extends asphalt?", "B"),
    ...makeMcqYamlBlock("q3", "detail", "According to paragraph 1, what absorbs solar?", "C"),
    ...makeMcqYamlBlock("q4", "detail", "According to paragraph 2, why plant canopies?", "D"),
    ...makeMcqYamlBlock("q5", "inference", "What can be inferred about urban planning?", "A"),
  ];

  const indentedPassage = passage
    .split("\n")
    .map((line) => (line.length > 0 ? `  ${line}` : ""))
    .join("\n");

  return [
    `id: ${id}`,
    "version: 1",
    "type: academic_passage",
    "difficulty: 3",
    "cefr: B2",
    "topic:",
    "  domain: academic",
    "  subject: urban_climate",
    "tags: [main_idea, detail]",
    "source: original",
    "reviewed: true",
    "author: test",
    'created: "2026-01-01"',
    'title: "Mitigating Urban Heat Islands"',
    "passage: |",
    indentedPassage,
    "questions:",
    ...(opts?.questionsLines ?? defaultQuestions),
  ].join("\n");
}

function makeValidBasYaml(opts?: {
  id?: string;
  chunks?: string[];
  answer?: string[];
  alternateAnswers?: string[][];
  distractors?: string[];
}): string {
  const id = opts?.id ?? "bas-0001";
  const chunks = opts?.chunks ?? ["she", "asked", "whether", "the bus", "did"];
  const answer = opts?.answer ?? ["she", "asked", "whether", "the bus"];
  const alt = opts?.alternateAnswers ?? [];
  const distractors = opts?.distractors ?? ["did"];
  return [
    `id: ${id}`,
    "version: 1",
    "type: build_a_sentence",
    "difficulty: 3",
    "cefr: B2",
    "topic:",
    "  domain: campus",
    "  subject: transit",
    "tags: [bas_embedded_question]",
    "source: original",
    "reviewed: true",
    "author: test",
    'created: "2026-01-01"',
    "speaker_a:",
    '  name: "Noah"',
    '  line: "What did Maya ask the driver?"',
    "speaker_b:",
    '  name: "You"',
    'template: ["_", "_", "_", "_", "was on time."]',
    `chunks: ${JSON.stringify(chunks)}`,
    `answer: ${JSON.stringify(answer)}`,
    `alternate_answers: ${JSON.stringify(alt)}`,
    `distractors: ${JSON.stringify(distractors)}`,
    'explanation: "Embedded yes/no clauses use whether without do-support."',
  ].join("\n");
}

function makeValidInterviewYaml(opts?: { id?: string; q1Audio?: string | null }): string {
  const id = opts?.id ?? "int-0001";
  const audioLine =
    opts?.q1Audio === undefined ? "    audio: null" : `    audio: ${JSON.stringify(opts.q1Audio)}`;
  return [
    `id: ${id}`,
    "version: 1",
    "type: interview",
    "difficulty: 3",
    "cefr: B2",
    "topic:",
    "  domain: daily_life",
    "  subject: commuting",
    "tags: [int_personal]",
    "source: original",
    "reviewed: true",
    "author: test",
    'created: "2026-01-01"',
    'scenario: "A university transit survey interviews students about daily commutes."',
    "interviewer:",
    '  name: "Dr. Morales"',
    "questions:",
    "  - n: 1",
    "    function: personal",
    '    text: "How do you usually travel to campus each morning?"',
    audioLine,
    "  - n: 2",
    "    function: experience",
    '    text: "Tell me about a time a transit delay affected your schedule."',
    "  - n: 3",
    "    function: opinion",
    '    text: "Do you think universities should subsidize public bus passes?"',
    "  - n: 4",
    "    function: societal",
    '    text: "How might autonomous shuttles change campus life over the next decade?"',
    "response_time_s: 45",
    'grading_notes: "Check topical development across all 4 questions."',
  ].join("\n");
}

function baseBank(overrides?: Partial<RawContentBank>): RawContentBank {
  return {
    items: [],
    mocks: [],
    ...overrides,
  };
}

describe("validateContentBank (fixture-based)", () => {
  it("reports YAML syntax errors with exact file and 1-based line number", () => {
    const brokenYaml = [
      "id: ctw-0001",
      "version: 1",
      "type: complete_the_words",
      'text: "unclosed quote',
      "difficulty: 3",
    ].join("\n");

    const report = validateContentBank(
      baseBank({
        items: [{ filePath: "content/items/reading/ctw-0001.yaml", content: brokenYaml }],
      }),
    );

    expect(report.errorCount).toBeGreaterThan(0);
    const syntaxIssue = report.issues.find((i) => i.code === "yaml_syntax_error");
    expect(syntaxIssue).toBeDefined();
    expect(syntaxIssue?.severity).toBe("error");
    expect(syntaxIssue?.file).toBe("content/items/reading/ctw-0001.yaml");
    expect(syntaxIssue?.line).toBeGreaterThanOrEqual(4);
  });

  it("errors when CtW gap count is not 10", () => {
    const nineGapText = [
      "Marine biologists study coastal kelp ecosystems along temperate shores.",
      "This [[remarkable]] habitat [[depends]] on [[microscopic]] algae [[that]] thrive",
      "inside [[cold]] ocean [[currents]] every [[single]] year [[without]] human",
      "[[help]] along rocky coastlines across the northern hemisphere during winter storms",
      "and seasonal monitoring reveals gradual changes in coastal marine food webs.",
    ].join(" ");
    // 9 gaps: remarkable, depends, microscopic, that, cold, currents, single, without, help
    const report = validateContentBank(
      baseBank({
        items: [{ filePath: "ctw-0001.yaml", content: makeValidCtwYaml("ctw-0001", nineGapText) }],
      }),
    );

    expect(report.issues.some((i) => i.code === "ctw_gap_count" && i.severity === "error")).toBe(
      true,
    );
  });

  it("errors when a CtW gap appears in sentence 1", () => {
    const gapInFirstSentence = [
      "Marine [[biologists]] study coastal kelp ecosystems along temperate shores.",
      "This [[remarkable]] habitat [[depends]] on [[microscopic]] algae [[that]] thrive",
      "[[inside]] cold [[ocean]] currents [[every]] single [[year]] without [[human]] help.",
      "Dense underwater forests shelter young fish and absorb excess carbon during winter storms",
      "along rocky coastlines around the northern hemisphere with careful seasonal monitoring.",
    ].join(" ");

    const report = validateContentBank(
      baseBank({
        items: [
          { filePath: "ctw-0001.yaml", content: makeValidCtwYaml("ctw-0001", gapInFirstSentence) },
        ],
      }),
    );

    expect(
      report.issues.some((i) => i.code === "ctw_gap_in_first_sentence" && i.severity === "error"),
    ).toBe(true);
  });

  it("errors when a CtW gap is a 1-letter word", () => {
    const oneLetterGap = [
      "Marine biologists have long studied coastal kelp ecosystems along temperate shores.",
      "This [[a]] habitat [[depends]] on [[microscopic]] algae [[that]] thrive [[inside]]",
      "cold [[ocean]] currents [[every]] single [[year]] without [[human]] [[help]].",
      "Dense underwater forests shelter young fish and absorb excess carbon during winter storms",
      "along rocky coastlines around the northern hemisphere with careful seasonal monitoring.",
    ].join(" ");

    const report = validateContentBank(
      baseBank({
        items: [
          {
            filePath: "ctw-0001.yaml",
            content: makeValidCtwYaml("ctw-0001", oneLetterGap),
          },
        ],
      }),
    );

    expect(
      report.issues.some((i) => i.code === "ctw_single_letter_gap" && i.severity === "error"),
    ).toBe(true);
  });

  it("errors on RDL variant vs question count mismatch", () => {
    const rdlMismatch = makeValidRdlYaml({
      id: "rdl-0001",
      variant: "short",
      questionCount: 3, // short requires 2
      declaredWordCount: 15,
    });

    const report = validateContentBank(
      baseBank({
        items: [{ filePath: "rdl-0001.yaml", content: rdlMismatch }],
      }),
    );

    expect(
      report.issues.some(
        (i) => i.code === "rdl_question_count_mismatch" && i.severity === "error",
      ),
    ).toBe(true);
  });

  it("errors when RDL declared word_count differs by >10%", () => {
    const rdlWordMismatch = makeValidRdlYaml({
      id: "rdl-0001",
      variant: "short",
      questionCount: 2,
      declaredWordCount: 40, // actual is ~15
    });

    const report = validateContentBank(
      baseBank({
        items: [{ filePath: "rdl-0001.yaml", content: rdlWordMismatch }],
      }),
    );

    expect(
      report.issues.some((i) => i.code === "rdl_word_count_mismatch" && i.severity === "error"),
    ).toBe(true);
  });

  it("errors when RAP highlight span is missing from passage", () => {
    const questions = [
      ...makeMcqYamlBlock("q1", "main_idea", "Main idea?", "A"),
      ...makeMcqYamlBlock("q2", "detail", "Detail?", "B", {
        start: "nonexistent phrase in text",
        end: "also missing",
      }),
      ...makeMcqYamlBlock("q3", "inference", "Inference?", "C"),
    ];

    const report = validateContentBank(
      baseBank({
        items: [
          {
            filePath: "rap-0001.yaml",
            content: makeValidRapYaml({ id: "rap-0001", questionsLines: questions }),
          },
        ],
      }),
    );

    expect(
      report.issues.some((i) => i.code === "rap_highlight_not_found" && i.severity === "error"),
    ).toBe(true);
  });

  it("warns when RAP q2..qN follow ascending paragraph order", () => {
    const ascendingQuestions = [
      ...makeMcqYamlBlock("q1", "main_idea", "What is the main topic?", "A"),
      ...makeMcqYamlBlock("q2", "detail", "According to paragraph 1, what develops?", "B"),
      ...makeMcqYamlBlock("q3", "detail", "According to paragraph 2, what do planners do?", "C"),
      ...makeMcqYamlBlock("q4", "detail", "According to paragraph 3, what do budgets show?", "D"),
      ...makeMcqYamlBlock("q5", "inference", "In paragraph 3, what do agencies combine?", "A"),
    ];

    const report = validateContentBank(
      baseBank({
        items: [
          {
            filePath: "rap-0001.yaml",
            content: makeValidRapYaml({ id: "rap-0001", questionsLines: ascendingQuestions }),
          },
        ],
      }),
    );

    expect(
      report.issues.some(
        (i) => i.code === "rap_ascending_question_order" && i.severity === "warning",
      ),
    ).toBe(true);
  });

  it("errors on Build a Sentence chunk and alternate_answers multiset mismatches", () => {
    const basMismatch = makeValidBasYaml({
      id: "bas-0001",
      chunks: ["she", "asked", "whether", "wrong_chunk", "did"],
      answer: ["she", "asked", "whether", "the bus"],
      alternateAnswers: [["she", "asked", "if", "the bus"]],
      distractors: ["did"],
    });

    const report = validateContentBank(
      baseBank({
        items: [{ filePath: "bas-0001.yaml", content: basMismatch }],
      }),
    );

    expect(
      report.issues.some(
        (i) => i.code === "bas_chunk_multiset_mismatch" && i.severity === "error",
      ),
    ).toBe(true);
    expect(
      report.issues.some(
        (i) => i.code === "bas_alternate_multiset_mismatch" && i.severity === "error",
      ),
    ).toBe(true);
  });

  it("errors when an Interview question provides a non-null audio value", () => {
    const badAudio = makeValidInterviewYaml({
      id: "int-0001",
      q1Audio: "prompts/q1.mp3",
    });

    const report = validateContentBank(
      baseBank({
        items: [{ filePath: "int-0001.yaml", content: badAudio }],
      }),
    );

    expect(report.errorCount).toBeGreaterThan(0);
    expect(
      report.issues.some(
        (i) =>
          i.severity === "error" &&
          (i.code === "int_audio_not_supported_v1" || i.message.includes("audio")),
      ),
    ).toBe(true);
  });

  it("errors when a fixed mock references an unreviewed item", () => {
    const unreviewedCtw = makeValidCtwYaml("ctw-0001").replace(
      "reviewed: true",
      "reviewed: false",
    );
    const fixedMock = [
      "id: mock-01",
      "kind: fixed",
      'title: "Mock 01"',
      "blueprint: default",
      "sections:",
      "  reading:",
      "    router: [ctw-0001]",
      "    stage2_lower: [ctw-0001]",
      "    stage2_upper: [ctw-0001]",
      "    unscored: []",
      "  writing:",
      "    build_a_sentence: [bas-0001]",
      "    email: eml-0001",
      "    academic_discussion: acd-0001",
      "  speaking:",
      "    interview: int-0001",
    ].join("\n");

    const report = validateContentBank(
      baseBank({
        items: [{ filePath: "ctw-0001.yaml", content: unreviewedCtw }],
        mocks: [{ filePath: "mock-01.yaml", content: fixedMock }],
      }),
    );

    expect(
      report.issues.some((i) => i.code === "mock_unreviewed_item" && i.severity === "error"),
    ).toBe(true);
  });

  it("errors on duplicate item IDs across files", () => {
    const itemA = makeValidCtwYaml("ctw-0001");
    const itemB = makeValidCtwYaml("ctw-0001");

    const report = validateContentBank(
      baseBank({
        items: [
          { filePath: "dir1/ctw-0001.yaml", content: itemA },
          { filePath: "dir2/ctw-0001.yaml", content: itemB },
        ],
      }),
    );

    expect(
      report.issues.some((i) => i.code === "duplicate_item_id" && i.severity === "error"),
    ).toBe(true);
  });

  it("warns on near-duplicate items of the same task type", () => {
    const sharedPrefix = [
      "Marine biologists have long studied coastal kelp ecosystems along temperate shores.",
      "This [[remarkable]] habitat [[depends]] on [[microscopic]] algae [[that]] thrive",
      "[[inside]] cold [[ocean]] currents [[every]] single [[year]] without [[human]] help.",
      "Dense underwater forests shelter young fish and absorb excess carbon during violent winter",
      "storms along rocky coastlines around the northern hemisphere.",
      "Careful seasonal monitoring consistently reveals how gradually warming waters alter",
      "fragile coastal marine food webs across",
    ].join(" ");
    const text1 = `${sharedPrefix} temperate regions.`;
    const text2 = `${sharedPrefix} polar regions.`;

    const report = validateContentBank(
      baseBank({
        items: [
          { filePath: "ctw-0001.yaml", content: makeValidCtwYaml("ctw-0001", text1) },
          { filePath: "ctw-0002.yaml", content: makeValidCtwYaml("ctw-0002", text2) },
        ],
      }),
    );

    expect(
      report.issues.some((i) => i.code === "near_duplicate_item" && i.severity === "warning"),
    ).toBe(true);
  });
});

describe("validateContentBankFromDisk", () => {
  it("validates the repository content bank with zero errors", () => {
    const report = validateContentBankFromDisk(process.cwd());
    expect(report.errorCount).toBe(0);
  });
});
