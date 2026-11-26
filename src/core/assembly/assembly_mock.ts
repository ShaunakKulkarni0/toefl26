import type { BlueprintConfig, ReadingCompositionSlot } from "../schemas/schema_config";
import type { Item } from "../schemas/schema_items";
import type { AutoMockDefinition, FixedMockDefinition } from "../schemas/schema_mock";
import { createSeededRng, seededShuffle, type SeededRng } from "./assembly_rng";

/** Constraint relaxations applied when the item pool cannot satisfy strict filters. */
export type RelaxationReason =
  "recency" | "topic_diversity" | "difficulty_expanded_plus_minus_1" | "difficulty_unrestricted";

/** Result of assembling an auto mock definition into a reproducible fixed mock. */
export interface AssembledMockResult {
  mock: FixedMockDefinition;
  seed: number;
  relaxedConstraints: string[];
}

interface PoolFilterOptions {
  allowRecent: boolean;
  allowDuplicateSubject: boolean;
  difficultyMode: "strict" | "plus_minus_1" | "any";
}

function expandDifficultyRange(targets: readonly number[]): Set<number> {
  const expanded = new Set<number>();
  for (const level of targets) {
    expanded.add(level);
    if (level > 1) expanded.add(level - 1);
    if (level < 5) expanded.add(level + 1);
  }
  return expanded;
}

function matchesSlot(item: Item, slot: ReadingCompositionSlot): boolean {
  if (item.type !== slot.type) {
    return false;
  }
  if (item.type === "daily_life" && slot.variants && slot.variants.length > 0) {
    return slot.variants.includes(item.variant);
  }
  if (item.type === "academic_passage" && slot.questions !== undefined) {
    return item.questions.length === slot.questions;
  }
  return true;
}

function pickItemsWithRelaxation(
  candidates: readonly Item[],
  count: number,
  usedIds: Set<string>,
  usedSubjectsInSection: Set<string>,
  recentlySeenIds: ReadonlySet<string>,
  allowedDifficulties: readonly number[],
  enforceTopicDiversity: boolean,
  rng: SeededRng,
  scopeLabel: string,
  relaxedLog: Set<string>,
): Item[] {
  const tiers: Array<{ opts: PoolFilterOptions; label?: RelaxationReason }> = [
    {
      opts: {
        allowRecent: false,
        allowDuplicateSubject: !enforceTopicDiversity,
        difficultyMode: "strict",
      },
    },
    {
      opts: {
        allowRecent: true,
        allowDuplicateSubject: !enforceTopicDiversity,
        difficultyMode: "strict",
      },
      label: "recency",
    },
    {
      opts: { allowRecent: true, allowDuplicateSubject: true, difficultyMode: "strict" },
      label: "topic_diversity",
    },
    {
      opts: { allowRecent: true, allowDuplicateSubject: true, difficultyMode: "plus_minus_1" },
      label: "difficulty_expanded_plus_minus_1",
    },
    {
      opts: { allowRecent: true, allowDuplicateSubject: true, difficultyMode: "any" },
      label: "difficulty_unrestricted",
    },
  ];

  const strictSet = new Set(allowedDifficulties);
  const expandedSet = expandDifficultyRange(allowedDifficulties);
  const picked: Item[] = [];

  for (const tier of tiers) {
    if (picked.length >= count) break;
    const filtered = candidates.filter((item) => {
      if (usedIds.has(item.id)) return false;
      if (!tier.opts.allowRecent && recentlySeenIds.has(item.id)) return false;
      if (!tier.opts.allowDuplicateSubject && usedSubjectsInSection.has(item.topic.subject)) {
        return false;
      }
      if (tier.opts.difficultyMode === "strict" && !strictSet.has(item.difficulty)) return false;
      if (tier.opts.difficultyMode === "plus_minus_1" && !expandedSet.has(item.difficulty)) {
        return false;
      }
      return true;
    });

    const shuffled = seededShuffle(filtered, rng);
    for (const item of shuffled) {
      if (picked.length >= count) break;
      if (!tier.opts.allowDuplicateSubject && usedSubjectsInSection.has(item.topic.subject)) {
        continue;
      }
      picked.push(item);
      usedIds.add(item.id);
      usedSubjectsInSection.add(item.topic.subject);
      if (tier.label) {
        relaxedLog.add(`${scopeLabel}:${tier.label}`);
      }
    }
  }

  if (picked.length < count) {
    throw new Error(
      `Insufficient reviewed items for ${scopeLabel}: needed ${count}, found ${picked.length}.`,
    );
  }

  return picked;
}

