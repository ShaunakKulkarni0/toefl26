"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Mic,
  Minus,
  PenLine,
  Play,
  Plus,
  Shuffle,
  Sparkles,
} from "lucide-react";
import {
  getSkillTagMeta,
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

/** Pool filter mode controlling how solved vs unsolved items are selected. */
export type PracticePoolFilter = "unsolved_first" | "only_unsolved" | "all";

/** Per-task-type solved/accuracy progress computed from SQLite history. */
export interface TaskTypeProgress {
  total: number;
  solved: number;
  mastered: number;
  attempts: number;
  accuracyPct: number | null;
}

/** Overall learner practice progress summary returned by `GET /api/practice/items`. */
export interface PracticeProgressSummary {
  totalItems: number;
  solvedCount: number;
  masteredCount: number;
  solvedItemIds: string[];
  masteredItemIds: string[];
  byTaskType: Partial<Record<TaskType, TaskTypeProgress>>;
  dueReviewCount: number;
}

/** Configuration produced by `PracticeSetup` and consumed by `PracticeRunner`. */
export interface PracticeConfig {
  taskType?: TaskType;
  difficulty: PracticeDifficultyOption;
  adaptiveDifficulty: number;
  quantity: number;
  timing: PracticeTimingMode;
  customMinutes: number;
  feedbackMode: PracticeFeedbackMode;
  poolFilter?: PracticePoolFilter;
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

/** Props for the Practice Hub setup and External Work grading screen. */
export interface PracticeSetupProps {
  allItems: readonly Item[];
  recentlySeenIds?: readonly string[];
  weakTags?: readonly string[];
  progress?: PracticeProgressSummary;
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

interface SectionSpec {
  id: "Reading" | "Writing" | "Speaking";
  subtitle: string;
  accentBorderCls: string;
  badgeCls: string;
}

const SECTION_SPECS: readonly SectionSpec[] = [
  {
    id: "Reading",
    subtitle: "Build speed on missing word endings, everyday texts, and academic passages.",
    accentBorderCls: "border-t-[3px] border-t-[#1F3A5F]",
    badgeCls: "bg-[#EDF3FA] text-[#1F3A5F]",
  },
  {
    id: "Writing",
    subtitle: "Drill sentence syntax, timed situational emails, and seminar discussions.",
    accentBorderCls: "border-t-[3px] border-t-[#2F6FB2]",
    badgeCls: "bg-[#EAF2FB] text-[#1E4F8A]",
  },
  {
    id: "Speaking",
    subtitle: "Practise spontaneous responses to 4 connected interview questions aloud.",
    accentBorderCls: "border-t-[3px] border-t-[#0F766E]",
    badgeCls: "bg-[#E6F4F1] text-[#0F766E]",
  },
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
    value: "mixed",
    shortLabel: "Mixed",
    description: "Mixed (B1–C2) — balanced span across difficulty levels 1 through 5.",
  },
  {
    value: "adaptive",
    shortLabel: "Adaptive",
    description: "Adaptive — starts at Level 3 (B2) and adjusts after each response.",
  },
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
];

type ExternalTaskType = "write_email" | "academic_discussion" | "interview";
type HubTab = "drills" | "external";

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

function getSectionIcon(group: SectionSpec["id"]) {
  if (group === "Reading") {
    return <BookOpen className="h-4 w-4 text-[#1F3A5F]" aria-hidden="true" />;
  }
  if (group === "Writing") {
    return <PenLine className="h-4 w-4 text-[#2F6FB2]" aria-hidden="true" />;
  }
  return <Mic className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />;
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

/**
 * Practice Hub featuring overall progress tracking, clearly separated Reading/Writing/Speaking
 * section cards with per-task solved metrics & 1-click Quick Start, human-readable skill focus
 * filters, and a dedicated "Grade Your Own Work" tab.
 */
export function PracticeSetup({
  allItems,
  recentlySeenIds = [],
  weakTags = [],
  progress,
  initialQuery,
  onStartPractice,
}: PracticeSetupProps) {
  const [activeTab, setActiveTab] = useState<HubTab>("drills");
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
  const [poolFilter, setPoolFilter] = useState<PracticePoolFilter>("unsolved_first");
  const [selectedTags, setSelectedTags] = useState<string[]>(() =>
    parseInitialTags(initialQuery?.tag),
  );
  const [hoveredTag, setHoveredTag] = useState<string | null>(null);
  const [topicSubject, setTopicSubject] = useState<string>("");
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);

  // External Work Mode state
  const [extTaskType, setExtTaskType] = useState<ExternalTaskType>("write_email");
  const [extItemId, setExtItemId] = useState<string>("");
  const [extQuestionN, setExtQuestionN] = useState<number>(1);
  const [extResponseText, setExtResponseText] = useState<string>("");
  const [extMinutes, setExtMinutes] = useState<string>("");
  const [extGrading, setExtGrading] = useState<boolean>(false);
  const [extError, setExtError] = useState<string | null>(null);
  const [extGradeResult, setExtGradeResult] = useState<GradeResult | null>(null);
  const [extGradeModel, setExtGradeModel] = useState<string | undefined>(undefined);
  const [extTutorOpen, setExtTutorOpen] = useState<boolean>(false);
  const [extReviewSaved, setExtReviewSaved] = useState<boolean>(false);

  const solvedIdSet = useMemo(
    () => new Set(progress?.solvedItemIds ?? []),
    [progress?.solvedItemIds],
  );

  const prioritizedRecentIds = useMemo(() => {
    if (poolFilter === "all") return recentlySeenIds;
    return Array.from(new Set([...recentlySeenIds, ...solvedIdSet]));
  }, [poolFilter, recentlySeenIds, solvedIdSet]);

  const countByTaskType = useMemo(() => {
    const counts: Partial<Record<TaskType, number>> = {};
    for (const item of allItems) {
      if (!includeDrafts && !item.reviewed) continue;
      counts[item.type] = (counts[item.type] ?? 0) + 1;
    }
    return counts;
  }, [allItems, includeDrafts]);

  const availableTagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allItems) {
      if (!includeDrafts && !item.reviewed) continue;
      if (taskType !== "all" && item.type !== taskType) continue;
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    for (const tag of selectedTags) {
      if (!counts.has(tag)) counts.set(tag, 0);
    }
    const weakSet = new Set(weakTags);
    return [...counts.entries()]
      .sort(([tagA], [tagB]) => {
        const aWeak = weakSet.has(tagA) ? 0 : 1;
        const bWeak = weakSet.has(tagB) ? 0 : 1;
        if (aWeak !== bWeak) return aWeak - bWeak;
        return getSkillTagMeta(tagA).label.localeCompare(getSkillTagMeta(tagB).label);
      })
      .map(([tag, count]) => ({ tag, count, meta: getSkillTagMeta(tag) }));
  }, [allItems, includeDrafts, selectedTags, taskType, weakTags]);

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
    let base = allItems;
    if (poolFilter === "only_unsolved") {
      base = base.filter((item) => !solvedIdSet.has(item.id));
    }
    if (selectedTags.length > 1) {
      const tagSet = new Set(selectedTags);
      base = base.filter((item) => item.tags.some((tag) => tagSet.has(tag)));
    }
    return base;
  }, [allItems, poolFilter, selectedTags, solvedIdSet]);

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
        prioritizedRecentIds,
        weakTags,
        42,
      ),
    [
      difficulty,
      includeDrafts,
      prioritizedRecentIds,
      quantity,
      selectedTags,
      selectionPool,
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
    DIFFICULTY_OPTIONS.find((opt) => opt.value === difficulty) ?? DIFFICULTY_OPTIONS[0]!;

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

  const overallTotal = progress?.totalItems ?? allItems.filter((i) => i.reviewed).length;
  const overallSolved = progress?.solvedCount ?? 0;
  const overallMastered = progress?.masteredCount ?? 0;
  const overallPct = overallTotal > 0 ? Math.round((overallSolved / overallTotal) * 100) : 0;

  const selectedTaskTitle =
    taskType === "all" ? "Mixed Tasks (All 7)" : (getTaskMeta(taskType)?.label ?? "Drill");

  const summaryText = useMemo(() => {
    const count = matchedPreviewItems.length > 0 ? matchedPreviewItems.length : quantity;
    let taskLabel = "Mixed Tasks";
    if (taskType !== "all") {
      const meta = getTaskMeta(taskType);
      taskLabel = count === 1 ? (meta?.label ?? "Item") : (meta?.pluralLabel ?? "Items");
    } else if (count === 1) {
      taskLabel = "Mixed Task";
    }
    const poolPart =
      poolFilter === "only_unsolved"
        ? "unsolved only"
        : poolFilter === "unsolved_first"
          ? "unsolved first"
          : "all items";
    const diffPart =
      typeof difficulty === "number"
        ? `level ${difficulty}`
        : difficulty === "mixed"
          ? "mixed level"
          : "adaptive";
    const timePart =
      timing === "untimed"
        ? "untimed"
        : timing === "custom"
          ? `${customMinutes} min`
          : `~${estimatedExamMinutes} min`;
    return `${count} ${taskLabel} · ${poolPart} · ${diffPart} · ${timePart}`;
  }, [
    customMinutes,
    difficulty,
    estimatedExamMinutes,
    matchedPreviewItems.length,
    poolFilter,
    quantity,
    taskType,
    timing,
  ]);

  function handleSelectTask(nextType: TaskType | "all"): void {
    setTaskType(nextType);
    setSelectedTags([]);
    setHoveredTag(null);
    setTopicSubject("");
  }

  function handleToggleTag(tag: string): void {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  function handleQuickStart(targetType: TaskType): void {
    const taskPool = allItems.filter((item) => {
      if (item.type !== targetType) return false;
      if (!includeDrafts && !item.reviewed) return false;
      return true;
    });
    const unsolvedCount = taskPool.filter((i) => !solvedIdSet.has(i.id)).length;
    const quickQty = Math.max(1, Math.min(3, unsolvedCount > 0 ? unsolvedCount : taskPool.length));
    const seed = Date.now() >>> 0;
    const config: PracticeConfig = {
      taskType: targetType,
      difficulty: "mixed",
      adaptiveDifficulty: 3,
      quantity: quickQty,
      timing: "exam",
      customMinutes: 10,
      feedbackMode: "after_item",
      poolFilter: "unsolved_first",
      includeDrafts,
    };
    const chosen = selectPracticeItems(
      taskPool,
      {
        taskType: targetType,
        difficulty: "mixed",
        adaptiveDifficulty: 3,
        quantity: quickQty,
        includeDrafts,
      },
      Array.from(new Set([...recentlySeenIds, ...solvedIdSet])),
      weakTags,
      seed,
    );
    onStartPractice(chosen, config);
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
      poolFilter,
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
      prioritizedRecentIds,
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
    setExtGradeModel(undefined);
    setExtReviewSaved(false);

    const parsedMins = Number(extMinutes);
    const timeMs =
      Number.isFinite(parsedMins) && parsedMins > 0 ? Math.round(parsedMins * 60_000) : 0;

    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: activeExternalItem.id,
          taskType: activeExternalItem.type,
          origin: "external",
          answer: extResponseText.trim(),
          transcript: extTaskType === "interview" ? extResponseText.trim() : undefined,
          questionId: extTaskType === "interview" ? `q${extQuestionN}` : undefined,
          timeMs,
        }),
      });
      const data = (await res.json()) as {
        status?: string;
        model?: string;
        result?: GradeResult | null;
        gradeResult?: GradeResult | null;
        error?: string;
        errorMessage?: string | null;
      };
      if (!res.ok || data.status === "failed") {
        throw new Error(data.error ?? data.errorMessage ?? `Grading failed (${res.status})`);
      }
      const grade = data.result ?? data.gradeResult;
      if (!grade) {
        throw new Error("Grader returned no result.");
      }
      setExtGradeResult(grade);
      setExtGradeModel(data.model);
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
  const panelCls = [
    "rounded-[4px] border border-[var(--exam-panel-border)]",
    "bg-[var(--bg-surface)] p-5",
  ].join(" ");
  const selectCls = [
    "w-full rounded-[3px] border border-[var(--exam-panel-border)]",
    "bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]",
    focusRingCls,
  ].join(" ");
  const actionBtnCls = [
    "inline-flex items-center gap-1.5 rounded-[3px] border",
    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)]",
    "px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]",
    "hover:bg-[var(--bg-canvas)]",
    focusRingCls,
  ].join(" ");
  const weakTagSet = new Set(weakTags);

  const activeDescriptionTags = hoveredTag ? [hoveredTag] : selectedTags.slice(0, 2);

  return (
    <div className="mx-auto max-w-5xl pb-24">
      {/* Header + top actions */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Practice Hub
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Pick a section to start a quick drill in one click, or customize focus and pacing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/review" className={actionBtnCls}>
            <span>Spaced Review</span>
            {(progress?.dueReviewCount ?? 0) > 0 && (
              <span
                className={[
                  "rounded-[2px] bg-[#1F3A5F] px-1.5 py-0.5 text-[10px]",
                  "font-semibold tabular-nums text-white",
                ].join(" ")}
              >
                {progress?.dueReviewCount} due
              </span>
            )}
          </Link>
          <Link href="/content-health#draft-generator" className={actionBtnCls}>
            Content &amp; Drafts
          </Link>
          <Link href="/dashboard" className={actionBtnCls}>
            Dashboard
          </Link>
        </div>
      </div>

      {/* Overall Practice Progress Banner */}
      <section
        aria-label="Practice progress summary"
        className={[
          "mb-5 flex flex-wrap items-center justify-between gap-4 rounded-[4px] border",
          "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-5 py-3.5",
        ].join(" ")}
      >
        <div className="min-w-[220px] flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              Bank Progress: {overallSolved} / {overallTotal} items solved ({overallPct}%)
            </span>
            <span className="text-[var(--text-secondary)]">
              {overallMastered} mastered · {Math.max(0, overallTotal - overallSolved)} remaining
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={overallPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Overall solved progress"
            className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E9EDF2] dark:bg-slate-800"
          >
            <div
              className="h-full bg-[#1F3A5F] transition-all"
              style={{ width: `${overallPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Clean Mode Tabs: Practice Drills vs Grade Your Own Work */}
      <div
        role="tablist"
        aria-label="Practice mode tabs"
        className={[
          "mb-6 inline-flex rounded-[4px] border border-[var(--exam-panel-border)]",
          "bg-[var(--bg-surface)] p-1",
        ].join(" ")}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "drills"}
          onClick={() => setActiveTab("drills")}
          className={[
            "rounded-[3px] px-4 py-1.5 text-xs font-semibold transition-colors",
            focusRingCls,
            activeTab === "drills"
              ? "bg-[#1F3A5F] text-white"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          ].join(" ")}
        >
          Practice Drills
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "external"}
          onClick={() => setActiveTab("external")}
          className={[
            "inline-flex items-center gap-1.5 rounded-[3px] px-4 py-1.5 text-xs font-semibold",
            "transition-colors",
            focusRingCls,
            activeTab === "external"
              ? "bg-[#1F3A5F] text-white"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          ].join(" ")}
        >
          <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Grade Your Own Work</span>
        </button>
      </div>

      {activeTab === "drills" ? (
        <div className="space-y-6">
          {/* Mixed-section selector bar cleanly separate from individual sections */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-primary)]">
              1. Choose a Section &amp; Task
            </h2>
            <button
              type="button"
              onClick={() => handleSelectTask("all")}
              aria-pressed={taskType === "all"}
              className={[
                "inline-flex items-center gap-1.5 rounded-[3px] border px-3 py-1.5",
                "text-xs font-semibold transition-colors",
                focusRingCls,
                taskType === "all"
                  ? "border-[#1F3A5F] bg-[#1F3A5F] text-white"
                  : "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] " +
                    "text-[var(--text-primary)] hover:border-[#1F3A5F]",
              ].join(" ")}
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mix Across All Sections</span>
            </button>
          </div>

          {/* 3 Clearly Separated Section Containers: READING, WRITING, SPEAKING */}
          <div className="space-y-6">
            {SECTION_SPECS.map((sec) => {
              const sectionTiles = TASK_TILES.filter((t) => t.group === sec.id);
              const secTotal = sectionTiles.reduce(
                (sum, t) =>
                  sum + (progress?.byTaskType?.[t.value]?.total ?? countByTaskType[t.value] ?? 0),
                0,
              );
              const secSolved = sectionTiles.reduce(
                (sum, t) => sum + (progress?.byTaskType?.[t.value]?.solved ?? 0),
                0,
              );
              const secPct = secTotal > 0 ? Math.round((secSolved / secTotal) * 100) : 0;

              return (
                <section
                  key={sec.id}
                  aria-label={`${sec.id} section`}
                  className={[
                    "space-y-4 rounded-[4px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] p-5",
                    sec.accentBorderCls,
                  ].join(" ")}
                >
                  {/* Section header + section solved progress */}
                  <div
                    className={[
                      "flex flex-wrap items-center justify-between gap-3 border-b",
                      "border-[var(--exam-panel-border)] pb-3",
                    ].join(" ")}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        {getSectionIcon(sec.id)}
                        <h3 className="text-base font-bold uppercase tracking-wide text-[var(--text-primary)]">
                          {sec.id}
                        </h3>
                        <span
                          className={[
                            "rounded-[3px] px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                            sec.badgeCls,
                          ].join(" ")}
                        >
                          {secSolved} / {secTotal} solved
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{sec.subtitle}</p>
                    </div>

                    <div className="flex w-full items-center gap-2 sm:w-44">
                      <div
                        className={[
                          "h-1.5 flex-1 overflow-hidden rounded-[2px] bg-[#E9EDF2]",
                          "dark:bg-slate-800",
                        ].join(" ")}
                      >
                        <div
                          className="h-full bg-[#1F3A5F] transition-all"
                          style={{ width: `${secPct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                        {secPct}%
                      </span>
                    </div>
                  </div>

                  {/* Task cards inside this section */}
                  <div
                    className={
                      sectionTiles.length === 1
                        ? "grid gap-3 sm:max-w-md"
                        : "grid gap-3 sm:grid-cols-3"
                    }
                  >
                    {sectionTiles.map((tile) => {
                      const selected = taskType === tile.value;
                      const taskProg = progress?.byTaskType?.[tile.value];
                      const availableCount = countByTaskType[tile.value] ?? taskProg?.total ?? 0;
                      const solvedCount = taskProg?.solved ?? 0;
                      const totalForBar = includeDrafts
                        ? availableCount
                        : (taskProg?.total ?? availableCount);
                      const taskPct =
                        totalForBar > 0
                          ? Math.min(100, Math.round((solvedCount / totalForBar) * 100))
                          : 0;
                      const accuracyPct = taskProg?.accuracyPct ?? null;
                      const isDone = totalForBar > 0 && solvedCount >= totalForBar;

                      return (
                        <article
                          key={tile.value}
                          data-testid={`task-card-${tile.value}`}
                          onClick={() => handleSelectTask(tile.value)}
                          className={[
                            "flex cursor-pointer flex-col justify-between gap-3 rounded-[4px]",
                            "border p-4 text-left transition-colors",
                            selected
                              ? "border-[#1F3A5F] bg-[#EDF3FA]/70 ring-1 ring-[#1F3A5F]"
                              : "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] " +
                                "hover:border-[#1F3A5F]/60",
                          ].join(" ")}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-sm font-semibold leading-snug text-[var(--text-primary)]">
                                {tile.label}
                              </span>
                              {isDone ? (
                                <span
                                  className={[
                                    "inline-flex shrink-0 items-center gap-1 rounded-[3px]",
                                    "bg-[#E8F5E9] px-1.5 py-0.5 text-[11px] font-semibold",
                                    "text-[#1E7B34]",
                                  ].join(" ")}
                                >
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  Done
                                </span>
                              ) : accuracyPct !== null ? (
                                <span
                                  className={[
                                    "shrink-0 rounded-[3px] border",
                                    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)]",
                                    "px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                                    "text-[var(--text-primary)]",
                                  ].join(" ")}
                                >
                                  {accuracyPct}% acc
                                </span>
                              ) : (
                                <span
                                  className={[
                                    "shrink-0 rounded-[3px] border",
                                    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)]",
                                    "px-1.5 py-0.5 text-[11px] font-medium",
                                    "text-[var(--text-secondary)]",
                                  ].join(" ")}
                                >
                                  New
                                </span>
                              )}
                            </div>

                            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                              {tile.description}
                            </p>
                          </div>

                          <div className="space-y-2.5">
                            {/* Task solved progress bar */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium tabular-nums text-[var(--text-primary)]">
                                  {solvedCount} / {totalForBar} solved
                                </span>
                                <span className="tabular-nums text-[var(--text-secondary)]">
                                  {taskPct}%
                                </span>
                              </div>
                              <div
                                className={[
                                  "h-1.5 w-full overflow-hidden rounded-[2px] bg-[#E2E8F0]",
                                  "dark:bg-slate-800",
                                ].join(" ")}
                              >
                                <div
                                  className={[
                                    "h-full transition-all",
                                    isDone ? "bg-[#1E7B34]" : "bg-[#1F3A5F]",
                                  ].join(" ")}
                                  style={{ width: `${taskPct}%` }}
                                />
                              </div>
                            </div>

                            {/* Card footer: accessible customize button + 1-click Quick Start */}
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <button
                                type="button"
                                aria-pressed={selected}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectTask(tile.value);
                                }}
                                className={[
                                  "text-[11px] font-medium hover:underline",
                                  focusRingCls,
                                  selected ? "text-[#1F3A5F]" : "text-[var(--text-secondary)]",
                                ].join(" ")}
                              >
                                {selected ? "Selected below" : "Customize"}
                              </button>
                              <button
                                type="button"
                                disabled={availableCount === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickStart(tile.value);
                                }}
                                className={[
                                  "inline-flex items-center gap-1 rounded-[3px] bg-[#1F3A5F]",
                                  "px-2.5 py-1 text-[11px] font-semibold text-white",
                                  "hover:bg-[#172C49] disabled:cursor-not-allowed",
                                  "disabled:opacity-40",
                                  focusRingCls,
                                ].join(" ")}
                              >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                <span>Quick Start</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* 2. Streamlined Customize Drill Panel */}
          <section aria-labelledby="customize-drill-heading" className={`${panelCls} space-y-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--exam-panel-border)] pb-3">
              <div>
                <h2
                  id="customize-drill-heading"
                  className="text-sm font-semibold uppercase tracking-wide text-[var(--text-primary)]"
                >
                  2. Customize Drill — {selectedTaskTitle}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Fine-tune item priority, difficulty, set size, pacing, and focus skills.
                </p>
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {matchedPreviewItems.length} item{matchedPreviewItems.length === 1 ? "" : "s"}{" "}
                ready
              </span>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {/* Item Priority (Solved vs Unsolved) */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Item Selection
                </span>
                <div
                  role="radiogroup"
                  aria-label="Item selection priority"
                  className={[
                    "grid grid-cols-3 gap-1 rounded-[3px] border",
                    "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-1",
                  ].join(" ")}
                >
                  {(
                    [
                      { value: "unsolved_first", label: "Unsolved first" },
                      { value: "only_unsolved", label: "Only unsolved" },
                      { value: "all", label: "All items" },
                    ] as const
                  ).map((opt) => {
                    const active = poolFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPoolFilter(opt.value)}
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
                  {poolFilter === "unsolved_first"
                    ? "Picks unseen and unsolved items before repeating solved ones."
                    : poolFilter === "only_unsolved"
                      ? "Strictly hides items you have already solved."
                      : "Samples evenly across solved and unsolved items."}
                </p>
              </div>

              {/* Set Size */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Set Size
                </span>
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
                  {matchedPreviewItems.length === 1 ? "" : "s"} in pool.
                </p>
              </div>
            </div>

            {/* Difficulty */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                Difficulty Level
              </span>
              <div
                role="radiogroup"
                aria-label="Difficulty level"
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
                        "rounded-[2px] px-2.5 py-1.5 text-xs font-semibold transition-colors",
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
            </div>

            {/* Timing & Feedback */}
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Timer Pacing
                </span>
                <div
                  role="radiogroup"
                  aria-label="Timer pacing"
                  className={[
                    "grid grid-cols-3 gap-1 rounded-[3px] border",
                    "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-1",
                  ].join(" ")}
                >
                  {(
                    [
                      { value: "exam", label: "Exam Pace" },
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
                      ? `Matches real exam timing (~${estimatedExamMinutes} min total).`
                      : "Practice at your own pace with no countdown."}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Feedback Timing
                </span>
                <div
                  role="radiogroup"
                  aria-label="Feedback timing"
                  className={[
                    "grid grid-cols-2 gap-1 rounded-[3px] border",
                    "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-1",
                  ].join(" ")}
                >
                  {(
                    [
                      { value: "after_item", label: "After each item" },
                      { value: "after_set", label: "After full set" },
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
                    ? "Check answers and see explanations immediately after each question."
                    : "Hold answers until the end of the set like a mini-mock."}
                </p>
              </div>
            </div>

            {/* Human-Readable Skill Focus Filter */}
            <div className="space-y-2.5 border-t border-[var(--exam-panel-border)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Focus on Specific Skills (optional)
                  </span>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pick plain-English skills below to target specific question patterns or
                    grammar.
                  </p>
                </div>
                {selectedTags.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTags([])}
                    className="text-xs font-semibold text-[#1F3A5F] hover:underline"
                  >
                    Clear {selectedTags.length} selected
                  </button>
                )}
              </div>

              {availableTagCounts.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No specific skill tags for this filter.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {availableTagCounts.map(({ tag, count, meta }) => {
                    const active = selectedTags.includes(tag);
                    const isWeak = weakTagSet.has(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        title={meta.description}
                        onMouseEnter={() => setHoveredTag(tag)}
                        onMouseLeave={() => setHoveredTag((prev) => (prev === tag ? null : prev))}
                        onFocus={() => setHoveredTag(tag)}
                        onBlur={() => setHoveredTag((prev) => (prev === tag ? null : prev))}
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
                        <span>{meta.label}</span>
                        <span
                          className={[
                            "text-[10px] tabular-nums",
                            active ? "text-white/80" : "text-[var(--text-secondary)]",
                          ].join(" ")}
                        >
                          ({count})
                        </span>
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

              {activeDescriptionTags.length > 0 && (
                <div
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  {activeDescriptionTags.map((t) => {
                    const m = getSkillTagMeta(t);
                    return (
                      <p key={t}>
                        <strong className="text-[var(--text-primary)]">{m.label}:</strong>{" "}
                        {m.description}
                      </p>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Advanced Topic & Unreviewed Drafts in collapsible section */}
            <details
              className={[
                "rounded-[3px] border border-[var(--exam-panel-border)]",
                "bg-[var(--bg-canvas)] px-3.5 py-2.5",
              ].join(" ")}
            >
              <summary className="cursor-pointer select-none text-xs font-semibold text-[var(--text-primary)]">
                Advanced filters: Subject topic &amp; unreviewed AI drafts
              </summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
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

                <div className="flex items-center justify-between gap-3 pt-4">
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
                        : "border-[var(--exam-panel-border)] bg-[var(--bg-surface)]",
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
            </details>
          </section>
        </div>
      ) : (
        /* Dedicated Grade Your Own Work Tab */
        <section aria-label="Grade your own work" className={`${panelCls} space-y-4`}>
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <ClipboardCheck className="h-4 w-4 text-[#1F3A5F]" aria-hidden="true" />
              <span>Grade Your Own Work</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Select a writing or speaking prompt and paste your response or spoken transcript for
              AI diagnostic grading.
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
                <span className="block text-xs font-semibold">Optional Time Spent (minutes)</span>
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
                disabled={extGrading || !activeExternalItem || extResponseText.trim().length === 0}
                className={[
                  "inline-flex items-center gap-2 rounded-[3px] bg-[#1F3A5F] px-4 py-2",
                  "text-sm font-semibold text-white hover:bg-[#172C49] disabled:opacity-50",
                  focusRingCls,
                ].join(" ")}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{extGrading ? "Grading..." : "Grade Response"}</span>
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
                model={extGradeModel}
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

      {/* Sticky bottom launch bar for Practice Drills */}
      {activeTab === "drills" && (
        <div
          className={[
            "sticky bottom-0 z-20 mt-6 flex flex-wrap items-center justify-between gap-3",
            "rounded-[4px] border border-[var(--exam-panel-border)]",
            "bg-[var(--bg-surface)] px-5 py-3.5",
          ].join(" ")}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-primary)]">{summaryText}</p>
            {matchedPreviewItems.length === 0 && (
              <p className="text-xs text-[#B3261E]">
                No items match the current filters. Try switching to All items or clearing a skill.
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
            <span>Start Practice</span>
          </button>
        </div>
      )}
    </div>
  );
}
