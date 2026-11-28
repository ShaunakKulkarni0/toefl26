"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import {
  computeNextAdaptiveDifficulty,
  getSkillTagMeta,
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  selectPracticeItems,
  type AcademicDiscussionItem,
  type AcademicPassageItem,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type DailyLifeItem,
  type GradeResult,
  type InterviewItem,
  type Item,
  type McqOptionKey,
  type TaskType,
  type WriteEmailItem,
} from "@/core";
import type { PracticeConfig } from "./practice_setup";
import { AcademicDiscussionRenderer } from "./renderer_academic_discussion";
import { AcademicPassageRenderer } from "./renderer_academic_passage";
import { BuildASentenceRenderer } from "./renderer_build_a_sentence";
import { CompleteTheWordsRenderer } from "./renderer_complete_the_words";
import { DailyLifeRenderer } from "./renderer_daily_life";
import { InterviewRenderer } from "./renderer_interview";
import { WriteEmailRenderer } from "./renderer_write_email";
import { ExamShell, type ExamShellReviewItem } from "./shell_exam";
import { AnnotatedResponseWidget } from "./widget_annotated_response";
import { StrategyTipsWidget } from "./widget_strategy_tips";
import { TutorChatWidget } from "./widget_tutor_chat";

/** Props for running a targeted practice set inside `ExamShell` (`mode="practice"`). */
export interface PracticeRunnerProps {
  initialItems: Item[];
  allItems: readonly Item[];
  config: PracticeConfig;
  strategyMarkdown: Partial<Record<TaskType, string>>;
  readingWindowConfig: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
  sessionId?: string;
  onExit: () => void;
}

interface ObjectiveOutcome {
  kind: "objective";
  score: number;
  maxScore: number;
  correct: boolean;
}

interface GradedOutcome {
  kind: "graded";
  gradeResult: GradeResult;
  model?: string;
  correct: boolean;
}

type ItemOutcome = ObjectiveOutcome | GradedOutcome;

interface InterviewCapture {
  questionN: number;
  durationMs: number;
  rmsPeak: number;
  blob?: Blob;
  transcript?: string;
}

const TASK_LABELS: Record<TaskType, string> = {
  complete_the_words: "Complete the Words",
  daily_life: "Read in Daily Life",
  academic_passage: "Academic Passage",
  build_a_sentence: "Build a Sentence",
  write_email: "Write an Email",
  academic_discussion: "Academic Discussion",
  interview: "Take an Interview",
};

const EXAM_MS_BY_TYPE: Record<TaskType, number> = {
  complete_the_words: 180_000,
  daily_life: 180_000,
  academic_passage: 420_000,
  build_a_sentence: 90_000,
  write_email: 420_000,
  academic_discussion: 600_000,
  interview: 300_000,
};

function computeDurationMs(items: readonly Item[], config: PracticeConfig): number {
  if (config.timing === "untimed") {
    return 12 * 60 * 60 * 1000;
  }
  if (config.timing === "custom") {
    return Math.max(1, config.customMinutes) * 60_000;
  }
  return items.reduce((sum, item) => sum + EXAM_MS_BY_TYPE[item.type], 0) || 600_000;
}

function getSectionLabel(type: TaskType): string {
  if (type === "complete_the_words" || type === "daily_life" || type === "academic_passage") {
    return "Reading";
  }
  if (type === "build_a_sentence" || type === "write_email" || type === "academic_discussion") {
    return "Writing";
  }
  return "Speaking";
}

function isConstructedTask(type: TaskType): boolean {
  return type === "write_email" || type === "academic_discussion" || type === "interview";
}

function getQuestionCount(item: Item): number {
  if (item.type === "daily_life" || item.type === "academic_passage") {
    return Math.max(1, item.questions.length);
  }
  return 1;
}

function serializeUserAnswer(
  item: Item,
  ctw: string[],
  mcq: Record<string, McqOptionKey | null>,
  bas: (string | null)[],
  text: string,
  captures: InterviewCapture[],
): string {
  switch (item.type) {
    case "complete_the_words":
      return ctw.join(" ");
    case "daily_life":
    case "academic_passage":
      return JSON.stringify(mcq);
    case "build_a_sentence":
      return bas.map((w) => w ?? "_").join(" ");
    case "write_email":
    case "academic_discussion":
      return text;
    case "interview":
      return captures
        .map((c) => `Q${c.questionN}: ${c.transcript ?? `[Audio ${c.durationMs}ms]`}`)
        .join("\n");
  }
}

/**
 * Practice Runner executing selected items in a full-viewport `ExamShell` (`mode="practice"`)
 * with unified Back/Next navigation (zero duplicate buttons), real SQLite attempt persistence,
 * human-readable skill badges, objective breakdown, diagnostic drawer, and TutorChat.
 */
