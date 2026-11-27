import type { BlueprintConfig, ReadingCompositionSlot } from "../schemas/schema_config";
import type {
  AcademicDiscussionItem,
  AcademicPassageItem,
  BuildASentenceItem,
  CompleteTheWordsItem,
  DailyLifeItem,
  InterviewItem,
  Item,
  WriteEmailItem,
} from "../schemas/schema_items";
import type { AutoMockDefinition, MockDefinition } from "../schemas/schema_mock";
import type { ReadingPath } from "../schemas/schema_session";

/** Union of the three Reading section item types. */
export type ReadingItem = CompleteTheWordsItem | DailyLifeItem | AcademicPassageItem;

/** Ordered mock execution plan built from a fixed or auto mock definition and blueprint. */
export interface MockPlan {
  mockId: string;
  title: string;
  blueprintId: string;
  sectionOrder: BlueprintConfig["section_order"];
  reading: {
    routerItems: ReadingItem[];
    routerTimeLimitS: number;
    stage2TimeLimitS: number;
    unscoredItemIds: string[];
    navigation: BlueprintConfig["reading"]["navigation"];
    taskOrder: BlueprintConfig["reading"]["task_order_within_module"];
  };
  writing: {
    buildASentenceItems: BuildASentenceItem[];
    buildASentenceTimeLimitS: number;
    emailItem: WriteEmailItem;
    emailTimeLimitS: number;
    academicDiscussionItem: AcademicDiscussionItem;
    academicDiscussionTimeLimitS: number;
  };
  speaking: {
    micCheck: boolean;
    interviewItem: InterviewItem;
    responseTimeS: number;
    prepTimeS: number;
  };
  resolvedStage2?: {
    lower: ReadingItem[];
    upper: ReadingItem[];
  };
}

function isReadingItem(item: Item): item is ReadingItem {
  return (
    item.type === "complete_the_words" ||
    item.type === "daily_life" ||
    item.type === "academic_passage"
  );
}

function requireItem<T extends Item>(
  itemsById: Readonly<Record<string, Item>>,
  itemId: string,
  expectedType?: T["type"] | readonly T["type"][],
): T {
  const item = itemsById[itemId];
  if (!item) {
    throw new Error(`Missing mock item "${itemId}" in itemsById.`);
  }
  if (expectedType) {
    const allowed = Array.isArray(expectedType) ? expectedType : [expectedType];
    if (!allowed.includes(item.type)) {
      throw new Error(
        `Mock item "${itemId}" has type "${item.type}", expected "${allowed.join(" | ")}".`,
      );
    }
  }
  return item as T;
}

