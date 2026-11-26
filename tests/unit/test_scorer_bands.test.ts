import { describe, expect, it } from "vitest";
import {
  computeOverallBand,
  computeReadingBand,
  computeSpeakingInterviewBand,
  computeTaskLevelBand,
  computeWritingBand,
  determineReadingPath,
  roundToNearestHalf,
  type ScoringConfig,
} from "@/core";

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
      upper: [
        [0.95, 6.0],
        [0.9, 5.5],
        [0.84, 5.0],
        [0.77, 4.5],
        [0.7, 4.0],
        [0.62, 3.5],
        [0.0, 3.0],
      ],
      lower: [
        [0.9, 4.5],
        [0.8, 4.0],
        [0.7, 3.5],
        [0.58, 3.0],
        [0.46, 2.5],
        [0.34, 2.0],
        [0.22, 1.5],
        [0.0, 1.0],
      ],
    },
    writing: [
      [19, 6.0],
      [17, 5.5],
      [15, 5.0],
      [13, 4.5],
      [11, 4.0],
      [9, 3.5],
      [7, 3.0],
      [5, 2.5],
      [3, 2.0],
      [1, 1.5],
      [0, 1.0],
    ],
    speaking_interview_only: [
      [19, 6.0],
      [17, 5.5],
      [15, 5.0],
      [13, 4.5],
      [11, 4.0],
      [9, 3.5],
      [7, 3.0],
      [5, 2.5],
      [3, 2.0],
      [1, 1.5],
      [0, 1.0],
    ],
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
    label_when_partial:
      "Estimated overall (Reading, Writing, Speaking-interview only; Listening not assessed)",
  },
};

describe("roundToNearestHalf", () => {
  it("rounds exact .25 and .75 ties up and values below ties down", () => {
    expect(roundToNearestHalf(4.24)).toBe(4.0);
    expect(roundToNearestHalf(4.25)).toBe(4.5);
    expect(roundToNearestHalf(4.74)).toBe(4.5);
    expect(roundToNearestHalf(4.75)).toBe(5.0);
    expect(roundToNearestHalf(5.75)).toBe(6.0);
  });

  it("clamps outputs to [1.0, 6.0]", () => {
    expect(roundToNearestHalf(-2.0)).toBe(1.0);
    expect(roundToNearestHalf(0.5)).toBe(1.0);
    expect(roundToNearestHalf(1.0)).toBe(1.0);
    expect(roundToNearestHalf(6.0)).toBe(6.0);
    expect(roundToNearestHalf(6.4)).toBe(6.0);
    expect(roundToNearestHalf(10.0)).toBe(6.0);
  });
});

describe("determineReadingPath", () => {
  it("routes below 0.70 to lower and >= 0.70 to upper", () => {
    expect(determineReadingPath(699, 1000, scoringConfigFixture)).toBe("lower");
    expect(determineReadingPath(700, 1000, scoringConfigFixture)).toBe("upper");
    expect(determineReadingPath(7, 10, scoringConfigFixture)).toBe("upper");
    expect(determineReadingPath(1, 1, scoringConfigFixture)).toBe("upper");
  });

  it("returns lower when routerTotal is 0 or negative", () => {
    expect(determineReadingPath(0, 0, scoringConfigFixture)).toBe("lower");
    expect(determineReadingPath(5, -1, scoringConfigFixture)).toBe("lower");
  });
});

describe("computeReadingBand", () => {
  it("uses upper band thresholds when path is upper", () => {
    expect(computeReadingBand(19, 20, "upper", scoringConfigFixture)).toBe(6.0);
    expect(computeReadingBand(18, 20, "upper", scoringConfigFixture)).toBe(5.5);
    expect(computeReadingBand(17, 20, "upper", scoringConfigFixture)).toBe(5.0);
    expect(computeReadingBand(16, 20, "upper", scoringConfigFixture)).toBe(4.5);
    expect(computeReadingBand(14, 20, "upper", scoringConfigFixture)).toBe(4.0);
    expect(computeReadingBand(13, 20, "upper", scoringConfigFixture)).toBe(3.5);
    expect(computeReadingBand(0, 20, "upper", scoringConfigFixture)).toBe(3.0);
    expect(computeReadingBand(0, 0, "upper", scoringConfigFixture)).toBe(3.0);
  });

  it("uses lower band thresholds when path is lower", () => {
    expect(computeReadingBand(18, 20, "lower", scoringConfigFixture)).toBe(4.5);
    expect(computeReadingBand(16, 20, "lower", scoringConfigFixture)).toBe(4.0);
    expect(computeReadingBand(14, 20, "lower", scoringConfigFixture)).toBe(3.5);
    expect(computeReadingBand(12, 20, "lower", scoringConfigFixture)).toBe(3.0);
    expect(computeReadingBand(10, 20, "lower", scoringConfigFixture)).toBe(2.5);
    expect(computeReadingBand(7, 20, "lower", scoringConfigFixture)).toBe(2.0);
    expect(computeReadingBand(5, 20, "lower", scoringConfigFixture)).toBe(1.5);
    expect(computeReadingBand(0, 20, "lower", scoringConfigFixture)).toBe(1.0);
    expect(computeReadingBand(0, 0, "lower", scoringConfigFixture)).toBe(1.0);
  });
});

