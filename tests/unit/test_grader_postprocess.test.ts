import { describe, expect, it } from "vitest";
import { postProcessGradeResult, type GradeResult, type ScoringConfig } from "@/core";

const scoringConfigFixture: ScoringConfig = {
  rounding: "nearest_half",
  routing: {
    reading: {
      metric: "router_percent_correct",
      upper_threshold: 0.7,
    },
  },
  band_tables: {
    reading: {
      upper: [[0.0, 3.0]],
      lower: [[0.0, 1.0]],
    },
    writing: [[0, 1.0]],
    speaking_interview_only: [[0, 1.0]],
  },
  task_level_bands: {
    rubric_5: {
      "5": 6.0,
      "4": 5.0,
      "3": 4.0,
      "2": 3.0,
      "1": 2.0,
      "0": 1.0,
    },
  },
  overall: {
    method: "mean_of_available_sections",
    label_when_partial: "Partial estimate",
  },
};

function makeBaseGrade(overrides: Partial<GradeResult> = {}): GradeResult {
  return {
    rubric_score: 4,
    estimated_task_band: 1.0,
    confidence: "high",
    borderline: null,
    dimension_scores: {
      task_fulfilment: 4,
      coherence: 4,
    },
    task_checklist: [{ requirement: "Goal 1", met: "yes", evidence: "ok" }],
    errors: [],
    strengths: ["Clear structure."],
    priorities: ["Add specific detail."],
    model_answer: "Sample model answer.",
    rater_notes: "Solid response.",
    ...overrides,
  };
}

describe("postProcessGradeResult", () => {
  it("strips unverified error quotes while keeping whitespace/case-normalized matches", () => {
    const responseText = "Dear Professor Lee,\n\nI am writing  to   request an extension.";
    const raw = makeBaseGrade({
      errors: [
        {
          category: "preposition",
          quote: "writing to request",
          problem: "Valid normalized quote",
          correction: "writing to ask for",
          severity: "minor",
        },
        {
          category: "spelling",
          quote: "PROFESSOR LEE",
          problem: "Case-insensitive quote match",
          correction: "Professor Lee",
          severity: "minor",
        },
        {
          category: "article",
          quote: "this phrase never appeared in the text",
          problem: "Hallucinated quote",
          correction: "fixed",
          severity: "major",
        },
      ],
    });

    const processed = postProcessGradeResult(raw, {
      taskType: "write_email",
      responseText,
      scoringConfig: scoringConfigFixture,
      includeModelAnswer: true,
    });

    expect(processed.errors).toHaveLength(2);
    expect(processed.errors.map((e) => e.quote)).toEqual(["writing to request", "PROFESSOR LEE"]);
  });

  it("recomputes text_stats in code and maps rubric_score to task band", () => {
    const responseText = "One two three. Four five! Six seven eight nine?";
    const raw = makeBaseGrade({
      rubric_score: 5,
      estimated_task_band: 2.5,
      text_stats: { words: 999, sentences: 99 },
      delivery: {
        transcript: "should be stripped",
        words: 10,
        words_per_minute: 100,
        filler_count: 0,
        long_pauses: 0,
        pronunciation_notes: [],
      },
    });

    const processed = postProcessGradeResult(raw, {
      taskType: "write_email",
      responseText,
      scoringConfig: scoringConfigFixture,
      includeModelAnswer: false,
    });

    expect(processed.text_stats).toEqual({ words: 9, sentences: 3 });
    expect(processed.delivery).toBeUndefined();
    expect(processed.estimated_task_band).toBe(6.0);
    expect(processed.model_answer).toBeNull();
  });

  it("caps academic_discussion rubric_score at 3 when contribution_check repeats_classmate", () => {
    const raw = makeBaseGrade({
      rubric_score: 5,
      contribution_check: {
        opinion: true,
        reasoning: true,
        example: true,
        novelty: "repeats_classmate",
        evidence: "Repeats Maya's argument about commute times.",
      },
    });

    const processed = postProcessGradeResult(raw, {
      taskType: "academic_discussion",
      responseText: "I agree that shorter commutes save time every day.",
      scoringConfig: scoringConfigFixture,
    });

    expect(processed.rubric_score).toBe(3);
    expect(processed.estimated_task_band).toBe(4.0);
  });

  it("recomputes interview delivery words and WPM, ignoring [pause] markers", () => {
    const raw = makeBaseGrade({
      rubric_score: 4,
      dimension_scores: {
        fluency_pace: 4,
        pronunciation_intelligibility: 4,
      },
      delivery: {
        transcript: "I usually study [pause 1.2s] at the campus library every morning.",
        words: 999,
        words_per_minute: 999,
        filler_count: 1,
        long_pauses: 1,
        pronunciation_notes: [],
      },
    });

    const processed = postProcessGradeResult(raw, {
      taskType: "interview",
      responseText: "",
      scoringConfig: scoringConfigFixture,
      durationMs: 30_000,
      transcriptOnly: true,
    });

    expect(processed.text_stats).toBeUndefined();
    expect(processed.delivery?.words).toBe(9);
    expect(processed.delivery?.words_per_minute).toBe(18);
    expect(processed.dimension_scores.pronunciation_intelligibility).toBeNull();
    expect(processed.delivery?.pronunciation_notes).toEqual([
      "Graded from transcript only; pronunciation could not be assessed.",
    ]);
    expect(processed.estimated_task_band).toBe(5.0);
  });

  it("short-circuits to deterministic score 0 when silenceRatio > 0.8", () => {
    const raw = makeBaseGrade({
      rubric_score: 5,
      errors: [
        {
          category: "fluency_pausing",
          quote: "anything",
          problem: "Should be discarded",
          correction: "none",
          severity: "minor",
        },
      ],
    });

    const processed = postProcessGradeResult(raw, {
      taskType: "interview",
      responseText: "noise",
      scoringConfig: scoringConfigFixture,
      durationMs: 45_000,
      silenceRatio: 0.85,
    });

    expect(processed.rubric_score).toBe(0);
    expect(processed.estimated_task_band).toBe(1.0);
    expect(processed.delivery?.words).toBe(0);
    expect(processed.delivery?.words_per_minute).toBe(0);
    expect(processed.errors).toEqual([]);
    expect(processed.rater_notes).toBe("No speech detected in recording.");
  });
});
