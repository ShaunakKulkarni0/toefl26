"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  scoreBuildASentence,
  scoreCompleteTheWords,
  scoreMultipleChoiceSet,
  type AcademicDiscussionItem,
  type AcademicPassageItem,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type DailyLifeItem,
  type InterviewItem,
  type Item,
  type McqOptionKey,
  type TaskType,
  type WriteEmailItem,
} from "@/core";
import { AcademicDiscussionRenderer } from "./renderer_academic_discussion";
import { AcademicPassageRenderer } from "./renderer_academic_passage";
import { BuildASentenceRenderer } from "./renderer_build_a_sentence";
import { CompleteTheWordsRenderer } from "./renderer_complete_the_words";
import { DailyLifeRenderer } from "./renderer_daily_life";
import { InterviewRenderer } from "./renderer_interview";
import { WriteEmailRenderer } from "./renderer_write_email";
import { MicCheckWidget } from "./widget_mic_check";
import { StrategyTipsWidget } from "./widget_strategy_tips";

/** Active tab inside the M2 Task Sandbox. */
export type SandboxTab = TaskType | "mic_check";

/** Props for the interactive M2 Task Sandbox viewer. */
export interface SandboxViewerProps {
  itemsByType: Record<TaskType, Item[]>;
  strategies: Record<TaskType, string>;
  readingWindowConfig: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
}

const TAB_LABELS: Record<SandboxTab, string> = {
  complete_the_words: "Complete the Words",
  daily_life: "Read in Daily Life",
  academic_passage: "Academic Passage",
  build_a_sentence: "Build a Sentence",
  write_email: "Write an Email",
  academic_discussion: "Academic Discussion",
  interview: "Take an Interview",
  mic_check: "Mic Check",
};

const ALL_TABS: readonly SandboxTab[] = [
  "complete_the_words",
  "daily_life",
  "academic_passage",
  "build_a_sentence",
  "write_email",
  "academic_discussion",
  "interview",
  "mic_check",
];

function isObjectiveTab(tab: SandboxTab): boolean {
  return (
    tab === "complete_the_words" ||
    tab === "daily_life" ||
    tab === "academic_passage" ||
    tab === "build_a_sentence"
  );
}

