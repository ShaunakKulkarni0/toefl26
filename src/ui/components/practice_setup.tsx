"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Minus, Play, Plus, Sparkles } from "lucide-react";
import {
  selectPracticeItems,
  type GradeResult,
  type Item,
  type PracticeDifficultyOption,
  type TaskType,
} from "@/core";
import { AnnotatedResponseWidget } from "./widget_annotated_response";
import { TutorChatWidget } from "./widget_tutor_chat";

/** Timing options supported in Practice Mode (`BUILD.md` §6.1). */
export type PracticeTimingMode = "exam" | "custom" | "untimed";

/** Feedback delivery options supported in Practice Mode (`BUILD.md` §6.1). */
export type PracticeFeedbackMode = "after_item" | "after_set";

/** Configuration produced by `PracticeSetup` and consumed by `PracticeRunner`. */
export interface PracticeConfig {
  taskType?: TaskType;
  difficulty: PracticeDifficultyOption;
  adaptiveDifficulty: number;
  quantity: number;
  timing: PracticeTimingMode;
  customMinutes: number;
  feedbackMode: PracticeFeedbackMode;
  focusTag?: string;
  focusTags?: string[];
  topicSubject?: string;
  includeDrafts: boolean;
}

/** Optional URL query parameter prefill (`?type=...&difficulty=...&tag=...&count=...`). */
export interface PracticeQueryPrefill {
  type?: string;
  difficulty?: string;
  tag?: string;
  count?: string;
}

/** Props for the Practice Mode setup and External Work Mode screen. */
export interface PracticeSetupProps {
  allItems: readonly Item[];
  recentlySeenIds?: readonly string[];
  weakTags?: readonly string[];
  initialQuery?: PracticeQueryPrefill;
  onStartPractice: (items: Item[], config: PracticeConfig) => void;
}

interface TaskTileMeta {
  value: TaskType;
  label: string;
  pluralLabel: string;
  description: string;
  examMinutes: number;
  group: "Reading" | "Writing" | "Speaking";
}

const TASK_GROUPS: ReadonlyArray<"Reading" | "Writing" | "Speaking"> = [
  "Reading",
  "Writing",
  "Speaking",
];

const TASK_TILES: ReadonlyArray<TaskTileMeta> = [
  {
    value: "complete_the_words",
    label: "Complete the Words",
    pluralLabel: "Complete the Words",
    description: "Fill 10 missing word endings in a short passage.",
    examMinutes: 3,
    group: "Reading",
  },
  {
    value: "daily_life",
    label: "Read in Daily Life",
    pluralLabel: "Read in Daily Life",
    description: "Read notices, emails, and schedules with short MCQs.",
    examMinutes: 3,
    group: "Reading",
  },
  {
    value: "academic_passage",
    label: "Academic Passage",
    pluralLabel: "Academic Passages",
    description: "Read an academic passage and answer comprehension items.",
    examMinutes: 5,
    group: "Reading",
  },
  {
    value: "build_a_sentence",
    label: "Build a Sentence",
    pluralLabel: "Build a Sentence",
    description: "Arrange scrambled words and chunks into a grammatical sentence.",
    examMinutes: 2,
    group: "Writing",
  },
  {
    value: "write_email",
    label: "Write an Email",
    pluralLabel: "Write an Email",
    description: "Compose a clear, well-structured email in 7 minutes.",
    examMinutes: 7,
    group: "Writing",
  },
  {
    value: "academic_discussion",
    label: "Academic Discussion",
    pluralLabel: "Academic Discussions",
    description: "Write an original contribution to a seminar discussion.",
    examMinutes: 10,
    group: "Writing",
  },
  {
    value: "interview",
    label: "Take an Interview",
    pluralLabel: "Interviews",
    description: "Answer 4 timed interview questions aloud.",
    examMinutes: 5,
    group: "Speaking",
  },
];

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  value: PracticeDifficultyOption;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 1,
    shortLabel: "1",
    description: "B1 (Foundational) — everyday vocabulary and direct sentence structures.",
  },
  {
    value: 2,
    shortLabel: "2",
    description: "B1+ / B2 (Developing) — moderate academic register and multi-step items.",
  },
  {
    value: 3,
    shortLabel: "3",
    description: "B2 (Exam Standard) — representative TOEFL iBT 2026 baseline difficulty.",
  },
  {
    value: 4,
    shortLabel: "4",
    description: "C1 (Challenging) — dense academic prose, nuance, and subtle distractors.",
  },
  {
    value: 5,
    shortLabel: "5",
    description: "C2 (Stretch) — highest-complexity syntax, inference, and precision.",
  },
  {
    value: "mixed",
    shortLabel: "Mixed",
    description: "Mixed (B1–C2) — balanced span across difficulty levels 1 through 5.",
  },
  {
    value: "adaptive",
    shortLabel: "Adaptive",
    description: "Adaptive — starts at Level 3 (B2) and adjusts after each response.",
  },
];

