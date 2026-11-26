import type { BlueprintConfig } from "../schemas/schema_config";

/** Timer urgency threshold for visual alerts. */
export type TimerWarningLevel = "none" | "five_min" | "one_min" | "expired";

/**
 * Compute remaining wall-clock milliseconds for a module or task timer.
 *
 * @param startedAtMs Unix epoch timestamp in ms when timer began.
 * @param durationMs Total timer allocation in ms.
 * @param nowMs Current Unix epoch timestamp in ms.
 * @param pausedMs Total accumulated paused duration in ms (practice mode only).
 * @returns Remaining milliseconds clamped to `>= 0`.
 */
export function getRemainingMs(
  startedAtMs: number,
  durationMs: number,
  nowMs: number,
  pausedMs = 0,
): number {
  const elapsed = Math.max(0, nowMs - startedAtMs - Math.max(0, pausedMs));
  return Math.max(0, durationMs - elapsed);
}

/**
 * Check whether a wall-clock timer has reached zero.
 */
export function isTimerExpired(
  startedAtMs: number,
  durationMs: number,
  nowMs: number,
  pausedMs = 0,
): boolean {
  return getRemainingMs(startedAtMs, durationMs, nowMs, pausedMs) <= 0;
}

/**
 * Classify timer urgency for accessible status announcements and warnings.
 */
export function getTimerWarningLevel(remainingMs: number): TimerWarningLevel {
  if (remainingMs <= 0) {
    return "expired";
  }
  if (remainingMs <= 60_000) {
    return "one_min";
  }
  if (remainingMs <= 300_000) {
    return "five_min";
  }
  return "none";
}

/**
 * Compute the v1 Interview reading window in seconds before the recording beep.
 * Formula: `clamp(words / words_per_second, min_s, max_s)`.
 */
export function computeReadingWindowSec(
  questionText: string,
  config: BlueprintConfig["speaking"]["tasks"][number]["reading_window"],
): number {
  const words = questionText
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
  const raw = words / config.words_per_second;
  return Math.min(config.max_s, Math.max(config.min_s, raw));
}