function assembleReadingModule(
  slots: readonly ReadingCompositionSlot[],
  reviewedItems: readonly Item[],
  usedIds: Set<string>,
  usedSubjectsInSection: Set<string>,
  recentlySeenIds: ReadonlySet<string>,
  allowedDifficulties: readonly number[],
  enforceTopicDiversity: boolean,
  rng: SeededRng,
  moduleLabel: string,
  relaxedLog: Set<string>,
): string[] {
  const ids: string[] = [];
  for (const slot of slots) {
    const candidates = reviewedItems.filter((item) => matchesSlot(item, slot));
    const chosen = pickItemsWithRelaxation(
      candidates,
      slot.count,
      usedIds,
      usedSubjectsInSection,
      recentlySeenIds,
      allowedDifficulties,
      enforceTopicDiversity,
      rng,
      `${moduleLabel}.${slot.type}`,
      relaxedLog,
    );
    for (const item of chosen) {
      ids.push(item.id);
    }
  }
  return ids;
}

/**
 * Deterministically assemble a complete fixed mock from an {@link AutoMockDefinition},
 * relaxing constraints in order: `recency -> topic_diversity -> difficulty +-1 -> difficulty any`.
 */
export function assembleAutoMock(
  autoDef: AutoMockDefinition,
  blueprint: BlueprintConfig,
  allItems: readonly Item[],
  recentlySeenIds: ReadonlySet<string> = new Set(),
  explicitSeed?: number,
): AssembledMockResult {
  const seed = explicitSeed ?? autoDef.seed ?? Math.floor(Date.now() % 2_147_483_647);
  const rng = createSeededRng(seed);
  const reviewed = allItems.filter((item) => item.reviewed);
  const usedIds = new Set<string>();
  const readingSubjects = new Set<string>();
  const writingSubjects = new Set<string>();
  const relaxedLog = new Set<string>();

  const router = assembleReadingModule(
    blueprint.reading.modules.router.composition,
    reviewed,
    usedIds,
    readingSubjects,
    recentlySeenIds,
    autoDef.constraints.difficulty_targets.router,
    autoDef.constraints.topic_diversity,
    rng,
    "reading.router",
    relaxedLog,
  );

  const stage2Lower = assembleReadingModule(
    blueprint.reading.modules.stage2.composition,
    reviewed,
    usedIds,
    readingSubjects,
    recentlySeenIds,
    autoDef.constraints.difficulty_targets.stage2_lower,
    autoDef.constraints.topic_diversity,
    rng,
    "reading.stage2_lower",
    relaxedLog,
  );

  const stage2Upper = assembleReadingModule(
    blueprint.reading.modules.stage2.composition,
    reviewed,
    usedIds,
    readingSubjects,
    recentlySeenIds,
    autoDef.constraints.difficulty_targets.stage2_upper,
    autoDef.constraints.topic_diversity,
    rng,
    "reading.stage2_upper",
    relaxedLog,
  );

  const basTask = blueprint.writing.tasks.find((t) => t.type === "build_a_sentence");
  const basCount = basTask?.count ?? 10;
  const basItems = pickItemsWithRelaxation(
    reviewed.filter((i) => i.type === "build_a_sentence"),
    basCount,
    usedIds,
    writingSubjects,
    recentlySeenIds,
    [1, 2, 3, 4, 5],
    autoDef.constraints.topic_diversity,
    rng,
    "writing.build_a_sentence",
    relaxedLog,
  );

  const emailItem = pickItemsWithRelaxation(
    reviewed.filter((i) => i.type === "write_email"),
    1,
    usedIds,
    writingSubjects,
    recentlySeenIds,
    [1, 2, 3, 4, 5],
    autoDef.constraints.topic_diversity,
    rng,
    "writing.email",
    relaxedLog,
  )[0];

  const adItem = pickItemsWithRelaxation(
    reviewed.filter((i) => i.type === "academic_discussion"),
    1,
    usedIds,
    writingSubjects,
    recentlySeenIds,
    [1, 2, 3, 4, 5],
    autoDef.constraints.topic_diversity,
    rng,
    "writing.academic_discussion",
    relaxedLog,
  )[0];

  const interviewItem = pickItemsWithRelaxation(
    reviewed.filter((i) => i.type === "interview"),
    1,
    usedIds,
    new Set<string>(),
    recentlySeenIds,
    [1, 2, 3, 4, 5],
    false,
    rng,
    "speaking.interview",
    relaxedLog,
  )[0];

  if (!emailItem || !adItem || !interviewItem) {
    throw new Error("Missing required Writing or Speaking item for mock assembly.");
  }

  return {
    seed,
    relaxedConstraints: [...relaxedLog],
    mock: {
      id: `${autoDef.id}-${seed}`,
      kind: "fixed",
      title: `${autoDef.title} (Seed ${seed})`,
      blueprint: blueprint.id,
      sections: {
        reading: {
          router,
          stage2_lower: stage2Lower,
          stage2_upper: stage2Upper,
          unscored: [],
        },
        writing: {
          build_a_sentence: basItems.map((i) => i.id),
          email: emailItem.id,
          academic_discussion: adItem.id,
        },
        speaking: {
          interview: interviewItem.id,
        },
      },
    },
  };
}