type ExternalTaskType = "write_email" | "academic_discussion" | "interview";

const EXTERNAL_TASK_OPTIONS: ReadonlyArray<{ value: ExternalTaskType; label: string }> = [
  { value: "write_email", label: "Write an Email" },
  { value: "academic_discussion", label: "Academic Discussion" },
  { value: "interview", label: "Take an Interview" },
];

function parseTaskTypeParam(raw: string | undefined): TaskType | undefined {
  if (!raw) return undefined;
  return TASK_TILES.some((opt) => opt.value === raw) ? (raw as TaskType) : undefined;
}

function parseDifficultyParam(raw: string | undefined): PracticeDifficultyOption {
  if (!raw) return "mixed";
  if (raw === "mixed" || raw === "adaptive") return raw;
  const num = Number(raw);
  if (num === 1 || num === 2 || num === 3 || num === 4 || num === 5) return num;
  return "mixed";
}

function parseCountParam(raw: string | undefined): number {
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 30) {
    return Math.round(parsed);
  }
  return 3;
}

function parseInitialTags(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function getTaskMeta(type: TaskType): TaskTileMeta | undefined {
  return TASK_TILES.find((t) => t.value === type);
}

function getExternalPromptPreview(item: Item): string {
  const rec = item as unknown as Record<string, unknown>;
  if (typeof rec.scenario === "string" && rec.scenario.length > 0) {
    return rec.scenario;
  }
  if (typeof rec.prompt === "string" && rec.prompt.length > 0) {
    return rec.prompt;
  }
  if (typeof rec.instructions === "string" && rec.instructions.length > 0) {
    return rec.instructions;
  }
  return `${item.topic.domain} • ${item.topic.subject} (${item.cefr})`;
}

/** Practice Mode top-down configuration form (`UI-UX.md` §7.3) + External Work Mode. */
export function PracticeSetup({
  allItems,
  recentlySeenIds = [],
  weakTags = [],
  initialQuery,
  onStartPractice,
}: PracticeSetupProps) {
  const [taskType, setTaskType] = useState<TaskType | "all">(() => {
    const fromQuery = parseTaskTypeParam(initialQuery?.type);
    if (fromQuery) return fromQuery;
    const firstWithItems = TASK_TILES.find((tile) =>
      allItems.some((item) => item.type === tile.value),
    );
    return firstWithItems?.value ?? "complete_the_words";
  });
  const [difficulty, setDifficulty] = useState<PracticeDifficultyOption>(() =>
    parseDifficultyParam(initialQuery?.difficulty),
  );
  const [quantity, setQuantity] = useState<number>(() => parseCountParam(initialQuery?.count));
  const [timing, setTiming] = useState<PracticeTimingMode>("exam");
  const [customMinutes, setCustomMinutes] = useState<number>(10);
  const [feedbackMode, setFeedbackMode] = useState<PracticeFeedbackMode>("after_item");
  const [selectedTags, setSelectedTags] = useState<string[]>(() =>
    parseInitialTags(initialQuery?.tag),
  );
  const [topicSubject, setTopicSubject] = useState<string>("");
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);
  const [showExternal, setShowExternal] = useState<boolean>(false);

  // External Work Mode state
  const [extTaskType, setExtTaskType] = useState<ExternalTaskType>("write_email");
  const [extItemId, setExtItemId] = useState<string>("");
  const [extQuestionN, setExtQuestionN] = useState<number>(1);
  const [extResponseText, setExtResponseText] = useState<string>("");
  const [extMinutes, setExtMinutes] = useState<string>("");
  const [extGrading, setExtGrading] = useState<boolean>(false);
  const [extError, setExtError] = useState<string | null>(null);
  const [extGradeResult, setExtGradeResult] = useState<GradeResult | null>(null);
  const [extTutorOpen, setExtTutorOpen] = useState<boolean>(false);
  const [extReviewSaved, setExtReviewSaved] = useState<boolean>(false);

  const countByTaskType = useMemo(() => {
    const counts: Partial<Record<TaskType, number>> = {};
    for (const item of allItems) {
      if (!includeDrafts && !item.reviewed) continue;
      counts[item.type] = (counts[item.type] ?? 0) + 1;
    }
    return counts;
  }, [allItems, includeDrafts]);

  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const item of allItems) {
      if (taskType !== "all" && item.type !== taskType) continue;
      for (const tag of item.tags) {
        tags.add(tag);
      }
    }
    for (const tag of selectedTags) {
      tags.add(tag);
    }
    const weakSet = new Set(weakTags);
    return [...tags].sort((a, b) => {
      const aWeak = weakSet.has(a) ? 0 : 1;
      const bWeak = weakSet.has(b) ? 0 : 1;
      if (aWeak !== bWeak) return aWeak - bWeak;
      return a.localeCompare(b);
    });
  }, [allItems, selectedTags, taskType, weakTags]);

  const availableSubjects = useMemo(() => {
    const subjects = new Set<string>();
    for (const item of allItems) {
      if (taskType !== "all" && item.type !== taskType) continue;
      if (item.topic.subject) {
        subjects.add(item.topic.subject);
      }
    }
    return [...subjects].sort();
  }, [allItems, taskType]);

  const selectionPool = useMemo(() => {
    if (selectedTags.length <= 1) return allItems;
    const tagSet = new Set(selectedTags);
    return allItems.filter((item) => item.tags.some((tag) => tagSet.has(tag)));
  }, [allItems, selectedTags]);

  const matchedPreviewItems = useMemo(
    () =>
      selectPracticeItems(
        selectionPool,
        {
          taskType: taskType === "all" ? undefined : taskType,
          difficulty,
          adaptiveDifficulty: 3,
          quantity,
          focusTag: selectedTags.length === 1 ? selectedTags[0] : undefined,
          topicSubject: topicSubject || undefined,
          includeDrafts,
        },
        recentlySeenIds,
        weakTags,
        42,
      ),
    [
      selectionPool,
      difficulty,
      includeDrafts,
      quantity,
      recentlySeenIds,
      selectedTags,
      taskType,
      topicSubject,
      weakTags,
    ],
  );

  const externalPool = useMemo(
    () => allItems.filter((item) => item.type === extTaskType && (includeDrafts || item.reviewed)),
    [allItems, extTaskType, includeDrafts],
  );

  const activeExternalItem = useMemo(
    () => externalPool.find((i) => i.id === extItemId) ?? externalPool[0] ?? null,
    [extItemId, externalPool],
  );

  const selectedDifficultyMeta =
    DIFFICULTY_OPTIONS.find((opt) => opt.value === difficulty) ?? DIFFICULTY_OPTIONS[5]!;

  const estimatedExamMinutes = useMemo(() => {
    if (matchedPreviewItems.length === 0) {
      if (taskType === "all") return quantity * 5;
      const meta = getTaskMeta(taskType);
      return quantity * (meta?.examMinutes ?? 5);
    }
    return matchedPreviewItems.reduce(
      (sum, item) => sum + (getTaskMeta(item.type)?.examMinutes ?? 5),
      0,
    );
  }, [matchedPreviewItems, quantity, taskType]);

  const summaryText = useMemo(() => {
    const count = matchedPreviewItems.length > 0 ? matchedPreviewItems.length : quantity;
    let taskLabel = "Mixed Tasks";
    if (taskType !== "all") {
      const meta = getTaskMeta(taskType);
      taskLabel = count === 1 ? (meta?.label ?? "Item") : (meta?.pluralLabel ?? "Items");
    } else if (count === 1) {
      taskLabel = "Mixed Task";
    }
    const diffPart =
      typeof difficulty === "number"
        ? `difficulty ${difficulty}`
        : difficulty === "mixed"
          ? "mixed difficulty"
          : "adaptive difficulty";
    const timePart =
      timing === "untimed"
        ? "untimed"
        : timing === "custom"
          ? `${customMinutes} min`
          : `${estimatedExamMinutes} min`;
    const feedbackPart =
      feedbackMode === "after_item" ? "feedback after each" : "feedback after set";
    return `${count} ${taskLabel} · ${diffPart} · ${timePart} · ${feedbackPart}`;
  }, [
    customMinutes,
    difficulty,
    estimatedExamMinutes,
    feedbackMode,
    matchedPreviewItems.length,
    quantity,
    taskType,
    timing,
  ]);

  function handleToggleTag(tag: string): void {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  function handleLaunch(): void {
    const seed = Date.now() >>> 0;
    const config: PracticeConfig = {
      taskType: taskType === "all" ? undefined : taskType,
      difficulty,
      adaptiveDifficulty: 3,
      quantity,
      timing,
      customMinutes,
      feedbackMode,
      focusTag: selectedTags[0],
      focusTags: selectedTags.length > 0 ? selectedTags : undefined,
      topicSubject: topicSubject || undefined,
      includeDrafts,
    };
    const chosen = selectPracticeItems(
      selectionPool,
      {
        taskType: config.taskType,
        difficulty: config.difficulty,
        adaptiveDifficulty: config.adaptiveDifficulty,
        quantity: config.quantity,
        focusTag: selectedTags.length === 1 ? selectedTags[0] : undefined,
        topicSubject: config.topicSubject,
        includeDrafts: config.includeDrafts,
      },
      recentlySeenIds,
      weakTags,
      seed,
    );
    onStartPractice(chosen, config);
  }

  async function handleExternalGrade(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!activeExternalItem || extResponseText.trim().length === 0 || extGrading) {
      return;
    }
    setExtGrading(true);
    setExtError(null);
    setExtGradeResult(null);
    setExtReviewSaved(false);

    const parsedMins = Number(extMinutes);
    const timeUsedMs =
      Number.isFinite(parsedMins) && parsedMins > 0 ? Math.round(parsedMins * 60_000) : undefined;

    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: activeExternalItem.id,
          taskType: activeExternalItem.type,
          origin: "external",
          responseText: extResponseText.trim(),
          transcript: extTaskType === "interview" ? extResponseText.trim() : undefined,
          questionNumber: extTaskType === "interview" ? extQuestionN : undefined,
          timeUsedMs,
        }),
      });
      const data = (await res.json()) as {
        result?: GradeResult;
        gradeResult?: GradeResult;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Grading failed (${res.status})`);
      }
      const grade = data.result ?? data.gradeResult;
      if (!grade) {
        throw new Error("Grader returned no result.");
      }
      setExtGradeResult(grade);
    } catch (err) {
      setExtError(err instanceof Error ? err.message : "External grading failed.");
    } finally {
      setExtGrading(false);
    }
  }

  async function handleAddExternalReview(): Promise<void> {
    if (!activeExternalItem) return;
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: activeExternalItem.id,
          taskType: activeExternalItem.type,
        }),
      });
      if (res.ok) {
        setExtReviewSaved(true);
      }
    } catch {
      // ignore transient review save failure
    }
  }

  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A5F] " +
    "focus-visible:ring-offset-1";
  const sectionCardCls = [
    "space-y-4 rounded-[3px] border border-[var(--exam-panel-border)]",
    "bg-[var(--bg-surface)] p-5",
  ].join(" ");
  const selectCls = [
    "w-full rounded-[3px] border border-[var(--exam-panel-border)]",
    "bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]",
    focusRingCls,
  ].join(" ");
  const actionBtnCls = [
    "rounded-[3px] border border-[var(--exam-panel-border)] bg-[var(--bg-surface)]",
    "px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]",
    "hover:bg-[var(--bg-canvas)]",
    focusRingCls,
  ].join(" ");
  const weakTagSet = new Set(weakTags);

  return (
    <div className="mx-auto max-w-4xl pb-24">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Targeted Practice
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Select a task type, difficulty, set size, timing, and feedback timing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/review" className={actionBtnCls}>
            Spaced Review
          </Link>
          <Link href="/" className={actionBtnCls}>
            Dashboard
          </Link>
        </div>
      </div>

      <div className="space-y-5">
        {!showExternal && (
          <>
            {/* 1. Task Type: 7 large radio tiles grouped under Reading, Writing, Speaking */}
            <section aria-labelledby="practice-task-heading" className={sectionCardCls}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="practice-task-heading"
                    className={[
                      "text-sm font-semibold uppercase tracking-wide",
                      "text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    1. Task Type
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Choose one of the 7 TOEFL iBT 2026 tasks or mix all tasks.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTaskType("all")}
                  aria-pressed={taskType === "all"}
                  className={[
                    "rounded-[3px] border px-2.5 py-1 text-xs font-semibold transition-colors",
                    focusRingCls,
                    taskType === "all"
                      ? "border-[#1F3A5F] bg-[#EDF3FA] text-[#1F3A5F]"
                      : "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] " +
                        "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  Mix all 7 tasks
                </button>
              </div>

              <div role="radiogroup" aria-labelledby="practice-task-heading" className="space-y-4">
                {TASK_GROUPS.map((group) => {
                  const groupTiles = TASK_TILES.filter((t) => t.group === group);
                  return (
                    <div key={group} className="space-y-2">
                      <h3
                        className={[
                          "text-xs font-semibold uppercase tracking-wider",
                          "text-[var(--text-secondary)]",
                        ].join(" ")}
                      >
                        {group}
                      </h3>
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        {groupTiles.map((tile) => {
                          const selected = taskType === tile.value;
                          const availableCount = countByTaskType[tile.value] ?? 0;
                          return (
                            <label
                              key={tile.value}
                              className={[
                                "flex cursor-pointer flex-col justify-between gap-2",
                                "rounded-[3px] border p-3.5 transition-colors",
                                selected
                                  ? "border-[#1F3A5F] bg-[#EDF3FA] text-[#1A1A1A]"
                                  : "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] " +
                                    "text-[var(--text-primary)] hover:border-[#1F3A5F]/60",
                              ].join(" ")}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2.5">
                                  <input
                                    type="radio"
                                    name="practice-task-type"
                                    value={tile.value}
                                    checked={selected}
                                    onChange={() => setTaskType(tile.value)}
                                    className="mt-0.5 h-4 w-4 accent-[#1F3A5F]"
                                  />
                                  <span className="text-sm font-semibold leading-snug">
                                    {tile.label}
                                  </span>
                                </div>
                                <span
                                  className={[
                                    "shrink-0 rounded-[3px] border px-1.5 py-0.5",
                                    "text-[11px] font-medium tabular-nums",
                                    selected
                                      ? "border-[#1F3A5F]/30 bg-white text-[#1F3A5F]"
                                      : "border-[var(--exam-panel-border)] " +
                                        "bg-[var(--bg-surface)] text-[var(--text-secondary)]",
                                  ].join(" ")}
                                >
                                  {availableCount}
                                </span>
                              </div>
                              <p
                                className={[
                                  "pl-6 text-xs leading-relaxed",
                                  selected ? "text-[#334155]" : "text-[var(--text-secondary)]",
                                ].join(" ")}
                              >
                                {tile.description}
                              </p>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. Difficulty: segmented control (1, 2, 3, 4, 5, Mixed, Adaptive) */}
            <section aria-labelledby="practice-difficulty-heading" className={sectionCardCls}>
              <h2
                id="practice-difficulty-heading"
                className={[
                  "text-sm font-semibold uppercase tracking-wide",
                  "text-[var(--text-primary)]",
                ].join(" ")}
              >
                2. Difficulty
              </h2>
              <div
                role="radiogroup"
                aria-labelledby="practice-difficulty-heading"
                className={[
                  "grid grid-cols-4 gap-1 rounded-[3px] border",
                  "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-1 sm:grid-cols-7",
                ].join(" ")}
              >
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const active = difficulty === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setDifficulty(opt.value)}
                      className={[
                        "rounded-[2px] px-2.5 py-2 text-xs font-semibold transition-colors",
                        focusRingCls,
                        active
                          ? "bg-[#1F3A5F] text-white"
                          : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]",
                      ].join(" ")}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {selectedDifficultyMeta.description}
              </p>
            </section>

            {/* 3. Quantity, 4. Timing, 5. Feedback */}
            <div className="grid gap-5 md:grid-cols-3">
              {/* 3. Quantity: clean - / + stepper */}
              <section aria-labelledby="practice-quantity-heading" className={sectionCardCls}>
                <h2
                  id="practice-quantity-heading"
                  className={[
                    "text-sm font-semibold uppercase tracking-wide",
                    "text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  3. Quantity
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className={[
                      "flex h-9 w-9 items-center justify-center rounded-[3px] border",
                      "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
                      "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]",
                      "disabled:cursor-not-allowed disabled:opacity-40",
                      focusRingCls,
                    ].join(" ")}
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div
                    className={[
                      "flex h-9 flex-1 items-center justify-center rounded-[3px] border",
                      "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] px-3",
                      "text-sm font-semibold tabular-nums text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {quantity} {quantity === 1 ? "item" : "items"}
                  </div>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={quantity >= 30}
                    onClick={() => setQuantity((q) => Math.min(30, q + 1))}
                    className={[
                      "flex h-9 w-9 items-center justify-center rounded-[3px] border",
                      "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
                      "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]",
                      "disabled:cursor-not-allowed disabled:opacity-40",
                      focusRingCls,
                    ].join(" ")}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {matchedPreviewItems.length} matching item
                  {matchedPreviewItems.length === 1 ? "" : "s"} available.
                </p>
              </section>

              {/* 4. Timing: Exam / Custom / Untimed */}
              <section aria-labelledby="practice-timing-heading" className={sectionCardCls}>
                <h2
                  id="practice-timing-heading"
                  className={[
                    "text-sm font-semibold uppercase tracking-wide",
                    "text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  4. Timing
                </h2>
                <div
                  role="radiogroup"
                  aria-labelledby="practice-timing-heading"
                  className={[
                    "grid grid-cols-3 gap-1 rounded-[3px] border",
                    "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-1",
                  ].join(" ")}
                >
                  {(
                    [
                      { value: "exam", label: "Exam" },
                      { value: "custom", label: "Custom" },
                      { value: "untimed", label: "Untimed" },
                    ] as const
                  ).map((opt) => {
                    const active = timing === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setTiming(opt.value)}
                        className={[
                          "rounded-[2px] px-2 py-1.5 text-xs font-semibold transition-colors",
                          focusRingCls,
                          active
                            ? "bg-[#1F3A5F] text-white"
                            : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]",
                        ].join(" ")}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {timing === "custom" ? (
                  <div className="flex items-center gap-2 text-xs">
                    <label htmlFor="custom-minutes-input" className="text-[var(--text-secondary)]">
                      Minutes:
                    </label>
                    <input
                      id="custom-minutes-input"
                      type="number"
                      min={1}
                      max={120}
                      value={customMinutes}
                      onChange={(e) =>
                        setCustomMinutes(Math.min(120, Math.max(1, Number(e.target.value) || 10)))
                      }
                      className={[
                        "w-20 rounded-[3px] border border-[var(--exam-panel-border)]",
                        "bg-[var(--bg-canvas)] px-2 py-1 text-xs font-semibold tabular-nums",
                        focusRingCls,
                      ].join(" ")}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {timing === "exam"
                      ? `Standard exam pace (~${estimatedExamMinutes} min total).`
                      : "No countdown limit."}
                  </p>
                )}
              </section>

              {/* 5. Feedback: After each item / After the set */}
              <section aria-labelledby="practice-feedback-heading" className={sectionCardCls}>
                <h2
                  id="practice-feedback-heading"
                  className={[
                    "text-sm font-semibold uppercase tracking-wide",
                    "text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  5. Feedback
                </h2>
                <div
                  role="radiogroup"
                  aria-labelledby="practice-feedback-heading"
                  className={[
                    "grid grid-cols-2 gap-1 rounded-[3px] border",
                    "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-1",
                  ].join(" ")}
                >
                  {(
                    [
                      { value: "after_item", label: "After each item" },
                      { value: "after_set", label: "After the set" },
                    ] as const
                  ).map((opt) => {
                    const active = feedbackMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setFeedbackMode(opt.value)}
                        className={[
                          "rounded-[2px] px-2 py-1.5 text-xs font-semibold transition-colors",
                          focusRingCls,
                          active
                            ? "bg-[#1F3A5F] text-white"
                            : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]",
                        ].join(" ")}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {feedbackMode === "after_item"
                    ? "Check answers and read explanations immediately per item."
                    : "Hold all answers and explanations until the full set finishes."}
                </p>
              </section>
            </div>
          </>
        )}

        {/* 6. Focus: multi-select skill pills, topic filter, drafts toggle, External Work Mode */}
        <section aria-labelledby="practice-focus-heading" className={sectionCardCls}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="practice-focus-heading"
              className="text-sm font-semibold uppercase tracking-wide text-[var(--text-primary)]"
            >
              6. Focus &amp; Options
            </h2>
            {selectedTags.length > 0 && !showExternal && (
              <button
                type="button"
                onClick={() => setSelectedTags([])}
                className="text-xs font-medium text-[#1F3A5F] hover:underline"
              >
                Clear {selectedTags.length} tag{selectedTags.length === 1 ? "" : "s"}
              </button>
            )}
          </div>

          {!showExternal && (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Skill Tags (optional)
                </p>
                {availableTags.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    No skill tags available for this filter.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {availableTags.map((tag) => {
                      const active = selectedTags.includes(tag);
                      const isWeak = weakTagSet.has(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleTag(tag)}
                          className={[
                            "inline-flex items-center gap-1.5 rounded-[3px] border",
                            "px-2.5 py-1 text-xs font-medium transition-colors",
                            focusRingCls,
                            active
                              ? "border-[#1F3A5F] bg-[#1F3A5F] text-white"
                              : "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] " +
                                "text-[var(--text-primary)] hover:border-[#1F3A5F]/60",
                          ].join(" ")}
                        >
                          <span>{tag}</span>
                          {isWeak && (
                            <span
                              className={[
                                "rounded-[2px] px-1 text-[10px] font-semibold",
                                active ? "bg-white/20 text-white" : "bg-[#FFF8E6] text-[#92400E]",
                              ].join(" ")}
                            >
                              Weak
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm">
                  <span className="block text-xs font-semibold text-[var(--text-primary)]">
                    Topic Filter
                  </span>
                  <select
                    value={topicSubject}
                    onChange={(e) => setTopicSubject(e.target.value)}
                    className={selectCls}
                  >
                    <option value="">All topics</option>
                    {availableSubjects.map((subject) => (
                      <option key={subject} value={subject}>
                        {subject}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-col justify-end gap-2.5 pt-1">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Include unreviewed AI drafts
                      </span>
                      {includeDrafts && (
                        <span
                          className={[
                            "ml-2 rounded-[2px] bg-[#FFF8E6] px-1.5 py-0.5 text-[10px]",
                            "font-semibold text-[#92400E]",
                          ].join(" ")}
                        >
                          Unreviewed badge
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={includeDrafts}
                      aria-label="Include unreviewed AI drafts"
                      onClick={() => setIncludeDrafts((prev) => !prev)}
                      className={[
                        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center",
                        "rounded-full border transition-colors",
                        focusRingCls,
                        includeDrafts
                          ? "border-[#1F3A5F] bg-[#1F3A5F]"
                          : "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
                      ].join(" ")}
                    >
                      <span
                        className={[
                          "inline-block h-4 w-4 transform rounded-full transition-transform",
                          includeDrafts
                            ? "translate-x-5 bg-white"
                            : "translate-x-1 bg-[var(--text-secondary)]",
                        ].join(" ")}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* External Work Mode toggle */}
          <div
            className={[
              "flex items-center justify-between gap-3 border-t",
              "border-[var(--exam-panel-border)] pt-3.5",
            ].join(" ")}
          >
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                External Work Mode
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Paste an Email, Academic Discussion, or Interview response written outside the app.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showExternal}
              aria-label="External Work Mode"
              onClick={() => setShowExternal((prev) => !prev)}
              className={[
                "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center",
                "rounded-full border transition-colors",
                focusRingCls,
                showExternal
                  ? "border-[#1F3A5F] bg-[#1F3A5F]"
                  : "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
              ].join(" ")}
            >
              <span
                className={[
                  "inline-block h-4 w-4 transform rounded-full transition-transform",
                  showExternal
                    ? "translate-x-5 bg-white"
                    : "translate-x-1 bg-[var(--text-secondary)]",
                ].join(" ")}
              />
            </button>
          </div>
        </section>

        {/* External Work Mode panel */}
        {showExternal && (
          <section aria-label="External work mode" className={sectionCardCls}>
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <ClipboardCheck className="h-4 w-4 text-[#1F3A5F]" aria-hidden="true" />
                <span>External Work Mode</span>
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Select a prompt and paste your response or spoken transcript for AI diagnostic
                grading.
              </p>
            </div>

            <form onSubmit={handleExternalGrade} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm">
                  <span className="block text-xs font-semibold">Task Type</span>
                  <select
                    value={extTaskType}
                    onChange={(e) => {
                      setExtTaskType(e.target.value as ExternalTaskType);
                      setExtItemId("");
                      setExtGradeResult(null);
                    }}
                    className={selectCls}
                  >
                    {EXTERNAL_TASK_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 text-sm">
                  <span className="block text-xs font-semibold">Prompt Item</span>
                  <select
                    value={activeExternalItem?.id ?? ""}
                    onChange={(e) => {
                      setExtItemId(e.target.value);
                      setExtGradeResult(null);
                    }}
                    className={selectCls}
                  >
                    {externalPool.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.topic.subject} ({item.id}
                        {!item.reviewed ? " • Unreviewed" : ""})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {activeExternalItem && (
                <div
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-canvas)] p-3.5 text-sm",
                  ].join(" ")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {activeExternalItem.topic.subject} ({activeExternalItem.id})
                    </span>
                    {!activeExternalItem.reviewed && (
                      <span
                        className={[
                          "rounded-[2px] bg-[#FFF8E6] px-2 py-0.5 text-xs",
                          "font-semibold text-[#92400E]",
                        ].join(" ")}
                      >
                        Unreviewed
                      </span>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">
                    {getExternalPromptPreview(activeExternalItem)}
                  </p>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                {extTaskType === "interview" && (
                  <label className="space-y-1.5 text-sm">
                    <span className="block text-xs font-semibold">Interview Question (1–4)</span>
                    <select
                      value={extQuestionN}
                      onChange={(e) => setExtQuestionN(Number(e.target.value))}
                      className={selectCls}
                    >
                      <option value={1}>Question 1</option>
                      <option value={2}>Question 2</option>
                      <option value={3}>Question 3</option>
                      <option value={4}>Question 4</option>
                    </select>
                  </label>
                )}

                <label className="space-y-1.5 text-sm">
                  <span className="block text-xs font-semibold">
                    Optional Time Spent (minutes)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={extMinutes}
                    onChange={(e) => setExtMinutes(e.target.value)}
                    placeholder="e.g. 7"
                    className={selectCls}
                  />
                </label>
              </div>

              <label className="block space-y-1.5 text-sm">
                <span className="block text-xs font-semibold">
                  {extTaskType === "interview"
                    ? "Paste Spoken Transcript"
                    : "Paste Written Response"}
                </span>
                <textarea
                  rows={7}
                  value={extResponseText}
                  onChange={(e) => setExtResponseText(e.target.value)}
                  placeholder="Paste your response or transcript here..."
                  className={[
                    "w-full rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-canvas)] p-3 text-sm",
                    focusRingCls,
                  ].join(" ")}
                />
              </label>

              {extError && (
                <p role="alert" className="text-xs font-medium text-[#B3261E]">
                  {extError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    extGrading || !activeExternalItem || extResponseText.trim().length === 0
                  }
                  className={[
                    "inline-flex items-center gap-2 rounded-[3px] bg-[#1F3A5F] px-4 py-2",
                    "text-sm font-semibold text-white hover:bg-[#172C49] disabled:opacity-50",
                    focusRingCls,
                  ].join(" ")}
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>{extGrading ? "Grading..." : "Grade External Response"}</span>
                </button>
              </div>
            </form>

            {(extGrading || extError || extGradeResult) && activeExternalItem && (
              <div className="space-y-3 pt-2">
                {extGradeResult && (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setExtTutorOpen(true)}
                      className={actionBtnCls}
                    >
                      Explain more
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAddExternalReview()}
                      disabled={extReviewSaved}
                      className={`${actionBtnCls} disabled:opacity-60`}
                    >
                      {extReviewSaved ? "Added to review" : "Add to review"}
                    </button>
                  </div>
                )}
                <AnnotatedResponseWidget
                  taskLabel={
                    EXTERNAL_TASK_OPTIONS.find((t) => t.value === extTaskType)?.label ??
                    "External Response"
                  }
                  responseText={extResponseText}
                  grade={extGradeResult}
                  status={extError ? "failed" : undefined}
                  errorMessage={extError ?? undefined}
                />
              </div>
            )}

            {activeExternalItem && (
              <TutorChatWidget
                isOpen={extTutorOpen}
                onClose={() => setExtTutorOpen(false)}
                itemId={activeExternalItem.id}
                questionId={extTaskType === "interview" ? `q${extQuestionN}` : undefined}
                userAnswer={extResponseText}
                gradeResult={extGradeResult ?? undefined}
                itemLabel={activeExternalItem.topic.subject}
              />
            )}
          </section>
        )}
      </div>

      {/* Sticky bottom summary bar */}
      {!showExternal && (
        <div
          className={[
            "sticky bottom-0 z-20 mt-6 flex flex-wrap items-center justify-between gap-3",
            "rounded-[3px] border border-[var(--exam-panel-border)]",
            "bg-[var(--bg-surface)] px-5 py-3.5",
          ].join(" ")}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-primary)]">{summaryText}</p>
            {matchedPreviewItems.length === 0 && (
              <p className="text-xs text-[#B3261E]">
                No items match the current filters. Try clearing a tag or switching difficulty.
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={matchedPreviewItems.length === 0}
            onClick={handleLaunch}
            className={[
              "inline-flex shrink-0 items-center gap-2 rounded-[3px] bg-[#1F3A5F] px-5 py-2.5",
              "text-sm font-semibold text-white hover:bg-[#172C49]",
              "disabled:cursor-not-allowed disabled:opacity-50",
              focusRingCls,
            ].join(" ")}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>Start practice</span>
          </button>
        </div>
      )}
    </div>
  );
}
