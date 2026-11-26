"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Play, Sparkles } from "lucide-react";
import {
  selectPracticeItems,
  type GradeResult,
  type Item,
  type PracticeDifficultyOption,
  type TaskType,
} from "@/core";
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

const TASK_TYPE_OPTIONS: ReadonlyArray<{ value: TaskType; label: string }> = [
  { value: "complete_the_words", label: "Complete the Words" },
  { value: "daily_life", label: "Read in Daily Life" },
  { value: "academic_passage", label: "Academic Passage" },
  { value: "build_a_sentence", label: "Build a Sentence" },
  { value: "write_email", label: "Write an Email" },
  { value: "academic_discussion", label: "Academic Discussion" },
  { value: "interview", label: "Take an Interview" },
];

type ExternalTaskType = "write_email" | "academic_discussion" | "interview";

const EXTERNAL_TASK_OPTIONS: ReadonlyArray<{ value: ExternalTaskType; label: string }> = [
  { value: "write_email", label: "Write an Email" },
  { value: "academic_discussion", label: "Academic Discussion" },
  { value: "interview", label: "Take an Interview" },
];

function parseTaskTypeParam(raw: string | undefined): TaskType | undefined {
  if (!raw) return undefined;
  return TASK_TYPE_OPTIONS.some((opt) => opt.value === raw) ? (raw as TaskType) : undefined;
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
  return 5;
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

/** Practice Mode configuration form (`BUILD.md` §6.1) + External Work Mode grader. */
export function PracticeSetup({
  allItems,
  recentlySeenIds = [],
  weakTags = [],
  initialQuery,
  onStartPractice,
}: PracticeSetupProps) {
  const [taskType, setTaskType] = useState<TaskType | "all">(
    () => parseTaskTypeParam(initialQuery?.type) ?? "all",
  );
  const [difficulty, setDifficulty] = useState<PracticeDifficultyOption>(() =>
    parseDifficultyParam(initialQuery?.difficulty),
  );
  const [quantity, setQuantity] = useState<number>(() => parseCountParam(initialQuery?.count));
  const [timing, setTiming] = useState<PracticeTimingMode>("exam");
  const [customMinutes, setCustomMinutes] = useState<number>(10);
  const [feedbackMode, setFeedbackMode] = useState<PracticeFeedbackMode>("after_item");
  const [focusTag, setFocusTag] = useState<string>(() => initialQuery?.tag?.trim() ?? "");
  const [topicSubject, setTopicSubject] = useState<string>("");
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);

  // External Work Mode state
  const [showExternal, setShowExternal] = useState<boolean>(false);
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

  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const item of allItems) {
      for (const tag of item.tags) {
        tags.add(tag);
      }
    }
    return [...tags].sort();
  }, [allItems]);

  const availableSubjects = useMemo(() => {
    const subjects = new Set<string>();
    for (const item of allItems) {
      if (item.topic.subject) {
        subjects.add(item.topic.subject);
      }
    }
    return [...subjects].sort();
  }, [allItems]);

  const matchedPreviewItems = useMemo(
    () =>
      selectPracticeItems(
        allItems,
        {
          taskType: taskType === "all" ? undefined : taskType,
          difficulty,
          adaptiveDifficulty: 3,
          quantity,
          focusTag: focusTag || undefined,
          topicSubject: topicSubject || undefined,
          includeDrafts,
        },
        recentlySeenIds,
        weakTags,
        42,
      ),
    [
      allItems,
      difficulty,
      focusTag,
      includeDrafts,
      quantity,
      recentlySeenIds,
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
      focusTag: focusTag || undefined,
      topicSubject: topicSubject || undefined,
      includeDrafts,
    };
    const chosen = selectPracticeItems(
      allItems,
      {
        taskType: config.taskType,
        difficulty: config.difficulty,
        adaptiveDifficulty: config.adaptiveDifficulty,
        quantity: config.quantity,
        focusTag: config.focusTag,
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

  const selectCls = [
    "w-full rounded-lg border border-[var(--border-subtle)]",
    "bg-[var(--bg-canvas)] px-3 py-2 text-sm",
  ].join(" ");
  const cardCls = [
    "space-y-5 rounded-xl border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] p-6 shadow-sm",
  ].join(" ");
  const actionBtnCls = [
    "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
    "px-3 py-1.5 text-xs font-semibold hover:border-[var(--accent)]",
  ].join(" ");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Targeted Practice
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Configure task type, difficulty, timing, and feedback mode (`BUILD.md` §6.1).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/review" className={actionBtnCls}>
            Spaced Review Queue
          </Link>
          <Link href="/" className={actionBtnCls}>
            Dashboard
          </Link>
        </div>
      </div>

      {/* Mode Switch: Interactive Set vs External Work Mode */}
      <div
        role="tablist"
        aria-label="Practice mode type"
        className={[
          "inline-flex rounded-lg border border-[var(--border-subtle)]",
          "bg-[var(--bg-surface)] p-1",
        ].join(" ")}
      >
        <button
          type="button"
          role="tab"
          aria-selected={!showExternal}
          onClick={() => setShowExternal(false)}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            !showExternal
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          Interactive Practice Set
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={showExternal}
          onClick={() => setShowExternal(true)}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            showExternal
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          External Work Mode (Paste &amp; Grade)
        </button>
      </div>

      {!showExternal ? (
        <section aria-label="Practice configuration" className={cardCls}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm">
              <span className="block font-semibold text-[var(--text-primary)]">Task Type</span>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as TaskType | "all")}
                className={selectCls}
              >
                <option value="all">All 7 Task Types</option>
                {TASK_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="block font-semibold text-[var(--text-primary)]">Difficulty</span>
              <select
                value={String(difficulty)}
                onChange={(e) => setDifficulty(parseDifficultyParam(e.target.value))}
                className={selectCls}
              >
                <option value="mixed">Mixed (All levels)</option>
                <option value="adaptive">Adaptive (Starts at d3)</option>
                <option value="1">Level 1 (Foundational)</option>
                <option value="2">Level 2 (Developing)</option>
                <option value="3">Level 3 (Exam Standard)</option>
                <option value="4">Level 4 (Challenging)</option>
                <option value="5">Level 5 (Stretch)</option>
              </select>
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="block font-semibold text-[var(--text-primary)]">Quantity</span>
              <input
                type="number"
                min={1}
                max={30}
                value={quantity}
                onChange={(e) => setQuantity(parseCountParam(e.target.value))}
                className={selectCls}
              />
            </label>

            <div className="space-y-1.5 text-sm">
              <label
                className="block font-semibold text-[var(--text-primary)]"
                htmlFor="timing-sel"
              >
                Timing
              </label>
              <div className="flex gap-2">
                <select
                  id="timing-sel"
                  value={timing}
                  onChange={(e) => setTiming(e.target.value as PracticeTimingMode)}
                  className={[
                    "flex-1 rounded-lg border border-[var(--border-subtle)]",
                    "bg-[var(--bg-canvas)] px-3 py-2 text-sm",
                  ].join(" ")}
                >
                  <option value="exam">Exam timing</option>
                  <option value="custom">Custom minutes</option>
                  <option value="untimed">Untimed</option>
                </select>
                {timing === "custom" && (
                  <input
                    type="number"
                    min={1}
                    max={120}
                    aria-label="Custom minutes"
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(Math.max(1, Number(e.target.value) || 10))}
                    className={[
                      "w-24 rounded-lg border border-[var(--border-subtle)]",
                      "bg-[var(--bg-canvas)] px-2.5 py-2 text-sm",
                    ].join(" ")}
                  />
                )}
              </div>
            </div>

            <label className="space-y-1.5 text-sm">
              <span className="block font-semibold text-[var(--text-primary)]">Feedback</span>
              <select
                value={feedbackMode}
                onChange={(e) => setFeedbackMode(e.target.value as PracticeFeedbackMode)}
                className={selectCls}
              >
                <option value="after_item">After each item</option>
                <option value="after_set">After full set</option>
              </select>
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="block font-semibold text-[var(--text-primary)]">
                Focus Skill Tag
              </span>
              <select
                value={focusTag}
                onChange={(e) => setFocusTag(e.target.value)}
                className={selectCls}
              >
                <option value="">All skill tags</option>
                {availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="block font-semibold text-[var(--text-primary)]">Topic Subject</span>
              <select
                value={topicSubject}
                onChange={(e) => setTopicSubject(e.target.value)}
                className={selectCls}
              >
                <option value="">All subjects</option>
                {availableSubjects.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-end pb-1">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={includeDrafts}
                  onChange={(e) => setIncludeDrafts(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-subtle)] accent-[var(--accent)]"
                />
                <span className="font-medium text-[var(--text-primary)]">
                  Include unreviewed AI drafts
                </span>
              </label>
            </div>
          </div>

          <div
            className={[
              "flex flex-wrap items-center justify-between gap-4 border-t",
              "border-[var(--border-subtle)] pt-4",
            ].join(" ")}
          >
            <div className="text-xs text-[var(--text-secondary)]">
              <span>
                Ready:{" "}
                <strong className="text-[var(--text-primary)]">
                  {matchedPreviewItems.length}
                </strong>{" "}
                item{matchedPreviewItems.length === 1 ? "" : "s"} selected
              </span>
              {includeDrafts && (
                <span
                  className={[
                    "ml-2 rounded bg-amber-100 px-2 py-0.5 font-semibold",
                    "text-amber-900",
                  ].join(" ")}
                >
                  Drafts carry &ldquo;Unreviewed&rdquo; badge
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={matchedPreviewItems.length === 0}
              onClick={handleLaunch}
              className={[
                "inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2.5",
                "text-sm font-semibold text-white shadow-sm hover:opacity-95",
                "disabled:cursor-not-allowed disabled:opacity-50",
              ].join(" ")}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>Start Practice</span>
            </button>
          </div>
        </section>
      ) : (
        <section aria-label="External work mode" className={cardCls}>
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <ClipboardCheck className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
              <span>External Work Mode</span>
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Paste a response or interview transcript written outside the app to grade it with
              `origin: &ldquo;external&rdquo;`.
            </p>
          </div>

          <form onSubmit={handleExternalGrade} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="block font-semibold">Task Type</span>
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
                <span className="block font-semibold">Prompt Item</span>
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
                  "rounded-lg border border-[var(--border-subtle)]",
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
                        "rounded bg-amber-100 px-2 py-0.5 text-xs",
                        "font-semibold text-amber-900",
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
                  <span className="block font-semibold">Interview Question (1–4)</span>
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
                <span className="block font-semibold">Optional Time Spent (minutes)</span>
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
              <span className="block font-semibold">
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
                  "w-full rounded-lg border border-[var(--border-subtle)]",
                  "bg-[var(--bg-canvas)] p-3 text-sm",
                ].join(" ")}
              />
            </label>

            {extError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {extError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={extGrading || !activeExternalItem || extResponseText.trim().length === 0}
                className={[
                  "inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2",
                  "text-sm font-semibold text-white disabled:opacity-50",
                ].join(" ")}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{extGrading ? "Grading..." : "Grade External Response"}</span>
              </button>
            </div>
          </form>

          {extGradeResult && activeExternalItem && (
            <div
              className={[
                "space-y-3 rounded-xl border border-[var(--border-subtle)]",
                "bg-[var(--bg-canvas)] p-4",
              ].join(" ")}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  Band {extGradeResult.estimated_task_band.toFixed(1)} • Rubric{" "}
                  {extGradeResult.rubric_score}/5 ({extGradeResult.confidence} confidence)
                </p>
                <div className="flex items-center gap-2">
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
                    {extReviewSaved ? "Added to review list" : "Add to review list"}
                  </button>
                </div>
              </div>
              {extGradeResult.borderline && (
                <p className="text-xs text-[var(--text-secondary)]">
                  Borderline range: {extGradeResult.borderline.lower}–
                  {extGradeResult.borderline.upper}
                </p>
              )}
              <div className="flex flex-wrap gap-2 text-xs">
                {Object.entries(extGradeResult.dimension_scores).map(([dim, val]) =>
                  val !== undefined ? (
                    <span
                      key={dim}
                      className={[
                        "rounded border border-[var(--border-subtle)]",
                        "bg-[var(--bg-surface)] px-2 py-0.5",
                      ].join(" ")}
                    >
                      {dim.replace(/_/g, " ")}: <strong>{val}</strong>
                    </span>
                  ) : null,
                )}
              </div>
              {extGradeResult.strengths.length > 0 && (
                <div className="text-xs">
                  <p className="font-semibold text-emerald-700">Strengths</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {extGradeResult.strengths.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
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
  );
}
