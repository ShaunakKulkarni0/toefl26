"use client";

import { useMemo, useRef, useState } from "react";
import { BookmarkPlus, CheckCircle2, RotateCcw, Sparkles, TrendingUp } from "lucide-react";
import {
  computeNextAdaptiveDifficulty,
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
 * Practice Runner executing selected items inside `ExamShell` (`mode="practice"`)
 * with Pause/Resume, StrategyTipsWidget, deferred feedback, TutorChat, and review queue.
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

  // Timer & pause state
  const [startedAtMs] = useState<number>(() => Date.now());
  const [pausedMs, setPausedMs] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const pauseStartRef = useRef<number | null>(null);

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

  const activeItem = items[currentIdx] ?? null;
  const durationMs = useMemo(() => computeDurationMs(items, config), [items, config]);

  const reviewItems: ExamShellReviewItem[] = useMemo(
    () =>
      items.map((item, idx) => ({
        index: idx,
        label: `${idx + 1}. ${TASK_LABELS[item.type]} — ${item.topic.subject}`,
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

  async function gradeSingleItem(item: Item): Promise<ItemOutcome> {
    if (item.type === "complete_the_words") {
      const res = scoreCompleteTheWords(item, getCtwValues(item));
      return {
        kind: "objective",
        score: res.score,
        maxScore: res.maxScore,
        correct: res.score === res.maxScore,
      };
    }
    if (item.type === "daily_life" || item.type === "academic_passage") {
      const res = scoreMultipleChoiceSet(item.questions, getMcqAnswers(item));
      return {
        kind: "objective",
        score: res.score,
        maxScore: res.maxScore,
        correct: res.score === res.maxScore,
      };
    }
    if (item.type === "build_a_sentence") {
      const pts = scoreBuildASentence(item, getBasValues(item));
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
      if (firstAudio?.blob && sessionId) {
        const formData = new FormData();
        formData.append("audio", firstAudio.blob, `q${firstAudio.questionN}.webm`);
        formData.append("itemId", item.id);
        formData.append("questionNumber", String(firstAudio.questionN));
        formData.append("durationMs", String(firstAudio.durationMs));
        const audioRes = await fetch(`/api/sessions/${sessionId}/audio`, {
          method: "POST",
          body: formData,
        });
        if (audioRes.ok) {
          const audioData = (await audioRes.json()) as {
            result?: GradeResult;
            gradeResult?: GradeResult;
          };
          const grade = audioData.result ?? audioData.gradeResult;
          if (grade) {
            return {
              kind: "graded",
              gradeResult: grade,
              correct: grade.rubric_score >= 3.5,
            };
          }
        }
      }

      const transcriptText = captures
        .map((c) => `Q${c.questionN}: ${c.transcript ?? "(audio captured)"}`)
        .join("\n");
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: item.id,
          taskType: item.type,
          origin: "practice",
          transcript: transcriptText || "No transcript provided.",
          questionNumber: captures[0]?.questionN ?? 1,
          durationMs: captures[0]?.durationMs ?? 15_000,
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
      if (!grade) throw new Error("No GradeResult returned.");
      return {
        kind: "graded",
        gradeResult: grade,
        correct: grade.rubric_score >= 3.5,
      };
    }

    const responseText = textByItem[item.id] ?? "";
    const res = await fetch("/api/grade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itemId: item.id,
        taskType: item.type,
        origin: "practice",
        responseText,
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
    if (!grade) throw new Error("No GradeResult returned.");
    return {
      kind: "graded",
      gradeResult: grade,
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
          "mx-auto max-w-2xl rounded-xl border border-[var(--border-subtle)]",
          "bg-[var(--bg-surface)] p-6",
        ].join(" ")}
      >
        <p className="text-sm text-[var(--text-secondary)]">No practice items matched.</p>
        <button
          type="button"
          onClick={onExit}
          className="mt-4 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Setup
        </button>
      </div>
    );
  }

  const activeOutcome = outcomesByItem[activeItem.id];
  const canRevealFeedback =
    Boolean(activeOutcome) && (config.feedbackMode === "after_item" || isSetCompleted);
  const activeStrategy = strategyMarkdown[activeItem.type];
  const isLastItem = currentIdx === items.length - 1;

  const pillBtnCls = [
    "inline-flex items-center gap-1.5 rounded-lg border",
    "border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold",
    "hover:border-[var(--accent)]",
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

  return (
    <ExamShell
      sectionLabel={getSectionLabel(activeItem.type)}
      taskLabel={TASK_LABELS[activeItem.type]}
      questionCounterLabel={`Item ${currentIdx + 1} of ${items.length}`}
      startedAtMs={startedAtMs}
      durationMs={durationMs}
      pausedMs={pausedMs}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
      onTimerExpire={() => {
        if (config.timing !== "untimed") {
          void handleFinishSet();
        }
      }}
      mode="practice"
      canGoBack={currentIdx > 0}
      canGoNext={true}
      nextLabel={isLastItem ? "Finish Set" : "Next"}
      onBack={() => setCurrentIdx((i) => Math.max(0, i - 1))}
      onNext={() => {
        if (isLastItem) {
          void handleFinishSet();
        } else {
          setCurrentIdx((i) => Math.min(items.length - 1, i + 1));
        }
      }}
      reviewItems={reviewItems}
      onJumpToItem={(idx) => setCurrentIdx(idx)}
    >
      <div className="space-y-5">
        {/* Practice Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={[
                "rounded-md border border-[var(--border-subtle)]",
                "bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium",
              ].join(" ")}
            >
              d{activeItem.difficulty} • {activeItem.cefr} • {activeItem.topic.subject}
            </span>
            {!activeItem.reviewed && (
              <span
                className={[
                  "rounded-md bg-amber-100 px-2.5 py-1 text-xs",
                  "font-semibold text-amber-900",
                ].join(" ")}
              >
                Unreviewed
              </span>
            )}
            {config.difficulty === "adaptive" && (
              <span
                className={[
                  "inline-flex items-center gap-1 rounded-md bg-blue-100",
                  "px-2.5 py-1 text-xs font-semibold text-blue-900",
                  "dark:bg-blue-950 dark:text-blue-200",
                ].join(" ")}
              >
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Adaptive Level: d{adaptiveDifficulty}/5</span>
              </span>
            )}
            {config.timing === "untimed" && (
              <span
                className={[
                  "rounded-md border border-[var(--border-subtle)]",
                  "px-2.5 py-1 text-xs text-[var(--text-secondary)]",
                ].join(" ")}
              >
                Untimed
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onExit}
            className={[
              "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "px-3 py-1.5 text-xs font-semibold hover:border-[var(--accent)]",
            ].join(" ")}
          >
            Exit to Setup
          </button>
        </div>

        {/* Collapsible Strategy Tips loaded from strategyMarkdown */}
        {activeStrategy && (
          <StrategyTipsWidget
            title={`Strategy Tips: ${TASK_LABELS[activeItem.type]}`}
            markdown={activeStrategy}
          />
        )}

        {/* Pause Notice */}
        {isPaused ? (
          <section
            className={[
              "rounded-xl border border-amber-500 bg-amber-50 p-8",
              "text-center text-amber-950",
            ].join(" ")}
          >
            <p className="text-base font-semibold">Practice Paused</p>
            <p className="mt-1 text-sm">Timer is paused. Resume when you are ready to continue.</p>
            <button
              type="button"
              onClick={handleTogglePause}
              className="mt-4 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white"
            >
              Resume Practice
            </button>
          </section>
        ) : (
          <section
            className={[
              "rounded-xl border border-[var(--border-subtle)]",
              "bg-[var(--bg-surface)] p-6 shadow-sm",
            ].join(" ")}
          >
            {activeItem.type === "complete_the_words" && (
              <CompleteTheWordsRenderer
                item={activeItem as CompleteTheWordsItem}
                value={getCtwValues(activeItem)}
                onChange={(next) => setCtwByItem((prev) => ({ ...prev, [activeItem.id]: next }))}
                showFeedback={canRevealFeedback}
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
                activeQuestionIndex={mcqQIdxByItem[activeItem.id] ?? 0}
                onQuestionIndexChange={(qIdx) =>
                  setMcqQIdxByItem((prev) => ({ ...prev, [activeItem.id]: qIdx }))
                }
                showFeedback={canRevealFeedback}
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
                activeQuestionIndex={mcqQIdxByItem[activeItem.id] ?? 0}
                onQuestionIndexChange={(qIdx) =>
                  setMcqQIdxByItem((prev) => ({ ...prev, [activeItem.id]: qIdx }))
                }
                showFeedback={canRevealFeedback}
              />
            )}

            {activeItem.type === "build_a_sentence" && (
              <BuildASentenceRenderer
                item={activeItem as BuildASentenceItem}
                seed={42}
                value={getBasValues(activeItem)}
                onChange={(next) => setBasByItem((prev) => ({ ...prev, [activeItem.id]: next }))}
                showFeedback={canRevealFeedback}
                showPaceHint={true}
              />
            )}

            {activeItem.type === "write_email" && (
              <WriteEmailRenderer
                item={activeItem as WriteEmailItem}
                value={textByItem[activeItem.id] ?? ""}
                onChange={(next) => setTextByItem((prev) => ({ ...prev, [activeItem.id]: next }))}
                mode="practice"
              />
            )}

            {activeItem.type === "academic_discussion" && (
              <AcademicDiscussionRenderer
                item={activeItem as AcademicDiscussionItem}
                value={textByItem[activeItem.id] ?? ""}
                onChange={(next) => setTextByItem((prev) => ({ ...prev, [activeItem.id]: next }))}
                mode="practice"
              />
            )}

            {activeItem.type === "interview" && (
              <InterviewRenderer
                key={activeItem.id}
                item={activeItem as InterviewItem}
                mode="practice"
                readingWindowConfig={readingWindowConfig}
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

            {/* Submit / Deferred Notice */}
            <div
              className={[
                "mt-6 flex flex-wrap items-center justify-between gap-3",
                "border-t border-[var(--border-subtle)] pt-4",
              ].join(" ")}
            >
              {config.feedbackMode === "after_item" ? (
                <button
                  type="button"
                  onClick={() => void handleSubmitCurrent()}
                  disabled={isGrading}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)]",
                    "px-4 py-2 text-xs font-semibold text-white disabled:opacity-50",
                  ].join(" ")}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{isGrading ? "Grading..." : "Submit Answer"}</span>
                </button>
              ) : (
                <p className="text-xs text-[var(--text-secondary)]">
                  {isSetCompleted
                    ? "Set completed — feedback unlocked."
                    : "Feedback is held until you finish the set."}
                </p>
              )}

              {gradeError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {gradeError}
                </p>
              )}
            </div>
          </section>
        )}

        {/* Post-submission Feedback & Follow-up Actions (NEVER shown before submission) */}
        {canRevealFeedback && activeOutcome && (
          <section
            aria-label="Item feedback"
            className={[
              "space-y-4 rounded-xl border border-[var(--border-subtle)]",
              "bg-[var(--bg-surface)] p-5 shadow-sm",
            ].join(" ")}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              {activeOutcome.kind === "objective" ? (
                <p className="text-sm font-semibold">
                  Result: {activeOutcome.score} / {activeOutcome.maxScore}{" "}
                  {activeOutcome.correct ? "• Correct" : "• Review needed"}
                </p>
              ) : (
                <p className="text-sm font-semibold">
                  Band {activeOutcome.gradeResult.estimated_task_band.toFixed(1)} • Rubric{" "}
                  {activeOutcome.gradeResult.rubric_score}/5 (
                  {activeOutcome.gradeResult.confidence} confidence)
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleTrySimilar} className={pillBtnCls}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Try a similar item</span>
                </button>
                <button type="button" onClick={() => setTutorOpen(true)} className={pillBtnCls}>
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span>Explain more</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddToReview(activeItem)}
                  disabled={Boolean(reviewAddedIds[activeItem.id])}
                  className={`${pillBtnCls} disabled:opacity-60`}
                >
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {reviewAddedIds[activeItem.id] ? "Added to review list" : "Add to review list"}
                  </span>
                </button>
              </div>
            </div>

            {activeOutcome.kind === "graded" && (
              <div className="space-y-2 text-sm text-[var(--text-secondary)]">
                {activeOutcome.gradeResult.borderline && (
                  <p className="text-xs">
                    Borderline range: {activeOutcome.gradeResult.borderline.lower}–
                    {activeOutcome.gradeResult.borderline.upper}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 text-xs">
                  {Object.entries(activeOutcome.gradeResult.dimension_scores).map(([dim, val]) =>
                    val !== undefined ? (
                      <span
                        key={dim}
                        className={[
                          "rounded border border-[var(--border-subtle)]",
                          "bg-[var(--bg-canvas)] px-2 py-0.5",
                        ].join(" ")}
                      >
                        {dim.replace(/_/g, " ")}: <strong>{val}</strong>
                      </span>
                    ) : null,
                  )}
                </div>
                {activeOutcome.gradeResult.strengths.length > 0 && (
                  <div className="text-xs">
                    <p className="font-semibold text-emerald-700">Strengths</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {activeOutcome.gradeResult.strengths.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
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
  );
}
