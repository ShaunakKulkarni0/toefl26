import { describe, expect, it } from "vitest";
import {
  partitionScoredTotals,
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type McqQuestion,
} from "@/core";

const sampleCtwItem: CompleteTheWordsItem = {
  id: "ctw-0001",
  version: 1,
  type: "complete_the_words",
  difficulty: 3,
  cefr: "B2",
  topic: { domain: "academic", subject: "marine_biology" },
  tags: ["ctw_content_word"],
  source: "original",
  reviewed: true,
  author: "test",
  created: "2026-01-01",
  title: null,
  text: [
    "Kelp forests thrive in cold coastal waters around the world.",
    "This [[remarkable]] habitat [[depends]] on [[algae]] that [[analyzing|analysing]]",
    "data [[on]] [[color|colour]] shifts [[reveals]] [[clearly]] [[each]] [[year]].",
  ].join(" "),
};

const sampleQuestions: McqQuestion[] = [
  {
    id: "q1",
    subtype: "detail",
    stem: "What is the main focus?",
    options: { A: "Opt A", B: "Opt B", C: "Opt C", D: "Opt D" },
    answer: "B",
    explanation: "B is directly stated.",
    distractor_rationale: {
      A: "Too narrow.",
      C: "Contradicts text.",
      D: "Not mentioned.",
    },
  },
  {
    id: "q2",
    subtype: "inference",
    stem: "What can be inferred?",
    options: { A: "Opt A", B: "Opt B", C: "Opt C", D: "Opt D" },
    answer: "D",
    explanation: "D follows from paragraph 2.",
    distractor_rationale: {
      A: "Unsupported.",
      B: "Reversed cause.",
      C: "Out of scope.",
    },
  },
  {
    id: "q3",
    subtype: "purpose",
    stem: "Why mention the survey?",
    options: { A: "Opt A", B: "Opt B", C: "Opt C", D: "Opt D" },
    answer: "A",
    explanation: "A explains the example.",
    distractor_rationale: {
      B: "Wrong tone.",
      C: "Too broad.",
      D: "Irrelevant.",
    },
  },
];

const sampleBasItem: BuildASentenceItem = {
  id: "bas-0001",
  version: 1,
  type: "build_a_sentence",
  difficulty: 3,
  cefr: "B2",
  topic: { domain: "campus", subject: "scheduling" },
  tags: ["bas_embedded_question"],
  source: "original",
  reviewed: true,
  author: "test",
  created: "2026-01-01",
  speaker_a: { name: "Maya", line: "Did Leo say when the lab opens?" },
  speaker_b: { name: "You" },
  template: ["_", "_", "_", "_", "."],
  chunks: ["he", "didn't say", "when", "it opens", "did it"],
  answer: ["he", "didn't say", "when", "it opens"],
  alternate_answers: [["He", "didn't say", "when", "it opens"]],
  distractors: ["did it"],
  explanation: "Embedded questions use statement word order.",
};

describe("scoreCompleteTheWords", () => {
  it("scores exact, case-insensitive, trimmed, and alternative gap answers", () => {
    const result = scoreCompleteTheWords(sampleCtwItem, [
      "kable", // remarkable
      "ENDS", // depends (case-insensitive)
      "  gae ", // algae (trimmed)
      "ysing", // analysing (accepted alternative)
      "n", // on
      "lour", // colour (accepted alternative)
      "eals", // reveals
      "arly", // clearly
      "ch", // each
      "ar", // year
    ]);

    expect(result.score).toBe(10);
    expect(result.maxScore).toBe(10);
    expect(result.perGapCorrect).toEqual(Array(10).fill(true));
  });

  it("awards zero partial credit for near-misses, extra characters, or empty strings", () => {
    const result = scoreCompleteTheWords(sampleCtwItem, [
      "kabl", // 1 letter short
      "endss", // extra letter
      "g", // partial
      "yzing!", // punctuation mismatch
      "", // empty
      "   ", // whitespace only
      undefined, // missing
      "arly", // correct
      "ch", // correct
      "ar", // correct
    ]);

    expect(result.score).toBe(3);
    expect(result.maxScore).toBe(10);
    expect(result.perGapCorrect).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
  });

  it("scores empty response arrays as zero across all gaps", () => {
    const result = scoreCompleteTheWords(sampleCtwItem, []);
    expect(result.score).toBe(0);
    expect(result.maxScore).toBe(10);
    expect(result.perGapCorrect).toEqual(Array(10).fill(false));
  });
});

