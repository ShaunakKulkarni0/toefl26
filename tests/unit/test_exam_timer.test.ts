import { describe, expect, it } from "vitest";
import {
  computeReadingWindowSec,
  getRemainingMs,
  getTimerWarningLevel,
  isTimerExpired,
} from "@/core";

describe("getRemainingMs", () => {
  it("computes remaining milliseconds accurately", () => {
    expect(getRemainingMs(1_000, 60_000, 21_000)).toBe(40_000);
    expect(getRemainingMs(1_000, 60_000, 1_000)).toBe(60_000);
  });

  it("clamps to 0 when nowMs is at or past the deadline", () => {
    expect(getRemainingMs(1_000, 60_000, 61_000)).toBe(0);
    expect(getRemainingMs(1_000, 60_000, 120_000)).toBe(0);
  });

  it("respects pausedMs and clamps negative elapsed/paused values safely", () => {
    expect(getRemainingMs(1_000, 60_000, 41_000, 10_000)).toBe(30_000);
    expect(getRemainingMs(1_000, 60_000, 65_000, 10_000)).toBe(6_000);
    expect(getRemainingMs(10_000, 60_000, 5_000, 0)).toBe(60_000);
    expect(getRemainingMs(1_000, 60_000, 11_000, -5_000)).toBe(50_000);
  });
});

describe("isTimerExpired", () => {
  it("returns false while time remains and true at or past deadline", () => {
    expect(isTimerExpired(1_000, 60_000, 60_999)).toBe(false);
    expect(isTimerExpired(1_000, 60_000, 61_000)).toBe(true);
    expect(isTimerExpired(1_000, 60_000, 90_000)).toBe(true);
  });

  it("respects pausedMs before marking timer expired", () => {
    expect(isTimerExpired(1_000, 60_000, 65_000, 5_000)).toBe(false);
    expect(isTimerExpired(1_000, 60_000, 66_000, 5_000)).toBe(true);
  });
});

describe("getTimerWarningLevel", () => {
  it("classifies none, five_min, one_min, and expired thresholds", () => {
    expect(getTimerWarningLevel(300_001)).toBe("none");
    expect(getTimerWarningLevel(600_000)).toBe("none");

    expect(getTimerWarningLevel(300_000)).toBe("five_min");
    expect(getTimerWarningLevel(60_001)).toBe("five_min");

    expect(getTimerWarningLevel(60_000)).toBe("one_min");
    expect(getTimerWarningLevel(1)).toBe("one_min");

    expect(getTimerWarningLevel(0)).toBe("expired");
    expect(getTimerWarningLevel(-100)).toBe("expired");
  });
});

describe("computeReadingWindowSec", () => {
  const windowCfg = { min_s: 4, max_s: 10, words_per_second: 3 };

  it("clamps short questions (<4s) up to 4 seconds", () => {
    expect(computeReadingWindowSec("How often do you read?", windowCfg)).toBe(4);
    expect(computeReadingWindowSec("", windowCfg)).toBe(4);
    expect(
      computeReadingWindowSec("Nine words in this short sample interview prompt text.", windowCfg),
    ).toBe(4);
  });

  it("clamps long questions (>10s) down to 10 seconds", () => {
    const longPrompt = Array.from({ length: 36 }, (_, i) => `word${i}`).join(" ");
    expect(computeReadingWindowSec(longPrompt, windowCfg)).toBe(10);
  });

  it("computes words / words_per_second for intermediate lengths", () => {
    const fifteenWords = Array.from({ length: 15 }, (_, i) => `w${i}`).join(" ");
    expect(computeReadingWindowSec(fifteenWords, windowCfg)).toBe(5);

    const twentyWords = Array.from({ length: 20 }, (_, i) => `w${i}`).join(" ");
    expect(computeReadingWindowSec(twentyWords, windowCfg)).toBeCloseTo(20 / 3, 6);

    const thirtyWords = Array.from({ length: 30 }, (_, i) => `w${i}`).join(" ");
    expect(computeReadingWindowSec(thirtyWords, windowCfg)).toBe(10);
  });
});