function orderReadingItems(
  items: readonly ReadingItem[],
  taskOrder: readonly string[],
): ReadingItem[] {
  const rank = new Map<string, number>();
  taskOrder.forEach((taskType, index) => rank.set(taskType, index));
  return items
    .map((item, idx) => ({ item, idx, order: rank.get(item.type) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.order - b.order || a.idx - b.idx)
    .map((entry) => entry.item);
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

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const current = copy[i];
    const swap = copy[j];
    if (current !== undefined && swap !== undefined) {
      copy[i] = swap;
      copy[j] = current;
    }
  }
  return copy;
}

function matchesSlot(item: ReadingItem, slot: ReadingCompositionSlot): boolean {
  if (item.type !== slot.type) {
    return false;
  }
  if (item.type === "daily_life" && slot.variants && slot.variants.length > 0) {
    return slot.variants.includes(item.variant);
  }
  if (item.type === "academic_passage" && typeof slot.questions === "number") {
    return item.questions.length >= slot.questions;
  }
  return true;
}

function pickFromSlot<T extends Item>(
  candidates: readonly T[],
  count: number,
  usedIds: Set<string>,
  usedSubjects: Set<string>,
  allowedDifficulties: readonly number[] | null,
  enforceTopicDiversity: boolean,
  rng: () => number,
): T[] {
  const unused = candidates.filter((c) => !usedIds.has(c.id));
  const tiers: Array<readonly T[]> = [];

  if (allowedDifficulties && allowedDifficulties.length > 0) {
    const diffSet = new Set(allowedDifficulties);
    if (enforceTopicDiversity) {
      tiers.push(
        unused.filter((c) => diffSet.has(c.difficulty) && !usedSubjects.has(c.topic.subject)),
      );
    }
    tiers.push(unused.filter((c) => diffSet.has(c.difficulty)));
  }
  if (enforceTopicDiversity) {
    tiers.push(unused.filter((c) => !usedSubjects.has(c.topic.subject)));
  }
  tiers.push(unused);

  const picked: T[] = [];
  for (const tier of tiers) {
    if (picked.length >= count) {
      break;
    }
    const shuffled = shuffleWithRng(
      tier.filter((c) => !usedIds.has(c.id)),
      rng,
    );
    for (const item of shuffled) {
      if (picked.length >= count) {
        break;
      }
      if (enforceTopicDiversity && usedSubjects.has(item.topic.subject) && tier === tiers[0]) {
        continue;
      }
      usedIds.add(item.id);
      usedSubjects.add(item.topic.subject);
      picked.push(item);
    }
  }

  return picked;
}

function assembleAutoMock(
  mock: AutoMockDefinition,
  itemsById: Readonly<Record<string, Item>>,
  blueprint: BlueprintConfig,
): {
  router: ReadingItem[];
  stage2Lower: ReadingItem[];
  stage2Upper: ReadingItem[];
  bas: BuildASentenceItem[];
  email: WriteEmailItem;
  academicDiscussion: AcademicDiscussionItem;
  interview: InterviewItem;
} {
  const allItems = Object.values(itemsById).filter((item) => item.reviewed);
  const pool = allItems.length > 0 ? allItems : Object.values(itemsById);
  const rng = createMulberry32(mock.seed ?? 20260101);
  const usedIds = new Set<string>();
  const topicDiversity = mock.constraints.topic_diversity;

  const assembleReadingModule = (
    slots: readonly ReadingCompositionSlot[],
    difficulties: readonly number[],
  ): ReadingItem[] => {
    const moduleSubjects = new Set<string>();
    const readingPool = pool.filter(isReadingItem);
    const chosen: ReadingItem[] = [];
    for (const slot of slots) {
      const slotCandidates = readingPool.filter((item) => matchesSlot(item, slot));
      const picked = pickFromSlot(
        slotCandidates,
        slot.count,
        usedIds,
        moduleSubjects,
        difficulties,
        topicDiversity,
        rng,
      );
      if (picked.length < slot.count) {
        throw new Error(`Insufficient "${slot.type}" items to assemble auto mock "${mock.id}".`);
      }
      chosen.push(...picked);
    }
    return orderReadingItems(chosen, blueprint.reading.task_order_within_module);
  };

  const router = assembleReadingModule(
    blueprint.reading.modules.router.composition,
    mock.constraints.difficulty_targets.router,
  );
  const stage2Lower = assembleReadingModule(
    blueprint.reading.modules.stage2.composition,
    mock.constraints.difficulty_targets.stage2_lower,
  );
  const stage2Upper = assembleReadingModule(
    blueprint.reading.modules.stage2.composition,
    mock.constraints.difficulty_targets.stage2_upper,
  );

  const basTask = blueprint.writing.tasks.find((t) => t.type === "build_a_sentence");
  const basCount = basTask?.count ?? 10;
  const writingSubjects = new Set<string>();

  const bas = pickFromSlot(
    pool.filter((i): i is BuildASentenceItem => i.type === "build_a_sentence"),
    basCount,
    usedIds,
    writingSubjects,
    null,
    false,
    rng,
  );
  if (bas.length < basCount) {
    throw new Error(`Insufficient build_a_sentence items for auto mock "${mock.id}".`);
  }

  const [email] = pickFromSlot(
    pool.filter((i): i is WriteEmailItem => i.type === "write_email"),
    1,
    usedIds,
    writingSubjects,
    null,
    topicDiversity,
    rng,
  );
  if (!email) {
    throw new Error(`No write_email item available for auto mock "${mock.id}".`);
  }

  const [academicDiscussion] = pickFromSlot(
    pool.filter((i): i is AcademicDiscussionItem => i.type === "academic_discussion"),
    1,
    usedIds,
    writingSubjects,
    null,
    topicDiversity,
    rng,
  );
  if (!academicDiscussion) {
    throw new Error(`No academic_discussion item available for auto mock "${mock.id}".`);
  }

  const [interview] = pickFromSlot(
    pool.filter((i): i is InterviewItem => i.type === "interview"),
    1,
    usedIds,
    new Set<string>(),
    null,
    false,
    rng,
  );
  if (!interview) {
    throw new Error(`No interview item available for auto mock "${mock.id}".`);
  }

  return { router, stage2Lower, stage2Upper, bas, email, academicDiscussion, interview };
}

function getWritingTimeLimit(
  blueprint: BlueprintConfig,
  type: "build_a_sentence" | "write_email" | "academic_discussion",
  fallback: number,
): number {
  return blueprint.writing.tasks.find((t) => t.type === type)?.time_limit_s ?? fallback;
}

/** Build an ordered mock session plan (Reading router, Writing tasks, Speaking interview). */
export function buildMockPlan(
  mock: MockDefinition,
  itemsById: Readonly<Record<string, Item>>,
  blueprint: BlueprintConfig,
): MockPlan {
  const speakingTask = blueprint.speaking.tasks[0];
  const responseTimeS = speakingTask?.response_time_s ?? 45;
  const prepTimeS = speakingTask?.prep_time_s ?? 0;

  if (mock.kind === "auto") {
    const assembled = assembleAutoMock(mock, itemsById, blueprint);
    return {
      mockId: mock.id,
      title: mock.title,
      blueprintId: blueprint.id,
      sectionOrder: blueprint.section_order,
      reading: {
        routerItems: assembled.router,
        routerTimeLimitS: blueprint.reading.modules.router.time_limit_s,
        stage2TimeLimitS: blueprint.reading.modules.stage2.time_limit_s,
        unscoredItemIds: [],
        navigation: blueprint.reading.navigation,
        taskOrder: blueprint.reading.task_order_within_module,
      },
      writing: {
        buildASentenceItems: assembled.bas,
        buildASentenceTimeLimitS: getWritingTimeLimit(blueprint, "build_a_sentence", 330),
        emailItem: assembled.email,
        emailTimeLimitS: getWritingTimeLimit(blueprint, "write_email", 420),
        academicDiscussionItem: assembled.academicDiscussion,
        academicDiscussionTimeLimitS: getWritingTimeLimit(blueprint, "academic_discussion", 600),
      },
      speaking: {
        micCheck: blueprint.speaking.mic_check,
        interviewItem: assembled.interview,
        responseTimeS,
        prepTimeS,
      },
      resolvedStage2: {
        lower: assembled.stage2Lower,
        upper: assembled.stage2Upper,
      },
    };
  }

  const routerRaw = mock.sections.reading.router.map((id) =>
    requireItem<ReadingItem>(itemsById, id, [
      "complete_the_words",
      "daily_life",
      "academic_passage",
    ]),
  );
  const routerItems = orderReadingItems(routerRaw, blueprint.reading.task_order_within_module);
  const stage2LowerRaw = mock.sections.reading.stage2_lower.map((id) =>
    requireItem<ReadingItem>(itemsById, id, [
      "complete_the_words",
      "daily_life",
      "academic_passage",
    ]),
  );
  const stage2UpperRaw = mock.sections.reading.stage2_upper.map((id) =>
    requireItem<ReadingItem>(itemsById, id, [
      "complete_the_words",
      "daily_life",
      "academic_passage",
    ]),
  );

  const buildASentenceItems = mock.sections.writing.build_a_sentence.map((id) =>
    requireItem<BuildASentenceItem>(itemsById, id, "build_a_sentence"),
  );
  const emailItem = requireItem<WriteEmailItem>(
    itemsById,
    mock.sections.writing.email,
    "write_email",
  );
  const academicDiscussionItem = requireItem<AcademicDiscussionItem>(
    itemsById,
    mock.sections.writing.academic_discussion,
    "academic_discussion",
  );
  const interviewItem = requireItem<InterviewItem>(
    itemsById,
    mock.sections.speaking.interview,
    "interview",
  );

  return {
    mockId: mock.id,
    title: mock.title,
    blueprintId: blueprint.id,
    sectionOrder: blueprint.section_order,
    reading: {
      routerItems,
      routerTimeLimitS: blueprint.reading.modules.router.time_limit_s,
      stage2TimeLimitS: blueprint.reading.modules.stage2.time_limit_s,
      unscoredItemIds: [...mock.sections.reading.unscored],
      navigation: blueprint.reading.navigation,
      taskOrder: blueprint.reading.task_order_within_module,
    },
    writing: {
      buildASentenceItems,
      buildASentenceTimeLimitS: getWritingTimeLimit(blueprint, "build_a_sentence", 330),
      emailItem,
      emailTimeLimitS: getWritingTimeLimit(blueprint, "write_email", 420),
      academicDiscussionItem,
      academicDiscussionTimeLimitS: getWritingTimeLimit(blueprint, "academic_discussion", 600),
    },
    speaking: {
      micCheck: blueprint.speaking.mic_check,
      interviewItem,
      responseTimeS,
      prepTimeS,
    },
    resolvedStage2: {
      lower: orderReadingItems(stage2LowerRaw, blueprint.reading.task_order_within_module),
      upper: orderReadingItems(stage2UpperRaw, blueprint.reading.task_order_within_module),
    },
  };
}

/** Resolve Stage 2 Reading items for the routed `"lower"` or `"upper"` branch. */
export function resolveStage2Items(
  mock: MockDefinition,
  path: ReadingPath,
  itemsById: Readonly<Record<string, Item>>,
  blueprint?: BlueprintConfig,
): ReadingItem[] {
  if (mock.kind === "auto") {
    if (!blueprint) {
      throw new Error("BlueprintConfig is required to resolve Stage 2 items for an auto mock.");
    }
    const plan = buildMockPlan(mock, itemsById, blueprint);
    return path === "upper"
      ? (plan.resolvedStage2?.upper ?? [])
      : (plan.resolvedStage2?.lower ?? []);
  }

  const ids =
    path === "upper" ? mock.sections.reading.stage2_upper : mock.sections.reading.stage2_lower;
  const items = ids.map((id) =>
    requireItem<ReadingItem>(itemsById, id, [
      "complete_the_words",
      "daily_life",
      "academic_passage",
    ]),
  );

  return blueprint ? orderReadingItems(items, blueprint.reading.task_order_within_module) : items;
}
