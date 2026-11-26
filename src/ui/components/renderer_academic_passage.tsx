"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  getSkillTagMeta,
  type AcademicPassageItem,
  type HighlightSpan,
  type McqOptionKey,
  type McqQuestion,
} from "@/core";
import { EXAM_LAYOUT_CONFIG } from "@/ui/exam/layout_config";

/** Props for the Read an Academic Passage split-pane renderer. */
export interface AcademicPassageRendererProps {
  item: AcademicPassageItem;
  answers: Record<string, McqOptionKey | null>;
  onAnswerChange: (questionId: string, choice: McqOptionKey) => void;
  activeQuestionIndex?: number;
  onQuestionIndexChange?: (idx: number) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
  mode?: "mock" | "practice";
  showDirections?: boolean;
  showStepArrows?: boolean;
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

/** Bold uppercase NOT and EXCEPT keywords inside question stems. */
function renderStemWithEmphasis(stem: string): ReactNode {
  const parts = stem.split(/\b(NOT|EXCEPT)\b/g);
  if (parts.length === 1) {
    return stem;
  }
  return parts.map((part, idx) =>
    part === "NOT" || part === "EXCEPT" ? (
      <strong key={idx} className="font-bold">
        {part}
      </strong>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

/** Extract optional skill/type tags from an MCQ question safely. */
function getQuestionSkillTags(question: McqQuestion): string[] {
  const candidate = question as McqQuestion & {
    skill?: string;
    question_type?: string;
    skill_tag?: string;
    subskill?: string;
    category?: string;
    tags?: string[];
  };
  const tags: string[] = [];
  for (const field of [
    candidate.skill,
    candidate.question_type,
    candidate.skill_tag,
    candidate.subskill,
    candidate.category,
  ]) {
    if (typeof field === "string" && field.trim().length > 0) {
      tags.push(field.trim());
    }
  }
  if (Array.isArray(candidate.tags)) {
    for (const tag of candidate.tags) {
      if (typeof tag === "string" && tag.trim().length > 0) {
        tags.push(tag.trim());
      }
    }
  }
  return Array.from(new Set(tags));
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
  mode = "practice",
  showDirections = true,
  showStepArrows = true,
}: AcademicPassageRendererProps) {
  const [internalIndex, setInternalIndex] = useState(0);
  const [mobilePassageOpen, setMobilePassageOpen] = useState(true);
  const stemId = useId();
  const radioGroupName = useId();
  const passagePanelId = useId();
  const passageContainerRef = useRef<HTMLElement | null>(null);
  const markRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setInternalIndex(0);
  }, [item.id]);

  const effectiveFeedback = mode !== "mock" && showFeedback;
  const showOptionLetters = EXAM_LAYOUT_CONFIG.showOptionLetters;
  const maxIdx = Math.max(0, item.questions.length - 1);
  const resolvedIndex = Math.min(Math.max(activeQuestionIndex ?? internalIndex, 0), maxIdx);
  const activeQuestion: McqQuestion | undefined = item.questions[resolvedIndex];

  const showQuestionTabs =
    item.questions.length > 1 &&
    (onQuestionIndexChange !== undefined || activeQuestionIndex === undefined);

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
    const container = passageContainerRef.current;
    const mark = markRef.current;
    if (!highlightOffsets || !container || !mark) {
      return;
    }
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const containerRect = container.getBoundingClientRect();
    const markRect = mark.getBoundingClientRect();
    if (containerRect.height === 0) {
      return;
    }
    const isVisible = markRect.top >= containerRect.top && markRect.bottom <= containerRect.bottom;
    if (!isVisible) {
      const offsetTop = markRect.top - containerRect.top + container.scrollTop;
      const targetTop = Math.max(0, offsetTop - container.clientHeight / 3);
      container.scrollTo({
        top: targetTop,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    }
  }, [highlightOffsets, activeQuestion?.id, mobilePassageOpen]);

  useEffect(() => {
    if (readOnly || !activeQuestion) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const isTextControl =
        target !== null &&
        ((target.tagName === "INPUT" && (target as HTMLInputElement).type !== "radio") ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTextControl) {
        return;
      }

      const numMap: Record<string, McqOptionKey> = {
        "1": "A",
        "2": "B",
        "3": "C",
        "4": "D",
      };
      const directChoice = numMap[event.key];
      if (directChoice) {
        event.preventDefault();
        onAnswerChange(activeQuestion.id, directChoice);
        return;
      }

      const isRadioInput =
        target !== null &&
        target.tagName === "INPUT" &&
        (target as HTMLInputElement).type === "radio";
      if (isRadioInput) {
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        const current = answers[activeQuestion.id] ?? null;
        const currIdx = current ? OPTION_KEYS.indexOf(current) : -1;
        const nextKey = OPTION_KEYS[(currIdx + 1) % OPTION_KEYS.length] ?? "A";
        onAnswerChange(activeQuestion.id, nextKey);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const current = answers[activeQuestion.id] ?? null;
        const currIdx = current ? OPTION_KEYS.indexOf(current) : 0;
        const prevKey =
          OPTION_KEYS[(currIdx - 1 + OPTION_KEYS.length) % OPTION_KEYS.length] ?? "A";
        onAnswerChange(activeQuestion.id, prevKey);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeQuestion, answers, onAnswerChange, readOnly]);

  if (!activeQuestion) {
    return null;
  }

  const selectedChoice = answers[activeQuestion.id] ?? null;
  const isQuestionCorrect = selectedChoice !== null && selectedChoice === activeQuestion.answer;
  const skillTags = effectiveFeedback ? getQuestionSkillTags(activeQuestion) : [];
  const distractorEntries = OPTION_KEYS.map((key, idx) => ({
    key,
    idx,
    rationale: activeQuestion.distractor_rationale[key],
  })).filter(
    (entry) =>
      entry.key !== activeQuestion.answer &&
      typeof entry.rationale === "string" &&
      entry.rationale.trim().length > 0,
  );
  let assignedMarkRef = false;

  return (
    <section
      aria-label="Read an Academic Passage task"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-surface)] text-[var(--text-primary)]"
    >
      {showDirections !== false ? (
        <div
          className={
            "shrink-0 border-b border-[var(--exam-panel-border,var(--border-subtle))] " +
            "px-6 py-3 text-[15px] text-[var(--exam-text-muted,var(--text-secondary))]"
          }
        >
          Read an academic passage.
        </div>
      ) : null}

      <div
        className={
          "flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[55fr_45fr] lg:divide-x " +
          "lg:divide-[var(--exam-panel-border,var(--border-subtle))]"
        }
      >
        <div
          className={
            "sticky top-0 z-10 shrink-0 border-b " +
            "border-[var(--exam-panel-border,var(--border-subtle))] bg-[var(--bg-surface)] " +
            "px-4 py-2 lg:hidden"
          }
        >
          <button
            type="button"
            aria-expanded={mobilePassageOpen}
            aria-controls={passagePanelId}
            onClick={() => setMobilePassageOpen((prev) => !prev)}
            className={
              "flex min-h-[36px] w-full items-center justify-center rounded-[4px] border " +
              "border-[var(--exam-panel-border,var(--border-subtle))] bg-[var(--bg-surface)] " +
              "px-3 py-1.5 text-sm font-semibold text-[var(--text-primary)]"
            }
          >
            {mobilePassageOpen ? "Hide passage" : "Show passage"}
          </button>
        </div>

        <article
          ref={passageContainerRef}
          id={passagePanelId}
          aria-label={item.title}
          className={
            (mobilePassageOpen
              ? "max-h-[45%] shrink-0 overflow-y-auto border-b " +
                "border-[var(--exam-panel-border,var(--border-subtle))]"
              : "hidden") +
            " p-5 lg:block lg:h-full lg:max-h-none lg:min-h-0 lg:overflow-y-auto " +
            "lg:border-b-0 lg:p-6"
          }
        >
          <div className="max-w-[75ch]">
            <h2 className="mb-4 text-lg font-bold text-[var(--text-primary)]">{item.title}</h2>

            <div className="space-y-4 text-[16px] leading-[1.6] text-[var(--text-primary)]">
              {paragraphs.map((slice, pIdx) => {
                const overlaps =
                  highlightOffsets !== null &&
                  highlightOffsets.end > slice.start &&
                  highlightOffsets.start < slice.end;

                let content: ReactNode = slice.text;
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
                        className="bg-[var(--exam-highlight)] px-0.5"
                      >
                        <span className="sr-only"> highlighted </span>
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
                      className={
                        "w-4 shrink-0 select-none text-right font-mono text-[13px] " +
                        "text-[var(--exam-text-muted,var(--text-secondary))]"
                      }
                    >
                      {pIdx + 1}
                    </span>
                    <p className="min-w-0 flex-1">{content}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </article>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 lg:h-full lg:p-6">
          {showQuestionTabs ? (
            <nav
              aria-label="Question navigation"
              className={
                "flex flex-wrap items-center justify-between gap-2 border-b " +
                "border-[var(--exam-panel-border,var(--border-subtle))] pb-3"
              }
            >
              <span
                className={
                  "text-xs font-semibold " + "text-[var(--exam-text-muted,var(--text-secondary))]"
                }
              >
                Question {resolvedIndex + 1} of {item.questions.length}
              </span>
              <div className="flex items-center gap-1.5">
                {showStepArrows ? (
                  <button
                    type="button"
                    disabled={resolvedIndex === 0}
                    onClick={() => handleIndexChange(resolvedIndex - 1)}
                    aria-label="Previous question"
                    className={
                      "inline-flex h-8 w-8 items-center justify-center rounded-[4px] border " +
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                    }
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
                {item.questions.map((q, idx) => {
                  const isActive = idx === resolvedIndex;
                  const qChoice = answers[q.id] ?? null;
                  const qCorrect = effectiveFeedback && qChoice === q.answer;
                  const qWrong = effectiveFeedback && qChoice !== q.answer;

                  let tabClass =
                    "border-[var(--exam-panel-border,var(--border-subtle))] " +
                    "text-[var(--exam-text-muted,var(--text-secondary))]";
                  if (isActive) {
                    tabClass =
                      "border-[var(--exam-accent,var(--accent))] " +
                      "bg-[var(--exam-accent,var(--accent))] text-white";
                  } else if (qCorrect) {
                    tabClass = "border-[#1E7B34] bg-[#1E7B34]/10 text-[#1E7B34]";
                  } else if (qWrong) {
                    tabClass = "border-[#B3261E] bg-[#B3261E]/10 text-[#B3261E]";
                  } else if (qChoice !== null) {
                    tabClass =
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "bg-slate-100 text-[var(--text-primary)] dark:bg-slate-800";
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => handleIndexChange(idx)}
                      aria-current={isActive ? "step" : undefined}
                      className={
                        "inline-flex h-8 min-w-8 items-center justify-center rounded-[4px] " +
                        `border px-2 text-xs font-semibold ${tabClass}`
                      }
                    >
                      {idx + 1}
                    </button>
                  );
                })}
                {showStepArrows ? (
                  <button
                    type="button"
                    disabled={resolvedIndex === maxIdx}
                    onClick={() => handleIndexChange(resolvedIndex + 1)}
                    aria-label="Next question"
                    className={
                      "inline-flex h-8 w-8 items-center justify-center rounded-[4px] border " +
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                    }
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </nav>
          ) : null}

          <p
            id={stemId}
            className="text-[16px] font-medium leading-snug text-[var(--text-primary)]"
          >
            {renderStemWithEmphasis(activeQuestion.stem)}
          </p>

          <div role="radiogroup" aria-labelledby={stemId} className="space-y-2">
            {OPTION_KEYS.map((optionKey) => {
              const optionText = activeQuestion.options[optionKey];
              const isSelected = selectedChoice === optionKey;
              const isAnswerKey = activeQuestion.answer === optionKey;

              let rowTone =
                "border-[var(--exam-panel-border,var(--border-subtle))] bg-[var(--bg-surface)] " +
                "hover:bg-slate-50 dark:hover:bg-slate-800/50";
              let radioTone =
                "border-slate-400 bg-white checked:border-[5px] " +
                "checked:border-[var(--exam-accent,var(--accent))]";
              let textTone = "text-[var(--text-primary)]";

              if (effectiveFeedback) {
                if (isAnswerKey) {
                  rowTone = "border-[#1E7B34] bg-[#1E7B34]/10";
                  radioTone =
                    "border-[#1E7B34] bg-white checked:border-[5px] checked:border-[#1E7B34]";
                  textTone = "font-medium text-[#1E7B34]";
                } else if (isSelected) {
                  rowTone = "border-[#B3261E] bg-[#B3261E]/5";
                  radioTone =
                    "border-[#B3261E] bg-white checked:border-[5px] checked:border-[#B3261E]";
                  textTone = "text-[#B3261E] line-through";
                }
              } else if (isSelected) {
                rowTone =
                  "border-[var(--exam-accent,var(--accent))] bg-[#EAF2FB] dark:bg-blue-950/40";
              }

              return (
                <label
                  key={optionKey}
                  className={
                    "flex min-h-[44px] w-full items-center gap-3 rounded-[4px] border " +
                    "px-3.5 py-2.5 text-sm transition-colors " +
                    (readOnly ? "cursor-default " : "cursor-pointer ") +
                    rowTone
                  }
                >
                  <input
                    type="radio"
                    name={radioGroupName}
                    value={optionKey}
                    checked={isSelected}
                    disabled={readOnly}
                    onChange={() => {
                      if (!readOnly) {
                        onAnswerChange(activeQuestion.id, optionKey);
                      }
                    }}
                    className={
                      "h-4 w-4 shrink-0 appearance-none rounded-full border " +
                      "focus-visible:outline-2 focus-visible:outline-offset-2 " +
                      "focus-visible:outline-[var(--exam-accent,var(--accent))] " +
                      (readOnly ? "cursor-default " : "cursor-pointer ") +
                      radioTone
                    }
                  />
                  <span className={`flex-1 leading-relaxed ${textTone}`}>
                    {showOptionLetters ? (
                      <span className="mr-1.5 font-semibold">{optionKey}.</span>
                    ) : null}
                    {optionText}
                  </span>
                  {effectiveFeedback && isAnswerKey ? (
                    <span className="shrink-0 text-xs font-semibold text-[#1E7B34]">Correct</span>
                  ) : null}
                </label>
              );
            })}
          </div>

          {effectiveFeedback ? (
            <div
              role="status"
              className={
                "space-y-3 rounded-[4px] border " +
                "border-[var(--exam-panel-border,var(--border-subtle))] " +
                "bg-slate-50 p-4 text-sm dark:bg-slate-900/50"
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold uppercase tracking-wide ${
                    isQuestionCorrect ? "text-[#1E7B34]" : "text-[#B3261E]"
                  }`}
                >
                  {isQuestionCorrect ? "Correct" : selectedChoice ? "Incorrect" : "Unanswered"}
                </span>

                {skillTags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {skillTags.map((tag) => {
                      const meta = getSkillTagMeta(tag);
                      return (
                        <span
                          key={tag}
                          title={meta.description}
                          className={
                            "rounded-[4px] border " +
                            "border-[var(--exam-panel-border,var(--border-subtle))] " +
                            "bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium " +
                            "text-[var(--exam-text-muted,var(--text-secondary))]"
                          }
                        >
                          {meta.label}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <p className="leading-relaxed text-[var(--text-primary)]">
                {activeQuestion.explanation}
              </p>

              {distractorEntries.length > 0 ? (
                <details
                  className={
                    "rounded-[4px] border " +
                    "border-[var(--exam-panel-border,var(--border-subtle))] " +
                    "bg-[var(--bg-surface)]"
                  }
                >
                  <summary
                    className={
                      "cursor-pointer select-none px-3 py-2 text-xs font-semibold " +
                      "text-[var(--text-primary)]"
                    }
                  >
                    Why other options are incorrect
                  </summary>
                  <div
                    className={
                      "space-y-2 border-t " +
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "px-3 py-2.5 text-xs leading-relaxed " +
                      "text-[var(--exam-text-muted,var(--text-secondary))]"
                    }
                  >
                    {distractorEntries.map((entry) => (
                      <p key={entry.key}>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {showOptionLetters ? `${entry.key}: ` : `Option ${entry.idx + 1}: `}
                        </span>
                        {entry.rationale}
                      </p>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
