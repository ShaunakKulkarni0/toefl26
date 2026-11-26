"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, XCircle } from "lucide-react";
import type { AcademicPassageItem, HighlightSpan, McqOptionKey, McqQuestion } from "@/core";

/** Props for the Read an Academic Passage split-pane renderer. */
export interface AcademicPassageRendererProps {
  item: AcademicPassageItem;
  answers: Record<string, McqOptionKey | null>;
  onAnswerChange: (questionId: string, choice: McqOptionKey) => void;
  activeQuestionIndex?: number;
  onQuestionIndexChange?: (idx: number) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
}

interface ParagraphSlice {
  text: string;
  start: number;
  end: number;
}

const OPTION_KEYS: readonly McqOptionKey[] = ["A", "B", "C", "D"];

/** Split passage into paragraph slices while preserving exact character offsets. */
function splitPassageWithOffsets(passage: string): ParagraphSlice[] {
  const separatorRegex = /\r?\n\s*\r?\n/g;
  const buildSlices = (regex: RegExp): ParagraphSlice[] => {
    const slices: ParagraphSlice[] = [];
    let cursor = 0;
    for (const match of passage.matchAll(regex)) {
      const idx = match.index ?? 0;
      const chunk = passage.slice(cursor, idx);
      if (chunk.trim().length > 0) {
        slices.push({ text: chunk, start: cursor, end: idx });
      }
      cursor = idx + match[0].length;
    }
    if (cursor < passage.length) {
      const tail = passage.slice(cursor);
      if (tail.trim().length > 0) {
        slices.push({ text: tail, start: cursor, end: passage.length });
      }
    }
    return slices;
  };

  const doubleNewlineSlices = buildSlices(separatorRegex);
  if (doubleNewlineSlices.length > 1) {
    return doubleNewlineSlices;
  }
  const singleNewlineSlices = buildSlices(/\r?\n/g);
  return singleNewlineSlices.length > 0
    ? singleNewlineSlices
    : [{ text: passage, start: 0, end: passage.length }];
}

/** Resolve exact [start, end) character span in passage for a HighlightSpan. */
function resolveHighlightOffsets(
  passage: string,
  highlight: HighlightSpan | null | undefined,
): { start: number; end: number } | null {
  if (!highlight) {
    return null;
  }
  const startIdx = passage.indexOf(highlight.start_phrase);
  if (startIdx === -1) {
    return null;
  }
  const endIdx = passage.indexOf(highlight.end_phrase, startIdx);
  if (endIdx === -1) {
    return null;
  }
  return {
    start: startIdx,
    end: endIdx + highlight.end_phrase.length,
  };
}