export function PracticeRunner({
  initialItems,
  allItems,
  config,
  strategyMarkdown,
  readingWindowConfig,
  sessionId,
  onExit,
}: PracticeRunnerProps) {
  const [items, setItems] = useState<Item[]>(initialItems);
  const [currentIdx, setCurrentIdx] = useState<number>(0);

  const practiceSessionIdRef = useRef<string | undefined>(sessionId);
  const itemStartedAtRef = useRef<number>(Date.now());

  // Timer & pause state
  const [startedAtMs] = useState<number>(() => Date.now());
  const [pausedMs, setPausedMs] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const pauseStartRef = useRef<number | null>(null);

  // Practice strip controls state
  const [tipsOpen, setTipsOpen] = useState<boolean>(false);
  const [showPaceHint, setShowPaceHint] = useState<boolean>(true);
  const [hideQuestionWhileRecording, setHideQuestionWhileRecording] = useState<boolean>(false);
  const [readingWindowOverrideSec, setReadingWindowOverrideSec] = useState<number | null>(null);

  // Adaptive difficulty tracking
  const [adaptiveDifficulty, setAdaptiveDifficulty] = useState<number>(
    config.adaptiveDifficulty ?? 3,
  );
  const [recentCorrectness, setRecentCorrectness] = useState<boolean[]>([]);

  // Per-item learner inputs
  const [ctwByItem, setCtwByItem] = useState<Record<string, string[]>>({});
  const [mcqByItem, setMcqByItem] = useState<Record<string, Record<string, McqOptionKey | null>>>(
    {},
  );
  const [mcqQIdxByItem, setMcqQIdxByItem] = useState<Record<string, number>>({});
  const [basByItem, setBasByItem] = useState<Record<string, (string | null)[]>>({});
  const [textByItem, setTextByItem] = useState<Record<string, string>>({});
  const [interviewByItem, setInterviewByItem] = useState<Record<string, InterviewCapture[]>>({});

  // Submission & grading state (NO answers shown before submission)
  const [outcomesByItem, setOutcomesByItem] = useState<Record<string, ItemOutcome>>({});
  const [isSetCompleted, setIsSetCompleted] = useState<boolean>(false);
  const [isGrading, setIsGrading] = useState<boolean>(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [reviewAddedIds, setReviewAddedIds] = useState<Record<string, boolean>>({});
  const [tutorOpen, setTutorOpen] = useState<boolean>(false);
  const [interviewAudioUrl, setInterviewAudioUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    itemStartedAtRef.current = Date.now();
  }, [currentIdx]);

  const activeItem = items[currentIdx] ?? null;
  const durationMs = useMemo(() => computeDurationMs(items, config), [items, config]);

  const activeInterviewBlob = useMemo(() => {
    if (!activeItem || activeItem.type !== "interview") return undefined;
    const captures = interviewByItem[activeItem.id] ?? [];
    return captures.find((c) => Boolean(c.blob))?.blob;
  }, [activeItem, interviewByItem]);

  useEffect(() => {
    if (!activeInterviewBlob) {
      setInterviewAudioUrl(undefined);
      return;
    }
    const url = URL.createObjectURL(activeInterviewBlob);
    setInterviewAudioUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [activeInterviewBlob]);

  const reviewItems: ExamShellReviewItem[] = useMemo(
    () =>
      items.map((item, idx) => ({
        index: idx,
        label: `${idx + 1}. ${TASK_LABELS[item.type]} — ${item.topic.subject}`,
        taskType: TASK_LABELS[item.type],
        answered: Boolean(outcomesByItem[item.id]),
      })),
    [items, outcomesByItem],
  );

  function handleTogglePause(): void {
    if (isPaused) {
      if (pauseStartRef.current !== null) {
        setPausedMs((prev) => prev + (Date.now() - pauseStartRef.current!));
        pauseStartRef.current = null;
      }
      setIsPaused(false);
    } else {
      pauseStartRef.current = Date.now();
      setIsPaused(true);
    }
  }

  function getCtwValues(item: CompleteTheWordsItem): string[] {
    return ctwByItem[item.id] ?? Array<string>(10).fill("");
  }

  function getMcqAnswers(item: DailyLifeItem | AcademicPassageItem) {
    return mcqByItem[item.id] ?? {};
  }

  function getBasValues(item: BuildASentenceItem): (string | null)[] {
    const existing = basByItem[item.id];
    if (existing && existing.length === item.answer.length) {
      return existing;
    }
    return Array<null>(item.answer.length).fill(null);
  }

  function recordAdaptiveOutcome(isCorrect: boolean): void {
    if (config.difficulty !== "adaptive") return;
    const nextHistory = [...recentCorrectness, isCorrect];
    setRecentCorrectness(nextHistory);
    setAdaptiveDifficulty((prev) => computeNextAdaptiveDifficulty(prev, nextHistory));
  }

  async function persistObjectiveAttempt(
    item: CompleteTheWordsItem | DailyLifeItem | AcademicPassageItem | BuildASentenceItem,
    answer: unknown,
    timeMs: number,
  ): Promise<void> {
    try {
      const res = await fetch("/api/practice/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: practiceSessionIdRef.current,
          itemId: item.id,
          taskType: item.type,
          answer,
          timeMs,
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { sessionId?: string };
        if (payload.sessionId) {
          practiceSessionIdRef.current = payload.sessionId;
        }
      }
    } catch {
      // Non-fatal persistence error; UI feedback remains immediate.
    }
  }

  async function gradeSingleItem(item: Item): Promise<ItemOutcome> {
    const elapsedMs = Math.max(0, Date.now() - itemStartedAtRef.current);

    if (item.type === "complete_the_words") {
      const values = getCtwValues(item);
      const res = scoreCompleteTheWords(item, values);
      void persistObjectiveAttempt(item, values, elapsedMs);
      return {
        kind: "objective",
        score: res.score,
        maxScore: res.maxScore,
        correct: res.score === res.maxScore,
      };
    }
    if (item.type === "daily_life" || item.type === "academic_passage") {
      const ans = getMcqAnswers(item);
      const res = scoreMultipleChoiceSet(item.questions, ans);
      void persistObjectiveAttempt(item, ans, elapsedMs);
      return {
        kind: "objective",
        score: res.score,
        maxScore: res.maxScore,
        correct: res.score === res.maxScore,
      };
    }
    if (item.type === "build_a_sentence") {
      const values = getBasValues(item);
      const pts = scoreBuildASentence(item, values);
      void persistObjectiveAttempt(item, values, elapsedMs);
      return {
        kind: "objective",
        score: pts,
        maxScore: 1,
        correct: pts === 1,
      };
    }

    if (item.type === "interview") {
      const captures = interviewByItem[item.id] ?? [];
      const firstAudio = captures.find((c) => Boolean(c.blob));
      if (firstAudio?.blob && practiceSessionIdRef.current) {
        const formData = new FormData();
        formData.append("audio", firstAudio.blob, `q${firstAudio.questionN}.webm`);
        formData.append("itemId", item.id);
        formData.append("questionNumber", String(firstAudio.questionN));
        formData.append("durationMs", String(firstAudio.durationMs));
        const audioRes = await fetch(`/api/sessions/${practiceSessionIdRef.current}/audio`, {
          method: "POST",
          body: formData,
        });
        if (audioRes.ok) {
          const audioData = (await audioRes.json()) as {
            model?: string;
            result?: GradeResult;
            gradeResult?: GradeResult;
          };
          const grade = audioData.result ?? audioData.gradeResult;
          if (grade) {
            return {
              kind: "graded",
              gradeResult: grade,
              model: audioData.model,
              correct: grade.rubric_score >= 3.5,
            };
          }
        }
      }

      const transcriptText = captures
        .map((c) => `Q${c.questionN}: ${c.transcript ?? "(audio captured)"}`)
        .join("\n");
      const firstQuestionN = captures[0]?.questionN ?? 1;
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: practiceSessionIdRef.current,
          itemId: item.id,
          taskType: item.type,
          origin: "app",
          questionId: `q${firstQuestionN}`,
          transcript: transcriptText || "No transcript provided.",
          timeMs: captures[0]?.durationMs ?? elapsedMs,
        }),
      });
      const data = (await res.json()) as {
        sessionId?: string;
        status?: string;
        model?: string;
        result?: GradeResult | null;
        gradeResult?: GradeResult | null;
        error?: string;
        errorMessage?: string | null;
      };
      if (data.sessionId) {
        practiceSessionIdRef.current = data.sessionId;
      }
      if (!res.ok || data.status === "failed") {
        throw new Error(data.error ?? data.errorMessage ?? `Grading failed (${res.status})`);
      }
      const grade = data.result ?? data.gradeResult;
      if (!grade) throw new Error("No GradeResult returned.");
      return {
        kind: "graded",
        gradeResult: grade,
        model: data.model,
        correct: grade.rubric_score >= 3.5,
      };
    }

    const responseText = textByItem[item.id] ?? "";
    if (responseText.trim().length === 0) {
      throw new Error("Please write a response before checking your answer.");
    }

    const res = await fetch("/api/grade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: practiceSessionIdRef.current,
        itemId: item.id,
        taskType: item.type,
        origin: "app",
        answer: responseText,
        timeMs: elapsedMs,
      }),
    });
    const data = (await res.json()) as {
      sessionId?: string;
      status?: string;
      model?: string;
      result?: GradeResult | null;
      gradeResult?: GradeResult | null;
      error?: string;
      errorMessage?: string | null;
    };
    if (data.sessionId) {
      practiceSessionIdRef.current = data.sessionId;
    }
    if (!res.ok || data.status === "failed") {
      throw new Error(data.error ?? data.errorMessage ?? `Grading failed (${res.status})`);
    }
    const grade = data.result ?? data.gradeResult;
    if (!grade) throw new Error("No GradeResult returned.");
    return {
      kind: "graded",
      gradeResult: grade,
      model: data.model,
      correct: grade.rubric_score >= 3.5,
    };
  }

  async function handleSubmitCurrent(): Promise<void> {
    if (!activeItem || isGrading) return;
    setIsGrading(true);
    setGradeError(null);
    try {
      const outcome = await gradeSingleItem(activeItem);
      setOutcomesByItem((prev) => ({ ...prev, [activeItem.id]: outcome }));
      recordAdaptiveOutcome(outcome.correct);
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : "Could not grade item.");
    } finally {
      setIsGrading(false);
    }
  }

  async function handleFinishSet(): Promise<void> {
    if (isGrading) return;
    setIsGrading(true);
    setGradeError(null);
    try {
      const nextOutcomes: Record<string, ItemOutcome> = { ...outcomesByItem };
      for (const item of items) {
        if (!nextOutcomes[item.id]) {
          const outcome = await gradeSingleItem(item);
          nextOutcomes[item.id] = outcome;
          recordAdaptiveOutcome(outcome.correct);
        }
      }
      setOutcomesByItem(nextOutcomes);
      setIsSetCompleted(true);
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : "Could not finalize set.");
    } finally {
      setIsGrading(false);
    }
  }

  function handleTrySimilar(): void {
    if (!activeItem) return;
    const seenIds = items.map((i) => i.id);
    const clampedDiff = Math.min(5, Math.max(1, Math.round(activeItem.difficulty))) as
      1 | 2 | 3 | 4 | 5;
    const candidates = selectPracticeItems(
      allItems,
      {
        taskType: activeItem.type,
        difficulty:
          config.difficulty === "adaptive"
            ? (Math.min(5, Math.max(1, adaptiveDifficulty)) as 1 | 2 | 3 | 4 | 5)
            : clampedDiff,
        quantity: 1,
        includeDrafts: config.includeDrafts,
      },
      seenIds,
      [],
      Date.now() >>> 0,
    );
    const replacement = candidates[0];
    if (!replacement) return;
    setItems((prev) => [...prev, replacement]);
    setCurrentIdx(items.length);
  }

  async function handleAddToReview(item: Item): Promise<void> {
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, taskType: item.type }),
      });
      if (res.ok) {
        setReviewAddedIds((prev) => ({ ...prev, [item.id]: true }));
      }
    } catch {
      // ignore transient error
    }
  }

  if (!activeItem) {
    return (
      <div
        className={[
          "mx-auto mt-10 max-w-2xl rounded-[3px] border border-[var(--exam-panel-border)]",
          "bg-[var(--bg-surface)] p-6",
        ].join(" ")}
      >
        <p className="text-sm text-[var(--text-secondary)]">No practice items matched.</p>
        <button
          type="button"
          onClick={onExit}
          className="mt-4 rounded-[3px] bg-[#1F3A5F] px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Practice Hub
        </button>
      </div>
    );
  }

  const questionCount = getQuestionCount(activeItem);
  const activeQIdx = Math.min(mcqQIdxByItem[activeItem.id] ?? 0, questionCount - 1);
  const totalSteps = items.reduce((sum, item) => sum + getQuestionCount(item), 0);
  const isLastItem = currentIdx === items.length - 1;
  const isVeryLastStep = isLastItem && activeQIdx >= questionCount - 1;

  const questionCounterLabel =
    items.length === 1 && questionCount === 1
      ? "Item 1 of 1"
      : items.length === 1
        ? `Question ${activeQIdx + 1} of ${questionCount}`
        : questionCount > 1
          ? `Item ${currentIdx + 1} of ${items.length} · Q${activeQIdx + 1}/${questionCount}`
          : `Item ${currentIdx + 1} of ${items.length}`;

  function handleUnifiedBack(): void {
    setGradeError(null);
    if (questionCount > 1 && activeQIdx > 0 && activeItem) {
      setMcqQIdxByItem((prev) => ({ ...prev, [activeItem.id]: activeQIdx - 1 }));
      return;
    }
    if (currentIdx > 0) {
      const prevIdx = currentIdx - 1;
      const prevItem = items[prevIdx];
      if (prevItem && getQuestionCount(prevItem) > 1) {
        setMcqQIdxByItem((prev) => ({
          ...prev,
          [prevItem.id]: getQuestionCount(prevItem) - 1,
        }));
      }
      setCurrentIdx(prevIdx);
    }
  }

  function handleUnifiedNext(): void {
    setGradeError(null);
    if (questionCount > 1 && activeQIdx < questionCount - 1 && activeItem) {
      setMcqQIdxByItem((prev) => ({ ...prev, [activeItem.id]: activeQIdx + 1 }));
      return;
    }
    if (currentIdx < items.length - 1) {
      const nextIdx = currentIdx + 1;
      const nextItem = items[nextIdx];
      if (nextItem && getQuestionCount(nextItem) > 1) {
        setMcqQIdxByItem((prev) => ({ ...prev, [nextItem.id]: 0 }));
      }
      setCurrentIdx(nextIdx);
    } else if (!isSetCompleted) {
      void handleFinishSet();
    }
  }

  const activeOutcome = outcomesByItem[activeItem.id];
  const canRevealFeedback =
    Boolean(activeOutcome) && (config.feedbackMode === "after_item" || isSetCompleted);
  const activeStrategy = strategyMarkdown[activeItem.type];
  const isConstructed = isConstructedTask(activeItem.type);
  const showConstructedDrawer =
    isConstructed &&
    (canRevealFeedback ||
      (config.feedbackMode === "after_item" && (isGrading || Boolean(gradeError))));

  const checkedCount = Object.keys(outcomesByItem).length;
  const correctCount = Object.values(outcomesByItem).filter((o) => o.correct).length;
  const setProgressPct =
    items.length > 0 ? Math.min(100, Math.round((checkedCount / items.length) * 100)) : 0;

  const stripBtnCls = [
    "inline-flex h-7 shrink-0 items-center gap-1 rounded-[3px] border",
    "border-[var(--exam-panel-border)] bg-[var(--exam-bg)] px-2.5 text-xs font-medium",
    "text-[var(--exam-text)] hover:bg-[var(--exam-subbar-bg)]",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ].join(" ");
  const stripPrimaryBtnCls = [
    "inline-flex h-7 shrink-0 items-center gap-1 rounded-[3px] bg-[#1F3A5F]",
    "px-2.5 text-xs font-semibold text-white hover:bg-[#172C49]",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ].join(" ");
  const actionPillCls = [
    "inline-flex items-center gap-1.5 rounded-[3px] border",
    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs",
    "font-semibold text-[var(--text-primary)] hover:border-[#1F3A5F]",
  ].join(" ");

  const currentUserAnswer = serializeUserAnswer(
    activeItem,
    activeItem.type === "complete_the_words" ? getCtwValues(activeItem) : [],
    activeItem.type === "daily_life" || activeItem.type === "academic_passage"
      ? getMcqAnswers(activeItem)
      : {},
    activeItem.type === "build_a_sentence" ? getBasValues(activeItem) : [],
    textByItem[activeItem.id] ?? "",
    interviewByItem[activeItem.id] ?? [],
  );

  const sliderSec =
    readingWindowOverrideSec ?? Math.min(10, Math.max(3, readingWindowConfig.min_s));

  const practiceStripControls = (
    <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
      <button
        type="button"
        aria-expanded={tipsOpen}
        onClick={() => setTipsOpen((prev) => !prev)}
        className={[
          stripBtnCls,
          tipsOpen ? "border-[#1F3A5F] bg-[#EDF3FA] text-[#1F3A5F]" : "",
        ].join(" ")}
      >
        <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Tips</span>
      </button>

      {activeItem.type === "build_a_sentence" && (
        <label
          className={[
            "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[3px]",
            "border border-[var(--exam-panel-border)] bg-[var(--exam-bg)] px-2.5 text-xs",
            "font-medium text-[var(--exam-text)]",
          ].join(" ")}
        >
          <input
            type="checkbox"
            checked={showPaceHint}
            onChange={(e) => setShowPaceHint(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#1F3A5F]"
          />
          <span>Pace indicator</span>
        </label>
      )}

      {activeItem.type === "interview" && (
        <>
          <label
            className={[
              "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[3px]",
              "border border-[var(--exam-panel-border)] bg-[var(--exam-bg)] px-2.5 text-xs",
              "font-medium text-[var(--exam-text)]",
            ].join(" ")}
          >
            <input
              type="checkbox"
              checked={hideQuestionWhileRecording}
              onChange={(e) => setHideQuestionWhileRecording(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#1F3A5F]"
            />
            <span>Hide question while recording</span>
          </label>

          <label
            className={[
              "inline-flex h-7 shrink-0 items-center gap-2 rounded-[3px] border",
              "border-[var(--exam-panel-border)] bg-[var(--exam-bg)] px-2.5 text-xs",
              "font-medium text-[var(--exam-text)]",
            ].join(" ")}
          >
            <span className="whitespace-nowrap">
              Reading window ({readingWindowOverrideSec !== null ? `${sliderSec}s` : "3–10s"})
            </span>
            <input
              type="range"
              min={3}
              max={10}
              step={1}
              aria-label="Reading window seconds"
              value={sliderSec}
              onChange={(e) => setReadingWindowOverrideSec(Number(e.target.value))}
              className="w-20 accent-[#1F3A5F]"
            />
          </label>
        </>
      )}

      {config.feedbackMode === "after_item" ? (
        <button
          type="button"
          onClick={() => void handleSubmitCurrent()}
          disabled={isGrading || isPaused}
          className={stripPrimaryBtnCls}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isGrading ? "Checking…" : "Check answer"}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleFinishSet()}
          disabled={isGrading || isPaused || isSetCompleted}
          className={stripPrimaryBtnCls}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isSetCompleted ? "Set checked" : isGrading ? "Grading…" : "Check set"}</span>
        </button>
      )}

      <button type="button" onClick={onExit} className={stripBtnCls}>
        Exit
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-[var(--exam-bg)]">
      <ExamShell
        sectionLabel={getSectionLabel(activeItem.type)}
        taskLabel={TASK_LABELS[activeItem.type]}
        questionCounterLabel={questionCounterLabel}
        startedAtMs={startedAtMs}
        durationMs={durationMs}
        pausedMs={pausedMs}
        isPaused={isPaused}
        onTogglePause={handleTogglePause}
        overrideTimerText={config.timing === "untimed" ? "Untimed" : null}
        onTimerExpire={() => {
          if (config.timing !== "untimed") {
            void handleFinishSet();
          }
        }}
        mode="practice"
        hideBack={totalSteps <= 1}
        canGoBack={currentIdx > 0 || activeQIdx > 0}
        canGoNext={!(isVeryLastStep && isSetCompleted)}
        nextLabel={isVeryLastStep && !isSetCompleted ? "Finish Set" : "Next ▶"}
        onBack={handleUnifiedBack}
        onNext={handleUnifiedNext}
        reviewItems={reviewItems}
        onJumpToItem={(idx) => {
          setGradeError(null);
          setCurrentIdx(idx);
        }}
        practiceStripSlot={practiceStripControls}
      >
        <div className="flex h-full min-h-0 flex-col lg:flex-row">
          {/* Primary Practice Workspace */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto max-w-6xl space-y-4">
              {/* Post-set Completion Banner */}
              {isSetCompleted && (
                <section
                  aria-label="Practice set summary"
                  className={[
                    "flex flex-wrap items-center justify-between gap-3 rounded-[4px] border",
                    "border-[#1E7B34] bg-[#E8F5E9] px-4 py-3 text-[#1B4332]",
                  ].join(" ")}
                >
                  <div>
                    <p className="text-sm font-bold">
                      Set Complete — {correctCount} / {items.length} solved cleanly (
                      {items.length > 0 ? Math.round((correctCount / items.length) * 100) : 0}%)
                    </p>
                    <p className="text-xs">Progress saved to your Practice Hub and Dashboard.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={handleTrySimilar} className={actionPillCls}>
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Try Another Similar</span>
                    </button>
                    <button
                      type="button"
                      onClick={onExit}
                      className={[
                        "rounded-[3px] bg-[#1F3A5F] px-3 py-1.5 text-xs font-semibold",
                        "text-white hover:bg-[#172C49]",
                      ].join(" ")}
                    >
                      Back to Practice Hub
                    </button>
                  </div>
                </section>
              )}

              {/* Compact item metadata & live set progress bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={[
                      "rounded-[3px] border border-[var(--exam-panel-border)]",
                      "bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium",
                    ].join(" ")}
                  >
                    Level {activeItem.difficulty} · {activeItem.cefr} · {activeItem.topic.subject}
                  </span>
                  {!activeItem.reviewed && (
                    <span
                      className={[
                        "rounded-[3px] bg-[#FFF8E6] px-2.5 py-1 text-xs",
                        "font-semibold text-[#92400E]",
                      ].join(" ")}
                    >
                      Unreviewed
                    </span>
                  )}
                  {config.difficulty === "adaptive" && (
                    <span
                      className={[
                        "inline-flex items-center gap-1 rounded-[3px] bg-[#EDF3FA]",
                        "px-2.5 py-1 text-xs font-semibold text-[#1F3A5F]",
                      ].join(" ")}
                    >
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Adaptive: Level {adaptiveDifficulty}/5</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 text-xs">
                  <span className="font-medium tabular-nums text-[var(--text-secondary)]">
                    Checked {checkedCount} / {items.length}
                  </span>
                  <div
                    role="progressbar"
                    aria-valuenow={setProgressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Practice set progress"
                    className="h-1.5 w-24 overflow-hidden rounded-[2px] bg-[#E9EDF2] dark:bg-slate-800"
                  >
                    <div
                      className="h-full bg-[#1F3A5F] transition-all"
                      style={{ width: `${setProgressPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {config.feedbackMode === "after_set" && !isSetCompleted && (
                <p className="text-xs text-[var(--text-secondary)]">
                  Answers and explanations stay hidden until the set finishes.
                </p>
              )}

              {isPaused ? (
                <section
                  className={[
                    "rounded-[3px] border border-amber-500 bg-[#FFF8E6] p-8",
                    "text-center text-amber-950",
                  ].join(" ")}
                >
                  <p className="text-base font-semibold">Practice Paused</p>
                  <p className="mt-1 text-sm">
                    Timer is paused. Resume when you are ready to continue.
                  </p>
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className={[
                      "mt-4 rounded-[3px] bg-[#1F3A5F] px-4 py-2 text-xs",
                      "font-semibold text-white",
                    ].join(" ")}
                  >
                    Resume Timer
                  </button>
                </section>
              ) : (
                <div
                  className={
                    showConstructedDrawer
                      ? "flex flex-col gap-5 lg:flex-row lg:items-start"
                      : "space-y-5"
                  }
                >
                  {/* Left 50% (when drawer open) or full width task surface */}
                  <div
                    className={[
                      showConstructedDrawer ? "w-full lg:w-1/2" : "w-full",
                      "rounded-[3px] border border-[var(--exam-panel-border)]",
                      "bg-[var(--bg-surface)] p-5",
                    ].join(" ")}
                  >
                    {activeItem.type === "complete_the_words" && (
                      <CompleteTheWordsRenderer
                        item={activeItem as CompleteTheWordsItem}
                        value={getCtwValues(activeItem)}
                        onChange={(next) =>
                          setCtwByItem((prev) => ({ ...prev, [activeItem.id]: next }))
                        }
                        showFeedback={canRevealFeedback}
                        mode="practice"
                      />
                    )}

                    {activeItem.type === "daily_life" && (
                      <DailyLifeRenderer
                        item={activeItem as DailyLifeItem}
                        answers={getMcqAnswers(activeItem)}
                        onAnswerChange={(qId, choice) =>
                          setMcqByItem((prev) => ({
                            ...prev,
                            [activeItem.id]: { ...(prev[activeItem.id] ?? {}), [qId]: choice },
                          }))
                        }
                        activeQuestionIndex={activeQIdx}
                        onQuestionIndexChange={(qIdx) =>
                          setMcqQIdxByItem((prev) => ({ ...prev, [activeItem.id]: qIdx }))
                        }
                        showFeedback={canRevealFeedback}
                        showStepArrows={false}
                        mode="practice"
                      />
                    )}

                    {activeItem.type === "academic_passage" && (
                      <AcademicPassageRenderer
                        item={activeItem as AcademicPassageItem}
                        answers={getMcqAnswers(activeItem)}
                        onAnswerChange={(qId, choice) =>
                          setMcqByItem((prev) => ({
                            ...prev,
                            [activeItem.id]: { ...(prev[activeItem.id] ?? {}), [qId]: choice },
                          }))
                        }
                        activeQuestionIndex={activeQIdx}
                        onQuestionIndexChange={(qIdx) =>
                          setMcqQIdxByItem((prev) => ({ ...prev, [activeItem.id]: qIdx }))
                        }
                        showFeedback={canRevealFeedback}
                        showStepArrows={false}
                        mode="practice"
                      />
                    )}

                    {activeItem.type === "build_a_sentence" && (
                      <BuildASentenceRenderer
                        item={activeItem as BuildASentenceItem}
                        seed={42}
                        value={getBasValues(activeItem)}
                        onChange={(next) =>
                          setBasByItem((prev) => ({ ...prev, [activeItem.id]: next }))
                        }
                        showFeedback={canRevealFeedback}
                        showPaceHint={showPaceHint}
                        mode="practice"
                      />
                    )}

                    {activeItem.type === "write_email" && (
                      <WriteEmailRenderer
                        item={activeItem as WriteEmailItem}
                        value={textByItem[activeItem.id] ?? ""}
                        onChange={(next) =>
                          setTextByItem((prev) => ({ ...prev, [activeItem.id]: next }))
                        }
                        mode="practice"
                      />
                    )}

                    {activeItem.type === "academic_discussion" && (
                      <AcademicDiscussionRenderer
                        item={activeItem as AcademicDiscussionItem}
                        value={textByItem[activeItem.id] ?? ""}
                        onChange={(next) =>
                          setTextByItem((prev) => ({ ...prev, [activeItem.id]: next }))
                        }
                        mode="practice"
                      />
                    )}

                    {activeItem.type === "interview" && (
                      <InterviewRenderer
                        key={activeItem.id}
                        item={activeItem as InterviewItem}
                        mode="practice"
                        readingWindowConfig={readingWindowConfig}
                        hideQuestionWhileRecording={hideQuestionWhileRecording}
                        readingWindowOverrideSec={readingWindowOverrideSec}
                        onRecordingComplete={(questionN, payload) => {
                          setInterviewByItem((prev) => {
                            const existing = prev[activeItem.id] ?? [];
                            const filtered = existing.filter((e) => e.questionN !== questionN);
                            return {
                              ...prev,
                              [activeItem.id]: [
                                ...filtered,
                                {
                                  questionN,
                                  durationMs: payload.durationMs,
                                  rmsPeak: payload.rmsPeak,
                                  blob: payload.blob,
                                  transcript: payload.transcript,
                                },
                              ],
                            };
                          });
                        }}
                      />
                    )}

                    {gradeError && !isConstructed && (
                      <p role="alert" className="mt-3 text-xs font-medium text-[#B3261E]">
                        {gradeError}
                      </p>
                    )}
                  </div>

                  {/* Constructed/Speaking 50%-width right drawer beside learner's response */}
                  {showConstructedDrawer && (
                    <aside
                      aria-label="Diagnostic feedback drawer"
                      className="w-full space-y-3 lg:w-1/2"
                    >
                      <div
                        className={[
                          "flex flex-wrap items-center justify-between gap-2 rounded-[3px]",
                          "border border-[var(--exam-panel-border)] bg-[var(--bg-surface)]",
                          "px-4 py-2.5",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "text-xs font-semibold uppercase tracking-wide",
                            "text-[var(--text-secondary)]",
                          ].join(" ")}
                        >
                          Diagnostic Feedback
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setTutorOpen(true)}
                            className={actionPillCls}
                          >
                            <Sparkles className="h-3.5 w-3.5 text-[#1F3A5F]" aria-hidden="true" />
                            <span>Explain more</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAddToReview(activeItem)}
                            disabled={Boolean(reviewAddedIds[activeItem.id])}
                            className={`${actionPillCls} disabled:opacity-60`}
                          >
                            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {reviewAddedIds[activeItem.id] ? "Added to review" : "Add to review"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={handleTrySimilar}
                            className={actionPillCls}
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Try a similar item</span>
                          </button>
                        </div>
                      </div>

                      <AnnotatedResponseWidget
                        taskLabel={TASK_LABELS[activeItem.type]}
                        responseText={currentUserAnswer}
                        grade={
                          canRevealFeedback && activeOutcome?.kind === "graded"
                            ? activeOutcome.gradeResult
                            : null
                        }
                        model={
                          canRevealFeedback && activeOutcome?.kind === "graded"
                            ? activeOutcome.model
                            : undefined
                        }
                        status={gradeError ? "failed" : undefined}
                        errorMessage={gradeError ?? undefined}
                        onRetry={() => void handleSubmitCurrent()}
                        audioSrc={activeItem.type === "interview" ? interviewAudioUrl : undefined}
                      />
                    </aside>
                  )}
                </div>
              )}

              {/* Objective Feedback below item (NEVER shown before submission) */}
              {!isPaused && canRevealFeedback && activeOutcome?.kind === "objective" && (
                <section
                  aria-label="Objective feedback"
                  className={[
                    "space-y-4 rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] p-5",
                  ].join(" ")}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      {activeOutcome.correct ? (
                        <span
                          className={[
                            "inline-flex h-6 w-6 items-center justify-center rounded-full",
                            "bg-[#1E7B34] text-white",
                          ].join(" ")}
                          aria-hidden="true"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <span
                          className={[
                            "inline-flex h-6 w-6 items-center justify-center rounded-full",
                            "bg-[#B3261E] text-white",
                          ].join(" ")}
                          aria-hidden="true"
                        >
                          <X className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <p
                        className={[
                          "text-sm font-semibold",
                          activeOutcome.correct ? "text-[#1E7B34]" : "text-[#B3261E]",
                        ].join(" ")}
                      >
                        {activeOutcome.correct ? "Correct" : "Review needed"} ·{" "}
                        {activeOutcome.score} / {activeOutcome.maxScore}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTutorOpen(true)}
                        className={actionPillCls}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#1F3A5F]" aria-hidden="true" />
                        <span>Explain more</span>
                      </button>
                      <button type="button" onClick={handleTrySimilar} className={actionPillCls}>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Try a similar item</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAddToReview(activeItem)}
                        disabled={Boolean(reviewAddedIds[activeItem.id])}
                        className={`${actionPillCls} disabled:opacity-60`}
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {reviewAddedIds[activeItem.id] ? "Added to review" : "Add to review"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Plain-English Skill chips */}
                  {activeItem.tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        Skills tested:
                      </span>
                      {activeItem.tags.map((tag) => {
                        const meta = getSkillTagMeta(tag);
                        return (
                          <span
                            key={tag}
                            title={meta.description}
                            className={[
                              "rounded-[3px] border border-[var(--exam-panel-border)]",
                              "bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-medium",
                              "text-[var(--text-primary)]",
                            ].join(" ")}
                          >
                            {meta.label}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Detailed breakdown per objective task type */}
                  <ObjectiveBreakdown
                    item={activeItem}
                    ctwValues={
                      activeItem.type === "complete_the_words" ? getCtwValues(activeItem) : []
                    }
                    mcqAnswers={
                      activeItem.type === "daily_life" || activeItem.type === "academic_passage"
                        ? getMcqAnswers(activeItem)
                        : {}
                    }
                    basValues={
                      activeItem.type === "build_a_sentence" ? getBasValues(activeItem) : []
                    }
                  />
                </section>
              )}
            </div>
          </div>

          {/* Non-overlapping StrategyTipsWidget side drawer/panel */}
          {tipsOpen && (
            <aside
              aria-label="Strategy tips"
              className={[
                "w-full shrink-0 overflow-y-auto border-t border-[var(--exam-panel-border)]",
                "bg-[var(--bg-surface)] p-4 lg:w-[340px] lg:border-l lg:border-t-0",
              ].join(" ")}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span
                  className={[
                    "text-xs font-semibold uppercase tracking-wide",
                    "text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  Strategy Tips
                </span>
                <button
                  type="button"
                  onClick={() => setTipsOpen(false)}
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)] px-2 py-0.5",
                    "text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]",
                  ].join(" ")}
                >
                  Close
                </button>
              </div>
              <StrategyTipsWidget
                title={TASK_LABELS[activeItem.type]}
                markdown={
                  activeStrategy ??
                  "Focus on precision, pacing, and verifying your answer against the prompt."
                }
              />
            </aside>
          )}

          <TutorChatWidget
            isOpen={tutorOpen}
            onClose={() => setTutorOpen(false)}
            itemId={activeItem.id}
            userAnswer={currentUserAnswer}
            gradeResult={
              canRevealFeedback && activeOutcome?.kind === "graded"
                ? activeOutcome.gradeResult
                : undefined
            }
            itemLabel={`${TASK_LABELS[activeItem.type]} • ${activeItem.topic.subject}`}
          />
        </div>
      </ExamShell>
    </div>
  );
}

