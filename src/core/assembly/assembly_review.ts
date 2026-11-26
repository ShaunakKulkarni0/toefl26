const MS_PER_DAY = 86_400_000;

/** Supported spaced-repetition review intervals in days. */
export const REVIEW_INTERVALS_DAYS = [1, 3, 7] as const;

export type ReviewIntervalDays = (typeof REVIEW_INTERVALS_DAYS)[number];

/** Persisted spaced-repetition state for a queued review item. */
export interface ReviewState {
  streak: number;
  intervalDays: ReviewIntervalDays;
  dueAt: number;
  lastReviewedAt: number;
}

/** Outcome of evaluating one review attempt. */
export type NextReviewDecision =
  { remove: true; streak: number } | { remove: false; state: ReviewState };

function advanceInterval(current: ReviewIntervalDays | undefined): ReviewIntervalDays {
  if (current === 1 || current === undefined) {
    return 3;
  }
  return 7;
}

/**
 * Compute the next spaced-repetition review state for an objective mistake queue entry.
 * Wrong resets streak to 0 and schedules +1d; 2 consecutive correct answers remove the item.
 */
export function computeNextReviewState(
  prev: ReviewState | null | undefined,
  isCorrect: boolean,
  nowMs: number,
): NextReviewDecision {
  if (!isCorrect) {
    return {
      remove: false,
      state: {
        streak: 0,
        intervalDays: 1,
        dueAt: nowMs + MS_PER_DAY,
        lastReviewedAt: nowMs,
      },
    };
  }

  const nextStreak = (prev?.streak ?? 0) + 1;
  if (nextStreak >= 2) {
    return { remove: true, streak: nextStreak };
  }

  const nextInterval = advanceInterval(prev?.intervalDays);
  return {
    remove: false,
    state: {
      streak: nextStreak,
      intervalDays: nextInterval,
      dueAt: nowMs + nextInterval * MS_PER_DAY,
      lastReviewedAt: nowMs,
    },
  };
}