describe("computeWritingBand", () => {
  it("maps BaS (0..10) + Email (0..5) + AD (0..5) across 0..20", () => {
    expect(computeWritingBand(0, 0, 0, scoringConfigFixture)).toBe(1.0);
    expect(computeWritingBand(1, 0, 0, scoringConfigFixture)).toBe(1.5);
    expect(computeWritingBand(5, 3, 2, scoringConfigFixture)).toBe(3.5); // 10 -> 3.5
    expect(computeWritingBand(5, 3, 3, scoringConfigFixture)).toBe(4.0); // 11 -> 4.0
    expect(computeWritingBand(7, 4, 4, scoringConfigFixture)).toBe(5.0); // 15 -> 5.0
    expect(computeWritingBand(9, 4, 4, scoringConfigFixture)).toBe(5.5); // 17 -> 5.5
    expect(computeWritingBand(10, 5, 4, scoringConfigFixture)).toBe(6.0); // 19 -> 6.0
    expect(computeWritingBand(10, 5, 5, scoringConfigFixture)).toBe(6.0); // 20 -> 6.0
  });

  it("clamps negative component scores to 0", () => {
    expect(computeWritingBand(-5, -2, -1, scoringConfigFixture)).toBe(1.0);
  });
});

describe("computeSpeakingInterviewBand", () => {
  it("maps 4 interview question scores (0..20) to band thresholds", () => {
    expect(computeSpeakingInterviewBand([0, 0, 0, 0], scoringConfigFixture)).toBe(1.0);
    expect(computeSpeakingInterviewBand([1, 1, 1, 0], scoringConfigFixture)).toBe(2.0);
    expect(computeSpeakingInterviewBand([3, 3, 3, 2], scoringConfigFixture)).toBe(4.0);
    expect(computeSpeakingInterviewBand([4, 4, 4, 3], scoringConfigFixture)).toBe(5.0);
    expect(computeSpeakingInterviewBand([5, 5, 5, 4], scoringConfigFixture)).toBe(6.0);
    expect(computeSpeakingInterviewBand([5, 5, 5, 5], scoringConfigFixture)).toBe(6.0);
  });

  it("treats negative scores as 0", () => {
    expect(computeSpeakingInterviewBand([-3, -1, 0, 0], scoringConfigFixture)).toBe(1.0);
  });
});

describe("computeTaskLevelBand", () => {
  it("maps 0..5 rubric scores and clamps out-of-range inputs", () => {
    expect(computeTaskLevelBand(0, scoringConfigFixture)).toBe(1.0);
    expect(computeTaskLevelBand(1, scoringConfigFixture)).toBe(2.0);
    expect(computeTaskLevelBand(2, scoringConfigFixture)).toBe(3.0);
    expect(computeTaskLevelBand(3, scoringConfigFixture)).toBe(4.0);
    expect(computeTaskLevelBand(4, scoringConfigFixture)).toBe(5.0);
    expect(computeTaskLevelBand(5, scoringConfigFixture)).toBe(6.0);
    expect(computeTaskLevelBand(-2, scoringConfigFixture)).toBe(1.0);
    expect(computeTaskLevelBand(8, scoringConfigFixture)).toBe(6.0);
    expect(computeTaskLevelBand(3.6, scoringConfigFixture)).toBe(5.0);
  });
});

describe("computeOverallBand", () => {
  it("returns null band with partial label when no sections are present", () => {
    expect(computeOverallBand({}, scoringConfigFixture)).toEqual({
      band: null,
      availableSections: [],
      isPartial: true,
      label: scoringConfigFixture.overall.label_when_partial,
    });

    expect(
      computeOverallBand(
        { reading: null, listening: null, writing: null, speaking: null },
        scoringConfigFixture,
      ),
    ).toEqual({
      band: null,
      availableSections: [],
      isPartial: true,
      label: scoringConfigFixture.overall.label_when_partial,
    });
  });

  it("computes rounded mean and sets partial label when fewer than 4 sections exist", () => {
    // (5.0 + 4.5 + 4.0) / 3 = 4.5
    expect(
      computeOverallBand(
        { reading: 5.0, writing: 4.5, speaking: 4.0, listening: null },
        scoringConfigFixture,
      ),
    ).toEqual({
      band: 4.5,
      availableSections: ["reading", "writing", "speaking"],
      isPartial: true,
      label: scoringConfigFixture.overall.label_when_partial,
    });

    // (4.5 + 5.0) / 2 = 4.75 -> 5.0
    expect(computeOverallBand({ reading: 4.5, writing: 5.0 }, scoringConfigFixture)).toEqual({
      band: 5.0,
      availableSections: ["reading", "writing"],
      isPartial: true,
      label: scoringConfigFixture.overall.label_when_partial,
    });
  });

  it("marks isPartial false when all 4 sections are provided", () => {
    expect(
      computeOverallBand(
        { reading: 5.5, listening: 5.0, writing: 5.0, speaking: 5.5 },
        scoringConfigFixture,
      ),
    ).toEqual({
      band: 5.5, // 5.25 -> 5.5
      availableSections: ["reading", "listening", "writing", "speaking"],
      isPartial: false,
      label: "Estimated overall band",
    });
  });
});
