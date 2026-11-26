import type { Item } from "../schemas/schema_items";

/** Supported difficulty selection modes for practice assembly. */
export type PracticeDifficultyOption = 1 | 2 | 3 | 4 | 5 | "mixed" | "adaptive";

/** Constraints and preferences for selecting practice items. */
export interface PracticeSelectionOptions {
  taskType?: Item["type"];
  difficulty: PracticeDifficultyOption;
  adaptiveDifficulty?: number;
  quantity: number;
  focusTag?: string;
  topicSubject?: string;
  includeDrafts: boolean;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function computeItemWeight(item: Item, weakTagSet: ReadonlySet<string>): number {
  let overlap = 0;
  for (const tag of item.tags) {
    if (weakTagSet.has(tag)) {
      overlap += 1;
    }
  }
  return 1 + overlap * 3;
}

function weightedSampleWithoutReplacement(
  pool: readonly Item[],
  count: number,
  weakTagSet: ReadonlySet<string>,
  rng: () => number,
): Item[] {
  const remaining = [...pool];
  const selected: Item[] = [];
  const limit = Math.min(count, remaining.length);

  while (selected.length < limit && remaining.length > 0) {
    const weights = remaining.map((item) => computeItemWeight(item, weakTagSet));
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);

    let chosenIndex = 0;
    if (totalWeight > 0) {
      let target = rng() * totalWeight;
      for (let i = 0; i < weights.length; i += 1) {
        target -= weights[i] ?? 0;
        if (target <= 0) {
          chosenIndex = i;
          break;
        }
      }
    }

    const [picked] = remaining.splice(chosenIndex, 1);
    if (picked) {
      selected.push(picked);
    }
  }

  return selected;
}

function filterByDifficulty(items: readonly Item[], options: PracticeSelectionOptions): Item[] {
  if (options.difficulty === "mixed") {
    return [...items];
  }
  if (options.difficulty === "adaptive") {
    const target = Math.min(5, Math.max(1, Math.round(options.adaptiveDifficulty ?? 3)));
    const exact = items.filter((item) => item.difficulty === target);
    if (exact.length >= options.quantity) {
      return exact;
    }
    const band = items.filter((item) => Math.abs(item.difficulty - target) <= 1);
    if (band.length >= options.quantity || band.length > exact.length) {
      return band.length >= options.quantity ? band : [...items];
    }
    return [...items];
  }
  return items.filter((item) => item.difficulty === options.difficulty);
}

/**
 * Select practice items matching task/tag/topic/draft filters, weighting toward `weakTags`
 * and avoiding `recentlySeenIds` whenever the fresh pool satisfies `quantity`.
 */
export function selectPracticeItems(
  allItems: readonly Item[],
  options: PracticeSelectionOptions,
  recentlySeenIds: ReadonlySet<string> | readonly string[],
  weakTags: ReadonlySet<string> | readonly string[],
  seed: number,
): Item[] {
  if (options.quantity <= 0) {
    return [];
  }

  const seenSet = recentlySeenIds instanceof Set ? recentlySeenIds : new Set(recentlySeenIds);
  const weakTagSet = weakTags instanceof Set ? weakTags : new Set(weakTags);
  const rng = createMulberry32(seed);

  const basePool = allItems.filter((item) => {
    if (!options.includeDrafts && !item.reviewed) {
      return false;
    }
    if (options.taskType && item.type !== options.taskType) {
      return false;
    }
    if (options.topicSubject && item.topic.subject !== options.topicSubject) {
      return false;
    }
    if (options.focusTag && !item.tags.includes(options.focusTag)) {
      return false;
    }
    return true;
  });

  const eligible = filterByDifficulty(basePool, options);
  const fresh = eligible.filter((item) => !seenSet.has(item.id));
  const seen = eligible.filter((item) => seenSet.has(item.id));

  const chosenFresh = weightedSampleWithoutReplacement(fresh, options.quantity, weakTagSet, rng);
  if (chosenFresh.length >= options.quantity) {
    return chosenFresh;
  }

  const remainingNeeded = options.quantity - chosenFresh.length;
  const chosenSeen = weightedSampleWithoutReplacement(seen, remainingNeeded, weakTagSet, rng);
  return [...chosenFresh, ...chosenSeen];
}

/**
 * Step adaptive difficulty from `currentDifficulty` (default 3): `+1` after 2 consecutive
 * `true`, `-1` after 2 consecutive `false`, clamped to `[1, 5]`.
 */
export function computeNextAdaptiveDifficulty(
  currentDifficulty: number | undefined,
  recentCorrectness: readonly boolean[],
): number {
  const base = Math.min(5, Math.max(1, Math.round(currentDifficulty ?? 3)));
  if (recentCorrectness.length < 2) {
    return base;
  }
  const prev = recentCorrectness[recentCorrectness.length - 2];
  const last = recentCorrectness[recentCorrectness.length - 1];
  if (prev === true && last === true) {
    return Math.min(5, base + 1);
  }
  if (prev === false && last === false) {
    return Math.max(1, base - 1);
  }
  return base;
}