describe("scoreMultipleChoiceSet", () => {
  it("scores correct, wrong, null, and missing answers accurately", () => {
    const result = scoreMultipleChoiceSet(sampleQuestions, {
      q1: "B", // correct
      q2: "C", // wrong
      // q3 omitted
    });

    expect(result).toEqual({
      score: 1,
      maxScore: 3,
      perQuestionCorrect: {
        q1: true,
        q2: false,
        q3: false,
      },
    });
  });

  it("treats explicit null answers as incorrect", () => {
    const result = scoreMultipleChoiceSet(sampleQuestions, {
      q1: null,
      q2: "D",
      q3: "A",
    });

    expect(result.score).toBe(2);
    expect(result.perQuestionCorrect).toEqual({
      q1: false,
      q2: true,
      q3: true,
    });
  });
});

describe("partitionScoredTotals", () => {
  it("excludes unscored item IDs from scored totals and tracks them separately", () => {
    const partitioned = partitionScoredTotals(
      [
        { itemId: "ctw-0001", correct: 8, total: 10 },
        { itemId: "rdl-0001", correct: 2, total: 2 },
        { itemId: "rap-0001", correct: 4, total: 5 },
      ],
      ["rdl-0001"],
    );

    expect(partitioned).toEqual({
      scoredCorrect: 12,
      scoredTotal: 15,
      unscoredCorrect: 2,
      unscoredTotal: 2,
    });
  });

  it("handles empty unscored list", () => {
    const partitioned = partitionScoredTotals([{ itemId: "ctw-0001", correct: 7, total: 10 }], []);

    expect(partitioned).toEqual({
      scoredCorrect: 7,
      scoredTotal: 10,
      unscoredCorrect: 0,
      unscoredTotal: 0,
    });
  });
});

describe("scoreBuildASentence", () => {
  it("awards 1 for exact match, alternate answers, and case-insensitive first slot", () => {
    expect(scoreBuildASentence(sampleBasItem, ["he", "didn't say", "when", "it opens"])).toBe(1);
    expect(scoreBuildASentence(sampleBasItem, ["He", "didn't say", "when", "it opens"])).toBe(1);
    expect(scoreBuildASentence(sampleBasItem, [" HE ", "didn't say", "when", "it opens "])).toBe(
      1,
    );
  });

  it("matches distinct alternate_answers word orders", () => {
    const itemWithAlt: BuildASentenceItem = {
      ...sampleBasItem,
      template: ["I", "_", "_", "_", "."],
      chunks: ["usually", "study", "in the library", "rarely"],
      answer: ["usually", "study", "in the library"],
      alternate_answers: [["study", "usually", "in the library"]],
      distractors: ["rarely"],
    };

    expect(scoreBuildASentence(itemWithAlt, ["Study", "usually", "in the library"])).toBe(1);
  });

  it("returns 0 for wrong order, missing/empty slots, extra chunks, or placed distractor", () => {
    expect(scoreBuildASentence(sampleBasItem, ["he", "when", "didn't say", "it opens"])).toBe(0);
    expect(scoreBuildASentence(sampleBasItem, ["he", "didn't say", "when"])).toBe(0);
    expect(scoreBuildASentence(sampleBasItem, ["he", "didn't say", null, "it opens"])).toBe(0);
    expect(scoreBuildASentence(sampleBasItem, ["he", "didn't say", "   ", "it opens"])).toBe(0);
    expect(scoreBuildASentence(sampleBasItem, ["he", "didn't say", "when", "did it"])).toBe(0);
    expect(
      scoreBuildASentence(sampleBasItem, ["he", "didn't say", "when", "it opens", "did it"]),
    ).toBe(0);
  });

  it("scores 0-distractor 7-tile items and preserves legacy multi-word DB compatibility", () => {
    const wordTileItem: BuildASentenceItem = {
      ...sampleBasItem,
      template: ["Not only", "_", "_", "_", "_", "_", ",", "_", "the sensors also drifted."],
      chunks: ["temperatures", "fluctuate", "but", "did", "baseline", "the"],
      answer: ["did", "the", "baseline", "temperatures", "fluctuate", "but"],
      alternate_answers: [],
      distractors: [],
    };

    expect(
      scoreBuildASentence(wordTileItem, [
        "did",
        "the",
        "baseline",
        "temperatures",
        "fluctuate",
        "but",
      ]),
    ).toBe(1);
    expect(
      scoreBuildASentence(wordTileItem, [
        "the",
        "did",
        "baseline",
        "temperatures",
        "fluctuate",
        "but",
      ]),
    ).toBe(0);
    // Legacy 4-chunk saved response with multi-word chunks still validates cleanly
    expect(
      scoreBuildASentence(
        {
          ...sampleBasItem,
          template: ["Could you tell me", "_", "_", "_", "_", "_", "_", "."],
          chunks: ["posted", "be", "the", "when", "schedule", "will"],
          answer: ["when", "the", "schedule", "will", "be", "posted"],
          alternate_answers: [],
          distractors: [],
        },
        ["when", "the schedule", "will be", "posted"],
      ),
    ).toBe(1);
  });
});