function ObjectiveBreakdown({
  item,
  ctwValues,
  mcqAnswers,
  basValues,
}: {
  item: Item;
  ctwValues: readonly string[];
  mcqAnswers: Record<string, McqOptionKey | null>;
  basValues: readonly (string | null)[];
}) {
  if (item.type === "complete_the_words") {
    const ctw = item as CompleteTheWordsItem;
    const scoreRes = scoreCompleteTheWords(ctw, [...ctwValues]);
    return (
      <div className="space-y-2">
        <p
          className={[
            "text-xs font-semibold uppercase tracking-wide",
            "text-[var(--text-secondary)]",
          ].join(" ")}
        >
          Gap-by-Gap Check
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {scoreRes.perGapCorrect.map((isRight, idx) => {
            const rawUser = (ctwValues[idx] ?? "").trim();
            const gapTags = ctw.gap_tags?.[String(idx + 1)] ?? ctw.gap_tags?.[String(idx)] ?? [];
            return (
              <div
                key={idx}
                className={[
                  "flex items-center justify-between gap-2 rounded-[3px] border",
                  "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs",
                ].join(" ")}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-[var(--text-secondary)]">#{idx + 1}</span>
                  {gapTags.map((tag) => {
                    const meta = getSkillTagMeta(tag);
                    return (
                      <span
                        key={tag}
                        title={meta.description}
                        className={[
                          "rounded-[2px] border border-[var(--exam-panel-border)]",
                          "bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px]",
                          "text-[var(--text-secondary)]",
                        ].join(" ")}
                      >
                        {meta.label}
                      </span>
                    );
                  })}
                </div>
                {isRight ? (
                  <span className="font-semibold text-[#1E7B34]">✓ {rawUser || "Correct"}</span>
                ) : (
                  <span className="font-medium text-[#B3261E] line-through">
                    ✕ {rawUser || "Blank"}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (item.type === "daily_life" || item.type === "academic_passage") {
    const mcqItem = item as DailyLifeItem | AcademicPassageItem;
    return (
      <div className="space-y-3">
        {mcqItem.questions.map((q, idx) => {
          const userChoice = mcqAnswers[q.id] ?? null;
          const isRight = userChoice === q.answer;
          const optionEntries = Object.entries(q.options) as Array<[McqOptionKey, string]>;
          return (
            <div
              key={q.id}
              className={[
                "space-y-2 rounded-[3px] border border-[var(--exam-panel-border)]",
                "bg-[var(--bg-canvas)] p-3.5 text-xs",
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-[var(--text-primary)]">
                  Q{idx + 1}. {q.stem}
                </p>
                <span
                  className={[
                    "shrink-0 font-semibold",
                    isRight ? "text-[#1E7B34]" : "text-[#B3261E]",
                  ].join(" ")}
                >
                  {isRight ? "✓ Correct" : "✕ Incorrect"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!isRight && (
                  <span className="font-medium text-[#B3261E] line-through">
                    ✕ Your answer:{" "}
                    {userChoice ? `${userChoice}. ${q.options[userChoice]}` : "None"}
                  </span>
                )}
                <span className="font-semibold text-[#1E7B34]">
                  ✓ Correct: {q.answer}. {q.options[q.answer]}
                </span>
              </div>

              {q.explanation && (
                <p className="leading-relaxed text-[var(--text-primary)]">{q.explanation}</p>
              )}

              {q.distractor_rationale && (
                <details
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] px-3 py-2",
                  ].join(" ")}
                >
                  <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
                    Distractor rationales
                  </summary>
                  <ul className="mt-2 space-y-1.5 text-[var(--text-secondary)]">
                    {optionEntries
                      .filter(([key]) => key !== q.answer)
                      .map(([key, optText]) => {
                        const rationale =
                          q.distractor_rationale?.[key as keyof typeof q.distractor_rationale];
                        if (!rationale) return null;
                        return (
                          <li key={key}>
                            <strong className="text-[var(--text-primary)]">
                              {key} ({optText}):
                            </strong>{" "}
                            {rationale}
                          </li>
                        );
                      })}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  if (item.type === "build_a_sentence") {
    const bas = item as BuildASentenceItem;
    const userSentence = basValues.map((w) => w ?? "___").join(" ");
    const targetSentence = bas.answer.join(" ");
    const isRight = scoreBuildASentence(bas, [...basValues]) === 1;
    return (
      <div
        className={[
          "space-y-2 rounded-[3px] border border-[var(--exam-panel-border)]",
          "bg-[var(--bg-canvas)] p-3.5 text-xs",
        ].join(" ")}
      >
        {!isRight && (
          <p className="font-medium text-[#B3261E] line-through">
            ✕ Your sentence: {userSentence}
          </p>
        )}
        <p className="font-semibold text-[#1E7B34]">✓ Target sentence: {targetSentence}</p>
        {bas.explanation && (
          <p className="leading-relaxed text-[var(--text-primary)]">{bas.explanation}</p>
        )}
      </div>
    );
  }

  return null;
}
