"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, RefreshCw, Sparkles } from "lucide-react";
import {
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  type AcademicPassageItem,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type DailyLifeItem,
  type Item,
  type McqOptionKey,
} from "@/core";
import { AcademicPassageRenderer } from "./renderer_academic_passage";
import { BuildASentenceRenderer } from "./renderer_build_a_sentence";
import { CompleteTheWordsRenderer } from "./renderer_complete_the_words";
import { DailyLifeRenderer } from "./renderer_daily_life";
import { TutorChatWidget } from "./widget_tutor_chat";

type ObjectiveReviewItem =
  CompleteTheWordsItem | DailyLifeItem | AcademicPassageItem | BuildASentenceItem;

/** Due review queue entry returned by `GET /api/review`. */
export interface ReviewQueueEntry {
  id?: string;
  itemId: string;
  questionId?: string;
  intervalDays: number;
  consecutiveCorrect: number;
  dueAt?: string;
  item: ObjectiveReviewItem;
}

const OBJECTIVE_TYPES = new Set<string>([
  "complete_the_words",
  "daily_life",
  "academic_passage",
  "build_a_sentence",
]);

function isObjectiveItem(item: Item | undefined): item is ObjectiveReviewItem {
  return Boolean(item && OBJECTIVE_TYPES.has(item.type));
}

function formatNextIntervalLabel(
  intervalDays: number,
  consecutiveCorrect: number,
  wasCorrect: boolean,
): string {
  if (!wasCorrect) {
    return "Reset to 1d";
  }
  const nextCorrect = consecutiveCorrect + 1;
  if (intervalDays >= 7 && nextCorrect >= 2) {
    return "Mastered — removed from queue after 2 correct reviews";
  }
  if (intervalDays <= 1) return "Next review in 3d";
  return "Next review in 7d";
}

/**
 * Spaced Review Queue view (`GET /api/review`, `POST /api/review`) for drilling due
 * objective items (`1d -> 3d -> 7d -> removed after 2 correct reviews`).
 */
