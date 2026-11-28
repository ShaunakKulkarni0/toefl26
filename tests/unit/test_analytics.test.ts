import { describe, expect, it } from "vitest";
import {
  aggregateErrorLog,
  buildRecommendations,
  classifySkillStat,
  computeConstructedTrends,
  computeDailyActivity28d,
  computeDifficultyHeatmap,
  computeSmoothedAccuracy,
  computeTagStats,
  computeTaskTypeProgressSeries,
  computeTaskTypeStandings,
  computeTopWeaknesses,
  computeWilsonLowerBound90,
  type ErrorLogAttemptInput,
  type ObjectiveAttemptRecord,
} from "@/core";

const DAY_MS = 86_400_000;

describe("analytics_stats", () => {
  it("computes Laplace-smoothed accuracy (correct + 1) / (attempts + 2) with clamping", () => {
    expect(computeSmoothedAccuracy(0, 0)).toBeCloseTo(0.5, 6);
    expect(computeSmoothedAccuracy(8, 10)).toBeCloseTo(9 / 12, 6);
    expect(computeSmoothedAccuracy(-3, 5)).toBeCloseTo(1 / 7, 6);
    expect(computeSmoothedAccuracy(12, 5)).toBeCloseTo(6 / 7, 6);
  });

  it("computes 90% Wilson lower bound monotonically and returns 0 for <= 0 attempts", () => {
    expect(computeWilsonLowerBound90(0, 0)).toBe(0);
    expect(computeWilsonLowerBound90(1, -2)).toBe(0);

    const lb10 = computeWilsonLowerBound90(10, 10);
    const lb11 = computeWilsonLowerBound90(11, 11);
    expect(lb10).toBeGreaterThan(0.78);
    expect(lb10).toBeLessThan(0.8);
    expect(lb11).toBeGreaterThanOrEqual(0.8);

    expect(computeWilsonLowerBound90(8, 10)).toBeGreaterThan(computeWilsonLowerBound90(6, 10));
  });

  it("classifies skill stats according to §10.2 thresholds", () => {
    expect(
      classifySkillStat({
        attempts: 4,
        accuracy: 1,
        smoothedAccuracy: 5 / 6,
        wilsonLB: 0.59,
        medianTimeMs: 30_000,
        targetTimeMs: 60_000,
      }),
    ).toBe("insufficient_data");

    expect(
      classifySkillStat({
        attempts: 11,
        accuracy: 1,
        smoothedAccuracy: 12 / 13,
        wilsonLB: computeWilsonLowerBound90(11, 11),
        medianTimeMs: 50_000,
        targetTimeMs: 60_000,
      }),
    ).toBe("strength");

    expect(
      classifySkillStat({
        attempts: 6,
        accuracy: 0.5,
        smoothedAccuracy: computeSmoothedAccuracy(3, 6),
        wilsonLB: computeWilsonLowerBound90(3, 6),
        medianTimeMs: 40_000,
        targetTimeMs: 60_000,
      }),
    ).toBe("weakness");

    expect(
      classifySkillStat({
        attempts: 6,
        accuracy: 0.833,
        smoothedAccuracy: computeSmoothedAccuracy(5, 6),
        wilsonLB: computeWilsonLowerBound90(5, 6),
        medianTimeMs: 80_000,
        targetTimeMs: 60_000,
      }),
    ).toBe("speed_issue");

    expect(
      classifySkillStat({
        attempts: 6,
        accuracy: 5 / 6,
        smoothedAccuracy: computeSmoothedAccuracy(5, 6),
        wilsonLB: computeWilsonLowerBound90(5, 6),
        medianTimeMs: 55_000,
        targetTimeMs: 60_000,
      }),
    ).toBe("developing");
  });

  it("aggregates tag stats, difficulty heatmap, and 28-day activity", () => {
    const now = Date.UTC(2026, 4, 28, 12, 0, 0);
    const records: ObjectiveAttemptRecord[] = [
      ...Array.from({ length: 11 }, (_, idx) => ({
        itemId: `bas-${idx}`,
        taskType: "build_a_sentence",
        tags: ["bas_passive"],
        difficulty: 2,
        isCorrect: true,
        timeSpentMs: 30_000,
        timestampMs: now - idx * DAY_MS,
      })),
      ...Array.from({ length: 5 }, (_, idx) => ({
        itemId: `rdl-${idx}`,
        taskType: "daily_life",
        tags: ["inference"],
        difficulty: 4,
        isCorrect: idx < 2,
        timeSpentMs: 70_000,
        timestampMs: now - idx * DAY_MS,
      })),
    ];

    const stats = computeTagStats(records, { build_a_sentence: 45_000, daily_life: 90_000 });
    const passive = stats.find((s) => s.tag === "bas_passive");
    const inference = stats.find((s) => s.tag === "inference");
    expect(passive?.status).toBe("strength");
    expect(inference?.status).toBe("weakness");

    const heatmap = computeDifficultyHeatmap(records);
    expect(heatmap).toHaveLength(2);
    expect(heatmap[0]?.taskType).toBe("build_a_sentence");
    expect(heatmap[0]?.accuracy).toBe(1);
    expect(heatmap[1]?.taskType).toBe("daily_life");
    expect(heatmap[1]?.accuracy).toBeCloseTo(0.4, 5);

    const activity = computeDailyActivity28d(
      [
        { timestampMs: now, timeSpentMs: 90 * 60_000 },
        { timestampMs: now - DAY_MS, timeSpentMs: 30 * 60_000 },
      ],
      now,
      60,
    );
    expect(activity).toHaveLength(28);
    expect(activity[27]?.activeMinutes).toBeCloseTo(90, 5);
    expect(activity[27]?.cappedMinutes).toBe(60);
    expect(activity[27]?.goalMet).toBe(true);
    expect(activity[26]?.goalMet).toBe(false);
  });
});