/** Interactive Read an Academic Passage split-pane renderer with safe highlight spans. */
export function AcademicPassageRenderer({
  item,
  answers,
  onAnswerChange,
  activeQuestionIndex,
  onQuestionIndexChange,
  readOnly = false,
  showFeedback = false,
}: AcademicPassageRendererProps) {
  const [internalIndex, setInternalIndex] = useState(0);
  const [mobilePassageOpen, setMobilePassageOpen] = useState(false);
  const stemId = useId();
  const passagePanelId = useId();
  const markRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setInternalIndex(0);
  }, [item.id]);

  const maxIdx = Math.max(0, item.questions.length - 1);
  const resolvedIndex = Math.min(Math.max(activeQuestionIndex ?? internalIndex, 0), maxIdx);
  const activeQuestion: McqQuestion | undefined = item.questions[resolvedIndex];

  const handleIndexChange = useCallback(
    (nextIdx: number) => {
      const clamped = Math.min(Math.max(nextIdx, 0), maxIdx);
      if (activeQuestionIndex === undefined) {
        setInternalIndex(clamped);
      }
      onQuestionIndexChange?.(clamped);
    },
    [activeQuestionIndex, maxIdx, onQuestionIndexChange],
  );

  const paragraphs = useMemo(() => splitPassageWithOffsets(item.passage), [item.passage]);
  const highlightOffsets = useMemo(
    () => resolveHighlightOffsets(item.passage, activeQuestion?.highlight),
    [activeQuestion?.highlight, item.passage],
  );

  useEffect(() => {
    if (!highlightOffsets || !markRef.current) {
      return;
    }
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    markRef.current.scrollIntoView({
      block: "nearest",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [highlightOffsets, activeQuestion?.id]);

  useEffect(() => {
    if (readOnly || !activeQuestion) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const keyMap: Record<string, McqOptionKey> = {
        "1": "A",
        "2": "B",
        "3": "C",
        "4": "D",
        a: "A",
        b: "B",
        c: "C",
        d: "D",
      };
      const choice = keyMap[event.key.toLowerCase()];
      if (choice) {
        event.preventDefault();
        onAnswerChange(activeQuestion.id, choice);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeQuestion, onAnswerChange, readOnly]);

  if (!activeQuestion) {
    return null;
  }

  const selectedChoice = answers[activeQuestion.id] ?? null;
  const isQuestionCorrect = selectedChoice !== null && selectedChoice === activeQuestion.answer;
  let assignedMarkRef = false;

  return (
    <section
      aria-label="Read an Academic Passage task"
      className="space-y-4 md:grid md:grid-cols-2 md:items-start md:gap-6 md:space-y-0"
    >
      <div className="sticky top-0 z-10 bg-[var(--bg-canvas)] py-1 md:hidden">
        <button
          type="button"
          aria-expanded={mobilePassageOpen}
          aria-controls={passagePanelId}
          onClick={() => setMobilePassageOpen((prev) => !prev)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none dark:hover:bg-slate-800"
        >
          <BookOpen className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{mobilePassageOpen ? "Hide Passage" : "Show Passage"}</span>
        </button>
      </div>

      <article
        id={passagePanelId}
        aria-label={item.title}
        className={`${
          mobilePassageOpen ? "block" : "hidden"
        } rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm md:block md:max-h-[72vh] md:overflow-y-auto sm:p-6`}
      >
        <header className="mb-4 border-b border-[var(--border-subtle)] pb-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Academic Passage
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-[var(--text-primary)]">{item.title}</h2>
        </header>

        <div className="space-y-4 text-[0.975rem] leading-relaxed text-[var(--text-primary)]">
          {paragraphs.map((slice, pIdx) => {
            const overlaps =
              highlightOffsets !== null &&
              highlightOffsets.end > slice.start &&
              highlightOffsets.start < slice.end;

            let content: React.ReactNode = slice.text;
            if (overlaps && highlightOffsets) {
              const localStart = Math.max(0, highlightOffsets.start - slice.start);
              const localEnd = Math.min(slice.text.length, highlightOffsets.end - slice.start);
              const shouldAttachRef = !assignedMarkRef;
              assignedMarkRef = true;

              content = (
                <>
                  {localStart > 0 ? slice.text.slice(0, localStart) : null}
                  <mark
                    ref={shouldAttachRef ? markRef : undefined}
                    className="rounded bg-amber-200/80 px-0.5 text-slate-950 dark:bg-amber-400/30 dark:text-amber-100"
                  >
                    {slice.text.slice(localStart, localEnd)}
                  </mark>
                  {localEnd < slice.text.length ? slice.text.slice(localEnd) : null}
                </>
              );
            }

            return (
              <div key={pIdx} className="flex items-baseline gap-3">
                <span
                  aria-label={`Paragraph ${pIdx + 1}`}
                  className="w-5 shrink-0 select-none text-right font-mono text-xs font-semibold text-[var(--text-secondary)]"
                >
                  {pIdx + 1}
                </span>
                <p className="min-w-0 flex-1">{content}</p>
              </div>
            );
          })}
        </div>
      </article>

      <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm">
        {item.questions.length > 1 ? (
          <nav
            aria-label="Question navigation"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3"
          >
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Question {resolvedIndex + 1} of {item.questions.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={resolvedIndex === 0}
                onClick={() => handleIndexChange(resolvedIndex - 1)}
                aria-label="Previous question"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              {item.questions.map((q, idx) => {
                const isActive = idx === resolvedIndex;
                const qChoice = answers[q.id] ?? null;
                const qAnswered = qChoice !== null;
                const qCorrect = showFeedback && qChoice === q.answer;
                const qWrong = showFeedback && qChoice !== q.answer;

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => handleIndexChange(idx)}
                    aria-current={isActive ? "step" : undefined}
                    aria-label={`Question ${idx + 1}${qAnswered ? ", answered" : ""}${
                      showFeedback ? (qCorrect ? ", correct" : ", incorrect") : ""
                    }`}
                    className={`inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none ${
                      isActive
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white dark:text-slate-950"
                        : qCorrect
                          ? "border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-200"
                          : qWrong
                            ? "border-rose-600 bg-rose-50 text-rose-900 dark:border-rose-400 dark:bg-rose-950/40 dark:text-rose-200"
                            : qAnswered
                              ? "border-slate-400 bg-slate-100 text-[var(--text-primary)] dark:border-slate-600 dark:bg-slate-800"
                              : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>{idx + 1}</span>
                    {showFeedback && qCorrect ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : null}
                    {showFeedback && qWrong ? (
                      <XCircle className="h-3 w-3" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={resolvedIndex === maxIdx}
                onClick={() => handleIndexChange(resolvedIndex + 1)}
                aria-label="Next question"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </nav>
        ) : null}

        <div>
          <p
            id={stemId}
            className="text-base font-semibold leading-snug text-[var(--text-primary)]"
          >
            {activeQuestion.stem}
          </p>
          {!readOnly ? (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Shortcuts: press A–D or 1–4 to choose an option.
            </p>
          ) : null}
        </div>

        <div role="radiogroup" aria-labelledby={stemId} className="space-y-2.5">
          {OPTION_KEYS.map((optionKey, optIdx) => {
            const optionText = activeQuestion.options[optionKey];
            const isSelected = selectedChoice === optionKey;
            const isAnswerKey = activeQuestion.answer === optionKey;
            const rationale = activeQuestion.distractor_rationale[optionKey];

            let optionStyle =
              "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-slate-50 dark:hover:bg-slate-800/60";
            if (showFeedback) {
              if (isAnswerKey) {
                optionStyle =
                  "border-emerald-600 bg-emerald-50/70 dark:border-emerald-400 dark:bg-emerald-950/30";
              } else if (isSelected) {
                optionStyle =
                  "border-rose-600 bg-rose-50/70 dark:border-rose-400 dark:bg-rose-950/30";
              }
            } else if (isSelected) {
              optionStyle =
                "border-[var(--accent)] bg-blue-50/70 ring-1 ring-[var(--accent)] dark:bg-blue-950/30";
            }

            return (
              <div key={optionKey} className="space-y-1.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={readOnly}
                  onClick={() => {
                    if (!readOnly) {
                      onAnswerChange(activeQuestion.id, optionKey);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (readOnly) {
                      return;
                    }
                    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                      e.preventDefault();
                      const nextKey = OPTION_KEYS[(optIdx + 1) % OPTION_KEYS.length] ?? "A";
                      onAnswerChange(activeQuestion.id, nextKey);
                    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                      e.preventDefault();
                      const prevKey =
                        OPTION_KEYS[(optIdx - 1 + OPTION_KEYS.length) % OPTION_KEYS.length] ?? "A";
                      onAnswerChange(activeQuestion.id, prevKey);
                    }
                  }}
                  className={`flex w-full items-start gap-3 rounded-lg border p-3.5 text-left text-sm transition-colors disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none ${optionStyle}`}
                >
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                      isSelected
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white dark:text-slate-950"
                        : "border-slate-400 text-[var(--text-primary)] dark:border-slate-600"
                    }`}
                  >
                    {optionKey}
                  </span>
                  <span className="flex-1 leading-relaxed text-[var(--text-primary)]">
                    {optionText}
                  </span>
                  {showFeedback && isAnswerKey ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Answer Key</span>
                    </span>
                  ) : null}
                  {showFeedback && isSelected && !isAnswerKey ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Your Choice</span>
                    </span>
                  ) : null}
                </button>

                {showFeedback && rationale ? (
                  <p className="ml-9 rounded-md border border-[var(--border-subtle)] bg-slate-50 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)] dark:bg-slate-900/50">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Why {optionKey} is incorrect:{" "}
                    </span>
                    {rationale}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        {showFeedback ? (
          <div
            role="status"
            className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-slate-50 p-4 text-sm dark:bg-slate-900/60"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-900 dark:bg-slate-700 dark:text-slate-100">
                Answer: {activeQuestion.answer}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  isQuestionCorrect
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-rose-700 dark:text-rose-300"
                }`}
              >
                {isQuestionCorrect ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Correct</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{selectedChoice ? "Incorrect" : "Unanswered"}</span>
                  </>
                )}
              </span>
            </div>
            <p className="leading-relaxed text-[var(--text-primary)]">
              {activeQuestion.explanation}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