/** Interactive client shell exercising all 7 task renderers, Mic Check, and Strategy Tips. */
export function SandboxViewer({
  itemsByType,
  strategies,
  readingWindowConfig,
}: SandboxViewerProps) {
  const [activeTab, setActiveTab] = useState<SandboxTab>("complete_the_words");
  const [selectedIdByType, setSelectedIdByType] = useState<Partial<Record<TaskType, string>>>({});
  const [mode, setMode] = useState<"practice" | "mock">("practice");
  const [showFeedback, setShowFeedback] = useState<boolean>(false);

  // Per-task local sandbox state
  const [ctwValues, setCtwValues] = useState<string[]>(() => Array<string>(10).fill(""));
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, McqOptionKey | null>>({});
  const [mcqQuestionIdx, setMcqQuestionIdx] = useState<number>(0);
  const [basValues, setBasValues] = useState<(string | null)[]>([]);
  const [textDraft, setTextDraft] = useState<string>("");
  const [interviewCaptureLog, setInterviewCaptureLog] = useState<
    Array<{ questionN: number; durationMs: number; rmsPeak: number; hasAudio: boolean }>
  >([]);
  const [micStatus, setMicStatus] = useState<boolean | null>(null);

  const activeItems = useMemo(
    () => (activeTab === "mic_check" ? [] : (itemsByType[activeTab] ?? [])),
    [activeTab, itemsByType],
  );
  const activeItem = useMemo(() => {
    if (activeTab === "mic_check" || activeItems.length === 0) {
      return null;
    }
    const chosenId = selectedIdByType[activeTab];
    return activeItems.find((item) => item.id === chosenId) ?? activeItems[0] ?? null;
  }, [activeItems, activeTab, selectedIdByType]);

  const resetLocalState = (nextTab: SandboxTab, nextItem: Item | null): void => {
    setCtwValues(Array<string>(10).fill(""));
    setMcqAnswers({});
    setMcqQuestionIdx(0);
    setTextDraft("");
    setInterviewCaptureLog([]);
    setShowFeedback(false);
    if (nextTab === "build_a_sentence" && nextItem?.type === "build_a_sentence") {
      setBasValues(Array<null>(nextItem.answer.length).fill(null));
    } else {
      setBasValues([]);
    }
  };

  const handleSelectTab = (tab: SandboxTab): void => {
    setActiveTab(tab);
    if (tab === "mic_check") {
      resetLocalState(tab, null);
      return;
    }
    const items = itemsByType[tab] ?? [];
    const chosenId = selectedIdByType[tab];
    const nextItem = items.find((i) => i.id === chosenId) ?? items[0] ?? null;
    resetLocalState(tab, nextItem);
  };

  const handleSelectItem = (itemId: string): void => {
    if (activeTab === "mic_check") return;
    setSelectedIdByType((prev) => ({ ...prev, [activeTab]: itemId }));
    const nextItem = activeItems.find((i) => i.id === itemId) ?? null;
    resetLocalState(activeTab, nextItem);
  };

  const objectiveScoreLabel = useMemo(() => {
    if (!activeItem) return null;
    switch (activeItem.type) {
      case "complete_the_words": {
        const res = scoreCompleteTheWords(activeItem, ctwValues);
        return `${res.score} / ${res.maxScore}`;
      }
      case "daily_life":
      case "academic_passage": {
        const res = scoreMultipleChoiceSet(activeItem.questions, mcqAnswers);
        return `${res.score} / ${res.maxScore}`;
      }
      case "build_a_sentence": {
        const slots =
          basValues.length === activeItem.answer.length
            ? basValues
            : Array<null>(activeItem.answer.length).fill(null);
        const pts = scoreBuildASentence(activeItem, slots);
        return `${pts} / 1`;
      }
      default:
        return null;
    }
  }, [activeItem, basValues, ctwValues, mcqAnswers]);

  const effectiveBasValues = useMemo(() => {
    if (activeItem?.type !== "build_a_sentence") return [];
    if (basValues.length === activeItem.answer.length) return basValues;
    return Array<null>(activeItem.answer.length).fill(null);
  }, [activeItem, basValues]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Task Renderer Sandbox (M2)</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Exercise all 7 TOEFL26 task renderers and microphone check with keyboard navigation.
          </p>
        </div>
        <Link
          href="/"
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium hover:border-[var(--accent)]"
        >
          Back to Home
        </Link>
      </div>

      {/* Task Type Tabs */}
      <nav aria-label="Task renderer tabs" className="flex flex-wrap gap-2">
        {ALL_TABS.map((tab) => {
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => handleSelectTab(tab)}
              aria-pressed={isActive}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                isActive
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]"
              }`}
            >
              {TAB_LABELS[tab]}
            </button>
          );
        })}
      </nav>

      {/* Controls Bar */}
      {activeTab !== "mic_check" && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">Item:</span>
              <select
                value={activeItem?.id ?? ""}
                onChange={(e) => handleSelectItem(e.target.value)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-sm"
              >
                {activeItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id} (d{item.difficulty} / {item.cefr} / {item.topic.subject})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-1 rounded border border-[var(--border-subtle)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode("practice")}
                className={`rounded px-2.5 py-1 font-medium ${
                  mode === "practice"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Practice Mode
              </button>
              <button
                type="button"
                onClick={() => setMode("mock")}
                className={`rounded px-2.5 py-1 font-medium ${
                  mode === "mock"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Mock Mode
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isObjectiveTab(activeTab) && (
              <button
                type="button"
                onClick={() => setShowFeedback((prev) => !prev)}
                className="rounded-md border border-[var(--border-subtle)] px-3 py-1 text-sm font-medium hover:border-[var(--accent)]"
              >
                {showFeedback ? "Hide Feedback" : "Check Answers"}
              </button>
            )}
            {showFeedback && objectiveScoreLabel && (
              <span className="rounded bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-900 dark:bg-blue-950 dark:text-blue-200">
                Score: {objectiveScoreLabel}
              </span>
            )}
            <button
              type="button"
              onClick={() => resetLocalState(activeTab, activeItem)}
              className="rounded-md border border-[var(--border-subtle)] px-3 py-1 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Reset Item
            </button>
          </div>
        </section>
      )}

      {/* Strategy Tips (Practice mode only, matching BUILD.md §6.1) */}
      {mode === "practice" && activeTab !== "mic_check" && strategies[activeTab] && (
        <StrategyTipsWidget
          title={`Strategy Tips: ${TAB_LABELS[activeTab]}`}
          markdown={strategies[activeTab]}
        />
      )}

      {/* Active Renderer */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        {activeTab === "mic_check" && (
          <div className="space-y-4">
            <MicCheckWidget onComplete={(ok) => setMicStatus(ok)} />
            {micStatus !== null && (
              <p className="text-xs text-[var(--text-secondary)]">
                Status callback received: {micStatus ? "Ready" : "Unavailable / Fallback"}
              </p>
            )}
          </div>
        )}

        {activeTab === "complete_the_words" && activeItem?.type === "complete_the_words" && (
          <CompleteTheWordsRenderer
            item={activeItem as CompleteTheWordsItem}
            value={ctwValues}
            onChange={setCtwValues}
            showFeedback={showFeedback}
          />
        )}

        {activeTab === "daily_life" && activeItem?.type === "daily_life" && (
          <DailyLifeRenderer
            item={activeItem as DailyLifeItem}
            answers={mcqAnswers}
            onAnswerChange={(qId, choice) => setMcqAnswers((prev) => ({ ...prev, [qId]: choice }))}
            activeQuestionIndex={mcqQuestionIdx}
            onQuestionIndexChange={setMcqQuestionIdx}
            showFeedback={showFeedback}
          />
        )}

        {activeTab === "academic_passage" && activeItem?.type === "academic_passage" && (
          <AcademicPassageRenderer
            item={activeItem as AcademicPassageItem}
            answers={mcqAnswers}
            onAnswerChange={(qId, choice) => setMcqAnswers((prev) => ({ ...prev, [qId]: choice }))}
            activeQuestionIndex={mcqQuestionIdx}
            onQuestionIndexChange={setMcqQuestionIdx}
            showFeedback={showFeedback}
          />
        )}

        {activeTab === "build_a_sentence" && activeItem?.type === "build_a_sentence" && (
          <BuildASentenceRenderer
            item={activeItem as BuildASentenceItem}
            seed={42}
            value={effectiveBasValues}
            onChange={setBasValues}
            showFeedback={showFeedback}
            showPaceHint={mode === "practice"}
          />
        )}

        {activeTab === "write_email" && activeItem?.type === "write_email" && (
          <WriteEmailRenderer
            item={activeItem as WriteEmailItem}
            value={textDraft}
            onChange={setTextDraft}
            mode={mode}
          />
        )}

        {activeTab === "academic_discussion" && activeItem?.type === "academic_discussion" && (
          <AcademicDiscussionRenderer
            item={activeItem as AcademicDiscussionItem}
            value={textDraft}
            onChange={setTextDraft}
            mode={mode}
          />
        )}

        {activeTab === "interview" && activeItem?.type === "interview" && (
          <div className="space-y-4">
            <InterviewRenderer
              key={`${activeItem.id}-${mode}`}
              item={activeItem as InterviewItem}
              mode={mode}
              readingWindowConfig={readingWindowConfig}
              onRecordingComplete={(questionN, payload) => {
                setInterviewCaptureLog((prev) => [
                  ...prev.filter((entry) => entry.questionN !== questionN),
                  {
                    questionN,
                    durationMs: payload.durationMs,
                    rmsPeak: payload.rmsPeak,
                    hasAudio: Boolean(payload.blob),
                  },
                ]);
              }}
            />
            {interviewCaptureLog.length > 0 && (
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
                <p className="font-semibold">Captured Responses (local memory):</p>
                <ul className="mt-1 space-y-0.5 text-[var(--text-secondary)]">
                  {interviewCaptureLog.map((entry) => (
                    <li key={entry.questionN}>
                      Q{entry.questionN}: {Math.round(entry.durationMs / 1000)}s •{" "}
                      {entry.hasAudio
                        ? `Audio RMS peak ${entry.rmsPeak.toFixed(2)}`
                        : "Transcript"}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