describe("analytics_error_log_and_recommendations", () => {
  it("computes error log rate/100w, newest-first instances, and rising/falling trends", () => {
    const baseMs = Date.UTC(2026, 4, 1, 10, 0, 0);
    const attempts: ErrorLogAttemptInput[] = [
      // Previous 3 attempts: 0 preposition errors, 3 article errors
      ...[0, 1, 2].map((i) => ({
        attemptId: `a-${i}`,
        itemId: `eml-000${i + 1}`,
        taskType: "write_email" as const,
        timestampMs: baseMs + i * DAY_MS,
        wordCount: 100,
        errors: [
          {
            category: "article" as const,
            quote: "a university",
            problem: "Article issue",
            correction: "an university",
            severity: "minor" as const,
          },
        ],
      })),
      // Last 3 attempts: 3 preposition errors (rising), 0 article errors (falling)
      ...[3, 4, 5].map((i) => ({
        attemptId: `a-${i}`,
        itemId: `eml-000${i + 1}`,
        taskType: "write_email" as const,
        timestampMs: baseMs + i * DAY_MS,
        wordCount: 100,
        errors: [
          {
            category: "preposition" as const,
            quote: "discuss about",
            problem: "Redundant preposition",
            correction: "discuss",
            severity: "major" as const,
          },
        ],
      })),
    ];

    const rows = aggregateErrorLog(attempts);
    expect(rows).toHaveLength(2);

    const prep = rows.find((r) => r.category === "preposition");
    const art = rows.find((r) => r.category === "article");
    expect(prep?.count).toBe(3);
    expect(prep?.ratePer100Words).toBeCloseTo(0.5, 5);
    expect(prep?.trend).toBe("rising");
    expect(prep?.instances[0]?.attemptId).toBe("a-5");
    expect(art?.trend).toBe("falling");

    const weaknesses = computeTopWeaknesses(rows, [], baseMs + 5 * DAY_MS);
    expect(weaknesses[0]?.category).toBe("preposition");
    expect(weaknesses[0]?.score).toBeGreaterThan(weaknesses[1]?.score ?? 0);
  });

  it("builds at most 3 deduplicated recommendations with transparent rules", () => {
    const now = Date.UTC(2026, 4, 20);
    const tagStats = computeTagStats(
      [
        ...Array.from({ length: 6 }, (_, i) => ({
          itemId: `ctw-${i}`,
          taskType: "complete_the_words",
          tags: ["ctw_preposition"],
          difficulty: 3,
          isCorrect: i === 0,
          timeSpentMs: 40_000,
          timestampMs: now - i * 1000,
        })),
        ...Array.from({ length: 6 }, (_, i) => ({
          itemId: `rdl-${i}`,
          taskType: "daily_life",
          tags: ["scanning"],
          difficulty: 3,
          isCorrect: true,
          timeSpentMs: 140_000,
          timestampMs: now - i * 1000,
        })),
      ],
      { complete_the_words: 120_000, daily_life: 90_000 },
    );

    const errorRows = aggregateErrorLog([
      {
        attemptId: "e-1",
        itemId: "eml-0001",
        taskType: "write_email",
        timestampMs: now,
        wordCount: 100,
        errors: [
          {
            category: "register",
            quote: "Hey prof",
            problem: "Too informal",
            correction: "Dear Professor",
            severity: "moderate",
          },
        ],
      },
    ]);

    const trends = computeConstructedTrends([
      {
        attemptId: "t-1",
        itemId: "acd-0001",
        taskType: "academic_discussion",
        timestampMs: now,
        rubricScore: 2,
        estimatedTaskBand: 3.0,
      },
    ]);

    const recs = buildRecommendations(tagStats, errorRows, trends);
    expect(recs).toHaveLength(3);
    expect(recs.map((r) => r.rule)).toEqual([
      "weakness_tag",
      "speed_issue_tag",
      "recurring_error",
    ]);
    expect(recs[0]?.tag).toBe("ctw_preposition");
    expect(recs[1]?.tag).toBe("scanning");
    expect(recs[2]?.taskType).toBe("write_email");
  });

  it("ranks all 7 task types into non-overlapping Top 3 needsWork and safest", () => {
    const empty = computeTaskTypeStandings([], []);
    expect(empty.needsWork).toHaveLength(3);
    expect(empty.safest).toEqual([]);

    const now = Date.UTC(2026, 4, 20);
    const mixed = computeTaskTypeStandings(
      [
        {
          itemId: "rdl-1",
          taskType: "daily_life",
          tags: ["detail"],
          difficulty: 2,
          isCorrect: true,
          correctCount: 9,
          totalCount: 10,
          timeSpentMs: 40_000,
          timestampMs: now,
        },
        {
          itemId: "rap-1",
          taskType: "academic_passage",
          tags: ["inference"],
          difficulty: 3,
          isCorrect: true,
          correctCount: 8,
          totalCount: 10,
          timeSpentMs: 80_000,
          timestampMs: now,
        },
        {
          itemId: "bas-1",
          taskType: "build_a_sentence",
          tags: ["bas_relative_clause"],
          difficulty: 2,
          isCorrect: true,
          correctCount: 17,
          totalCount: 20,
          timeSpentMs: 15_000,
          timestampMs: now,
        },
        {
          itemId: "ctw-1",
          taskType: "complete_the_words",
          tags: ["ctw_inflection"],
          difficulty: 3,
          isCorrect: false,
          correctCount: 7,
          totalCount: 10,
          timeSpentMs: 40_000,
          timestampMs: now,
        },
      ],
      computeConstructedTrends([
        {
          attemptId: "e-1",
          itemId: "eml-0001",
          taskType: "write_email",
          timestampMs: now,
          rubricScore: 3,
          estimatedTaskBand: 4.0,
        },
        {
          attemptId: "d-1",
          itemId: "acd-0001",
          taskType: "academic_discussion",
          timestampMs: now,
          rubricScore: 3,
          estimatedTaskBand: 4.0,
        },
      ]),
    );

    expect(mixed.needsWork.map((x) => x.taskType)).toEqual([
      "interview",
      "write_email",
      "academic_discussion",
    ]);
    expect(mixed.safest.map((x) => x.taskType)).toEqual([
      "daily_life",
      "build_a_sentence",
      "academic_passage",
    ]);

    const overlap = mixed.needsWork.filter((n) =>
      mixed.safest.some((s) => s.taskType === n.taskType),
    );
    expect(overlap).toHaveLength(0);

    const allTested = computeTaskTypeStandings(
      [
        {
          itemId: "rdl-1",
          taskType: "daily_life",
          tags: ["detail"],
          difficulty: 2,
          isCorrect: true,
          correctCount: 10,
          totalCount: 10,
          timeSpentMs: 40_000,
          timestampMs: now,
        },
        {
          itemId: "rap-1",
          taskType: "academic_passage",
          tags: ["inference"],
          difficulty: 3,
          isCorrect: true,
          correctCount: 9,
          totalCount: 10,
          timeSpentMs: 80_000,
          timestampMs: now,
        },
        {
          itemId: "bas-1",
          taskType: "build_a_sentence",
          tags: ["bas_relative_clause"],
          difficulty: 2,
          isCorrect: true,
          correctCount: 18,
          totalCount: 20,
          timeSpentMs: 15_000,
          timestampMs: now,
        },
        {
          itemId: "ctw-1",
          taskType: "complete_the_words",
          tags: ["ctw_inflection"],
          difficulty: 3,
          isCorrect: false,
          correctCount: 6,
          totalCount: 10,
          timeSpentMs: 40_000,
          timestampMs: now,
        },
      ],
      computeConstructedTrends([
        {
          attemptId: "e-1",
          itemId: "eml-0001",
          taskType: "write_email",
          timestampMs: now,
          rubricScore: 2,
          estimatedTaskBand: 3.0,
        },
        {
          attemptId: "d-1",
          itemId: "acd-0001",
          taskType: "academic_discussion",
          timestampMs: now,
          rubricScore: 4,
          estimatedTaskBand: 5.0,
        },
        {
          attemptId: "i-1",
          itemId: "int-0001",
          taskType: "interview",
          timestampMs: now,
          rubricScore: 2,
          estimatedTaskBand: 3.0,
        },
      ]),
    );
    expect(allTested.needsWork).toHaveLength(3);
    expect(allTested.safest).toHaveLength(3);
    expect(allTested.needsWork.map((x) => x.taskType)).toContain("write_email");
    expect(allTested.needsWork.map((x) => x.taskType)).toContain("interview");
    expect(allTested.safest.map((x) => x.taskType)).toContain("daily_life");
  });

  it("builds chronological per-task progress series with session grouping and deltas", () => {
    const empty = computeTaskTypeProgressSeries([], []);
    expect(empty).toHaveLength(7);
    expect(empty.every((s) => s.points.length === 0 && s.latestPct === null)).toBe(true);

    const t1 = Date.UTC(2026, 4, 1, 10, 0, 0);
    const t2 = Date.UTC(2026, 4, 2, 10, 0, 0);
    const series = computeTaskTypeProgressSeries(
      [
        // Session s1: 2 bas items (1/2 = 50%)
        {
          itemId: "bas-0001",
          taskType: "build_a_sentence",
          tags: ["bas_embedded_question"],
          difficulty: 2,
          isCorrect: true,
          correctCount: 1,
          totalCount: 1,
          timeSpentMs: 10_000,
          timestampMs: t1,
          sessionId: "s1",
          sessionLabel: "Mock 1",
        },
        {
          itemId: "bas-0002",
          taskType: "build_a_sentence",
          tags: ["bas_passive"],
          difficulty: 3,
          isCorrect: false,
          correctCount: 0,
          totalCount: 1,
          timeSpentMs: 12_000,
          timestampMs: t1 + 1000,
          sessionId: "s1",
          sessionLabel: "Mock 1",
        },
        // Session s2: 2 bas items (2/2 = 100%)
        {
          itemId: "bas-0011",
          taskType: "build_a_sentence",
          tags: ["bas_relative_clause"],
          difficulty: 3,
          isCorrect: true,
          correctCount: 1,
          totalCount: 1,
          timeSpentMs: 9_000,
          timestampMs: t2,
          sessionId: "s2",
          sessionLabel: "Mock 2",
        },
        {
          itemId: "bas-0012",
          taskType: "build_a_sentence",
          tags: ["bas_conditional"],
          difficulty: 4,
          isCorrect: true,
          correctCount: 1,
          totalCount: 1,
          timeSpentMs: 11_000,
          timestampMs: t2 + 1000,
          sessionId: "s2",
          sessionLabel: "Mock 2",
        },
      ],
      [
        {
          attemptId: "e-1",
          itemId: "eml-0001",
          taskType: "write_email",
          timestampMs: t1,
          rubricScore: 3,
          estimatedTaskBand: 4.0,
          sessionId: "s1",
          sessionLabel: "Mock 1",
        },
        {
          attemptId: "e-2",
          itemId: "eml-0005",
          taskType: "write_email",
          timestampMs: t2,
          rubricScore: 4,
          estimatedTaskBand: 5.0,
          sessionId: "s2",
          sessionLabel: "Mock 2",
        },
        // Interview questions in same session average into 1 session point
        {
          attemptId: "i-1",
          itemId: "int-0001",
          taskType: "interview",
          timestampMs: t1,
          rubricScore: 3,
          estimatedTaskBand: 4.0,
          sessionId: "s1",
          sessionLabel: "Mock 1",
        },
        {
          attemptId: "i-2",
          itemId: "int-0001",
          taskType: "interview",
          timestampMs: t1 + 5000,
          rubricScore: 4,
          estimatedTaskBand: 5.0,
          sessionId: "s1",
          sessionLabel: "Mock 1",
        },
      ],
    );

    const bas = series.find((s) => s.taskType === "build_a_sentence")!;
    expect(bas.points).toHaveLength(2);
    expect(bas.points[0]?.scorePct).toBe(50);
    expect(bas.points[0]?.label).toBe("Mock 1");
    expect(bas.points[1]?.scorePct).toBe(100);
    expect(bas.deltaPct).toBe(50);

    const email = series.find((s) => s.taskType === "write_email")!;
    expect(email.points).toHaveLength(2);
    expect(email.points[0]?.rawScore).toBe(3);
    expect(email.points[1]?.rawScore).toBe(4);
    expect(email.deltaPct).toBe(20);

    const ivw = series.find((s) => s.taskType === "interview")!;
    expect(ivw.points).toHaveLength(1);
    expect(ivw.points[0]?.rawScore).toBe(3.5);
    expect(ivw.points[0]?.itemCount).toBe(2);
  });
});
