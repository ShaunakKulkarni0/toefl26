import { describe, expect, it } from "vitest";
import {
  computeNextAdaptiveDifficulty,
  computeNextReviewState,
  selectPracticeItems,
  type Item,
} from "@/core";

const DAY_MS = 86_400_000;

function makeSentenceItem(
  id: string,
  difficulty: 1 | 2 | 3 | 4 | 5,
  tags: string[],
  reviewed = true,
  subject = "campus",
): Item {
  return {
    id,
    type: "build_a_sentence",
    version: 1,
    difficulty,
    cefr: "B2",
    reviewed,
    topic: { domain: "campus", subject },
    tags,
    source: "original",
    author: "test",
    created: "2026-05-01",
    speaker_a: { name: "Alex", line: "Did you finish the assignment?" },
    speaker_b: { name: "You" },
    template: ["Yes, I", "_", "yesterday."],
    chunks: ["submitted it", "submit it"],
    answer: ["submitted it"],
    alternate_answers: [],
    distractors: ["submit it"],
    explanation: "Past simple is required with yesterday.",
  };
}

describe("computeNextAdaptiveDifficulty", () => {
  it("defaults to 3 and requires 2 consecutive identical outcomes to step", () => {
    expect(computeNextAdaptiveDifficulty(undefined, [])).toBe(3);
    expect(computeNextAdaptiveDifficulty(undefined, [true])).toBe(3);
    expect(computeNextAdaptiveDifficulty(3, [true, true])).toBe(4);
    expect(computeNextAdaptiveDifficulty(5, [true, true])).toBe(5);
    expect(computeNextAdaptiveDifficulty(3, [false, false])).toBe(2);
    expect(computeNextAdaptiveDifficulty(1, [false, false])).toBe(1);
    expect(computeNextAdaptiveDifficulty(4, [true, false])).toBe(4);
    expect(computeNextAdaptiveDifficulty(4, [false, true])).toBe(4);
  });
});

describe("computeNextReviewState", () => {
  it("schedules +1d on wrong, progresses 1->3->7d, and removes on 2nd consecutive correct", () => {
    const t0 = Date.UTC(2026, 4, 1);

    // Initial wrong answer schedules +1d with streak 0
    const firstWrong = computeNextReviewState(null, false, t0);
    expect(firstWrong).toEqual({
      remove: false,
      state: {
        streak: 0,
        intervalDays: 1,
        dueAt: t0 + DAY_MS,
        lastReviewedAt: t0,
      },
    });
    if (firstWrong.remove) throw new Error("Expected item to remain queued");

    // 1st right after 1d advances to 3d with streak 1
    const firstRight = computeNextReviewState(firstWrong.state, true, t0 + DAY_MS);
    expect(firstRight).toEqual({
      remove: false,
      state: {
        streak: 1,
        intervalDays: 3,
        dueAt: t0 + 4 * DAY_MS,
        lastReviewedAt: t0 + DAY_MS,
      },
    });
    if (firstRight.remove) throw new Error("Expected item to remain queued");

    // Wrong answer after streak 1 resets streak to 0 and interval back to 1d
    const relapse = computeNextReviewState(firstRight.state, false, t0 + 4 * DAY_MS);
    expect(relapse).toEqual({
      remove: false,
      state: {
        streak: 0,
        intervalDays: 1,
        dueAt: t0 + 5 * DAY_MS,
        lastReviewedAt: t0 + 4 * DAY_MS,
      },
    });

    // If an item enters at intervalDays: 3 with streak 0, first right advances 3->7d
    const jumpTo7 = computeNextReviewState(
      { streak: 0, intervalDays: 3, dueAt: t0, lastReviewedAt: t0 - 3 * DAY_MS },
      true,
      t0,
    );
    expect(jumpTo7).toEqual({
      remove: false,
      state: {
        streak: 1,
        intervalDays: 7,
        dueAt: t0 + 7 * DAY_MS,
        lastReviewedAt: t0,
      },
    });
    if (jumpTo7.remove) throw new Error("Expected item to remain queued");

    // 2nd consecutive correct answer removes the item from review queue
    const secondRight = computeNextReviewState(jumpTo7.state, true, t0 + 7 * DAY_MS);
    expect(secondRight).toEqual({ remove: true, streak: 2 });
  });
});

describe("selectPracticeItems", () => {
  it("filters drafts, avoids recently seen items when fresh suffice, and boosts weak tags", () => {
    const items: Item[] = [
      makeSentenceItem("bas-0001", 3, ["bas_passive"], true),
      makeSentenceItem("bas-0002", 3, ["bas_passive"], true),
      makeSentenceItem("bas-0003", 3, ["bas_conditional"], true),
      makeSentenceItem("bas-0004", 3, ["bas_conditional"], true),
      makeSentenceItem("bas-0005", 3, ["bas_passive"], false), // draft
      makeSentenceItem("bas-0006", 5, ["bas_inversion"], true),
    ];

    const pickedFresh = selectPracticeItems(
      items,
      {
        taskType: "build_a_sentence",
        difficulty: 3,
        quantity: 2,
        includeDrafts: false,
      },
      ["bas-0001", "bas-0002"],
      [],
      42,
    );
    expect(pickedFresh.map((i) => i.id).sort()).toEqual(["bas-0003", "bas-0004"]);

    // Falls back to recently seen when fresh pool is smaller than quantity
    const withFallback = selectPracticeItems(
      items,
      {
        taskType: "build_a_sentence",
        difficulty: 3,
        quantity: 3,
        includeDrafts: false,
      },
      ["bas-0001", "bas-0002"],
      [],
      42,
    );
    expect(withFallback).toHaveLength(3);
    expect(withFallback.some((i) => i.id === "bas-0005")).toBe(false);

    // Weak-tag weighting biases selection toward weak tags across seeds
    let weakHitCount = 0;
    const pool = [
      makeSentenceItem("bas-0101", 3, ["bas_passive"], true),
      makeSentenceItem("bas-0102", 3, ["bas_conditional"], true),
      makeSentenceItem("bas-0103", 3, ["bas_relative_clause"], true),
      makeSentenceItem("bas-0104", 3, ["bas_cleft"], true),
    ];
    for (let seed = 1; seed <= 40; seed += 1) {
      const selected = selectPracticeItems(
        pool,
        { difficulty: 3, quantity: 1, includeDrafts: false },
        [],
        ["bas_passive"],
        seed,
      );
      if (selected[0]?.id === "bas-0101") {
        weakHitCount += 1;
      }
    }
    expect(weakHitCount).toBeGreaterThan(15);

    // Deterministic for identical seed
    const runA = selectPracticeItems(
      pool,
      { difficulty: "mixed", quantity: 3, includeDrafts: false },
      [],
      ["bas_passive"],
      99,
    );
    const runB = selectPracticeItems(
      pool,
      { difficulty: "mixed", quantity: 3, includeDrafts: false },
      [],
      ["bas_passive"],
      99,
    );
    expect(runA.map((i) => i.id)).toEqual(runB.map((i) => i.id));
  });
});