export function ReviewQueueView() {
  const [entries, setEntries] = useState<ReviewQueueEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);

  // Per-item drill state
  const [ctwValues, setCtwValues] = useState<string[]>(() => Array<string>(10).fill(""));
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, McqOptionKey | null>>({});
  const [mcqQuestionIdx, setMcqQuestionIdx] = useState(0);
  const [basValues, setBasValues] = useState<(string | null)[]>([]);

  const [submittedResult, setSubmittedResult] = useState<{
    score: number;
    maxScore: number;
    correct: boolean;
    intervalNote: string;
  } | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);

  const resetInputs = useCallback((entry: ReviewQueueEntry | undefined) => {
    setCtwValues(Array<string>(10).fill(""));
    setMcqAnswers({});
    setMcqQuestionIdx(0);
    setSubmittedResult(null);
    if (entry?.item.type === "build_a_sentence") {
      setBasValues(Array<null>(entry.item.answer.length).fill(null));
    } else {
      setBasValues([]);
    }
  }, []);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/review");
      if (!res.ok) {
        throw new Error(`Failed to load review queue (${res.status})`);
      }
      const data = (await res.json()) as { items?: ReviewQueueEntry[]; due?: ReviewQueueEntry[] };
      const raw = data.items ?? data.due ?? [];
      const objectiveOnly = raw.filter((entry) => isObjectiveItem(entry.item));
      setEntries(objectiveOnly);
      setCurrentIdx(0);
      resetInputs(objectiveOnly[0]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load review queue.");
    } finally {
      setLoading(false);
    }
  }, [resetInputs]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const activeEntry = entries[currentIdx];

  async function handleSubmitAnswer(): Promise<void> {
    if (!activeEntry || submittedResult || isUpdating) return;
    const { item } = activeEntry;

    let score = 0;
    let maxScore = 1;
    if (item.type === "complete_the_words") {
      const res = scoreCompleteTheWords(item, ctwValues);
      score = res.score;
      maxScore = res.maxScore;
    } else if (item.type === "daily_life" || item.type === "academic_passage") {
      const res = scoreMultipleChoiceSet(item.questions, mcqAnswers);
      score = res.score;
      maxScore = res.maxScore;
    } else if (item.type === "build_a_sentence") {
      const slots =
        basValues.length === item.answer.length
          ? basValues
          : Array<null>(item.answer.length).fill(null);
      score = scoreBuildASentence(item, slots);
      maxScore = 1;
    }

    const correct = score === maxScore;
    const fallbackNote = formatNextIntervalLabel(
      activeEntry.intervalDays,
      activeEntry.consecutiveCorrect,
      correct,
    );

    setIsUpdating(true);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: activeEntry.itemId,
          questionId: activeEntry.questionId,
          correct,
        }),
      });
      if (!res.ok) {
        throw new Error(`Failed to update review schedule (${res.status})`);
      }
      const updated = (await res.json().catch(() => ({}))) as {
        removed?: boolean;
        intervalDays?: number;
      };
      const intervalNote = updated.removed
        ? "Mastered — removed from review queue"
        : updated.intervalDays
          ? `Next review in ${updated.intervalDays}d`
          : fallbackNote;
      setSubmittedResult({ score, maxScore, correct, intervalNote });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not record review outcome.");
    } finally {
      setIsUpdating(false);
    }
  }

  function handleNextItem(): void {
    const nextIdx = currentIdx + 1;
    if (nextIdx < entries.length) {
      setCurrentIdx(nextIdx);
      resetInputs(entries[nextIdx]);
    } else {
      void loadQueue();
    }
  }

  const actionBtnCls = [
    "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold",
    "hover:border-[var(--accent)]",
  ].join(" ");
  const primaryBtnCls = [
    "inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2",
    "text-xs font-semibold text-white disabled:opacity-50",
  ].join(" ");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Spaced Review Queue
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Drill due objective items (`1d → 3d → 7d → removed after 2 correct reviews`).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void loadQueue()} className={actionBtnCls}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <Link href="/practice" className={actionBtnCls}>
            Practice Mode
          </Link>
        </div>
      </header>

      {loading && (
        <p role="status" className="text-sm text-[var(--text-secondary)]">
          Loading due review items...
        </p>
      )}

      {errorMsg && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {errorMsg}
        </p>
      )}

      {!loading && !activeEntry && (
        <section
          className={[
            "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
            "p-8 text-center",
          ].join(" ")}
        >
          <p className="text-base font-semibold">You are all caught up!</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            No objective review items are currently due.
          </p>
          <Link
            href="/practice"
            className={[
              "mt-4 inline-block rounded-lg bg-[var(--accent)] px-4 py-2",
              "text-xs font-semibold text-white",
            ].join(" ")}
          >
            Start Targeted Practice
          </Link>
        </section>
      )}

      {!loading && activeEntry && (
        <section className="space-y-4">
          <div
            className={[
              "flex flex-wrap items-center justify-between gap-2 text-xs",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            <span>
              Due item <strong className="text-[var(--text-primary)]">{currentIdx + 1}</strong> of{" "}
              <strong className="text-[var(--text-primary)]">{entries.length}</strong>
            </span>
            <span
              className={[
                "rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
                "px-2.5 py-1 font-medium",
              ].join(" ")}
            >
              Interval: {activeEntry.intervalDays}d • Streak: {activeEntry.consecutiveCorrect}/2
            </span>
          </div>

          <div
            className={[
              "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "p-6 shadow-sm",
            ].join(" ")}
          >
            {activeEntry.item.type === "complete_the_words" && (
              <CompleteTheWordsRenderer
                item={activeEntry.item}
                value={ctwValues}
                onChange={setCtwValues}
                showFeedback={Boolean(submittedResult)}
              />
            )}

            {activeEntry.item.type === "daily_life" && (
              <DailyLifeRenderer
                item={activeEntry.item}
                answers={mcqAnswers}
                onAnswerChange={(qId, choice) =>
                  setMcqAnswers((prev) => ({ ...prev, [qId]: choice }))
                }
                activeQuestionIndex={mcqQuestionIdx}
                onQuestionIndexChange={setMcqQuestionIdx}
                showFeedback={Boolean(submittedResult)}
              />
            )}

            {activeEntry.item.type === "academic_passage" && (
              <AcademicPassageRenderer
                item={activeEntry.item}
                answers={mcqAnswers}
                onAnswerChange={(qId, choice) =>
                  setMcqAnswers((prev) => ({ ...prev, [qId]: choice }))
                }
                activeQuestionIndex={mcqQuestionIdx}
                onQuestionIndexChange={setMcqQuestionIdx}
                showFeedback={Boolean(submittedResult)}
              />
            )}

            {activeEntry.item.type === "build_a_sentence" && (
              <BuildASentenceRenderer
                item={activeEntry.item}
                seed={42}
                value={
                  basValues.length === activeEntry.item.answer.length
                    ? basValues
                    : Array<null>(activeEntry.item.answer.length).fill(null)
                }
                onChange={setBasValues}
                showFeedback={Boolean(submittedResult)}
                showPaceHint={true}
              />
            )}

            <div
              className={[
                "mt-6 flex flex-wrap items-center justify-between gap-3",
                "border-t border-[var(--border-subtle)] pt-4",
              ].join(" ")}
            >
              {!submittedResult ? (
                <button
                  type="button"
                  onClick={() => void handleSubmitAnswer()}
                  disabled={isUpdating}
                  className={primaryBtnCls}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{isUpdating ? "Checking..." : "Check Answer"}</span>
                </button>
              ) : (
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">
                      Score: {submittedResult.score} / {submittedResult.maxScore} —{" "}
                      {submittedResult.correct ? "Correct" : "Incorrect"}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {submittedResult.intervalNote}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTutorOpen(true)}
                      className={actionBtnCls}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                      <span>Explain more</span>
                    </button>
                    <button type="button" onClick={handleNextItem} className={primaryBtnCls}>
                      {currentIdx + 1 < entries.length ? "Next Due Item" : "Finish & Refresh"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <TutorChatWidget
            isOpen={tutorOpen}
            onClose={() => setTutorOpen(false)}
            itemId={activeEntry.itemId}
            questionId={activeEntry.questionId}
            itemLabel={activeEntry.item.topic.subject}
          />
        </section>
      )}
    </div>
  );
}
