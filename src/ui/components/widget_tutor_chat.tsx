"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Flag, MessageSquare, Send, Sparkles, X } from "lucide-react";
import type { GradeResult, TutorHistoryTurn } from "@/core";

/** Props for the "Explain more" AI tutor drawer and inline item-report widget. */
export interface TutorChatWidgetProps {
  isOpen: boolean;
  onClose: () => void;
  itemId: string;
  questionId?: string;
  userAnswer?: string;
  gradeResult?: GradeResult;
  itemLabel?: string;
}

interface TutorApiResponse {
  answer?: string;
  suggestReportItem?: boolean;
  error?: string;
}

const STARTER_PROMPTS = [
  "Why is this the right approach?",
  "What mistake should I fix first?",
  "Give me a concrete example to improve.",
] as const;

/**
 * Slide-over AI Tutor drawer calling `POST /api/tutor` with item, answer,
 * gradeResult, and history, plus inline `POST /api/reports` item flagging.
 */
export function TutorChatWidget({
  isOpen,
  onClose,
  itemId,
  questionId,
  userAnswer,
  gradeResult,
  itemLabel,
}: TutorChatWidgetProps) {
  const titleId = useId();
  const reportNoteId = useId();
  const inputId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const [history, setHistory] = useState<TutorHistoryTurn[]>([]);
  const [question, setQuestion] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [suggestReport, setSuggestReport] = useState(false);

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [isReporting, setIsReporting] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  useEffect(() => {
    setHistory([]);
    setQuestion("");
    setErrorMsg(null);
    setSuggestReport(false);
    setIsReportOpen(false);
    setReportNote("");
    setReportSuccess(false);
    setReportError(null);
  }, [itemId, questionId]);

  useEffect(() => {
    if (!isOpen) return;
    closeBtnRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  async function submitQuestion(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;

    const priorHistory = [...history];
    const nextHistory: TutorHistoryTurn[] = [...priorHistory, { role: "user", text: trimmed }];
    setHistory(nextHistory);
    setQuestion("");
    setErrorMsg(null);
    setIsSending(true);

    try {
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId,
          questionId,
          userAnswer,
          gradeResult,
          history: priorHistory,
          question: trimmed,
        }),
      });
      const data = (await res.json()) as TutorApiResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Tutor request failed (${res.status})`);
      }
      const reply = data.answer?.trim() ?? "I could not generate an explanation right now.";
      setHistory((prev) => [...prev, { role: "assistant", text: reply }]);
      if (data.suggestReportItem) {
        setSuggestReport(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reach tutor.";
      setErrorMsg(msg);
    } finally {
      setIsSending(false);
    }
  }

  async function handleSubmitReport(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const note = reportNote.trim();
    if (!note || isReporting) return;

    setIsReporting(true);
    setReportError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId,
          questionId,
          note,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Report submission failed (${res.status})`);
      }
      setReportSuccess(true);
      setReportNote("");
      setIsReportOpen(false);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Could not submit report.");
    } finally {
      setIsReporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={[
          "flex h-full w-full max-w-lg flex-col border-l border-[var(--border-subtle)]",
          "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl",
        ].join(" ")}
      >
        <header
          className={[
            "flex items-center justify-between gap-3 border-b",
            "border-[var(--border-subtle)] px-5 py-4",
          ].join(" ")}
        >
          <div className="min-w-0">
            <h2 id={titleId} className="flex items-center gap-2 text-base font-semibold">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Explain More</span>
            </h2>
            <p className="truncate text-xs text-[var(--text-secondary)]">
              {itemLabel ?? itemId}
              {questionId ? ` • ${questionId}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsReportOpen((prev) => !prev);
                setReportError(null);
              }}
              aria-expanded={isReportOpen}
              className={[
                "inline-flex items-center gap-1.5 rounded-lg border",
                "border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium",
                "hover:border-amber-600 focus-visible:outline-none focus-visible:ring-2",
                "focus-visible:ring-[var(--accent)]",
              ].join(" ")}
            >
              <Flag className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              <span>Report item</span>
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close Explain more panel"
              className={[
                "inline-flex items-center rounded-lg border border-[var(--border-subtle)]",
                "p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                "focus-visible:outline-none focus-visible:ring-2",
                "focus-visible:ring-[var(--accent)]",
              ].join(" ")}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {isReportOpen && (
          <form
            onSubmit={handleSubmitReport}
            className={[
              "border-b border-[var(--border-subtle)] bg-amber-50/70 px-5 py-3",
              "dark:bg-amber-950/20",
            ].join(" ")}
          >
            <label htmlFor={reportNoteId} className="block text-xs font-semibold">
              What looks incorrect or unclear about this item?
            </label>
            <textarea
              id={reportNoteId}
              rows={2}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Describe an ambiguous answer key, typo, or broken prompt..."
              className={[
                "mt-1.5 w-full rounded-lg border border-[var(--border-subtle)]",
                "bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]",
                "focus-visible:outline-none focus-visible:ring-2",
                "focus-visible:ring-[var(--accent)]",
              ].join(" ")}
            />
            {reportError && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                {reportError}
              </p>
            )}
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="rounded-md px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isReporting || reportNote.trim().length === 0}
                className={[
                  "rounded-md bg-amber-700 px-3 py-1 text-xs font-semibold text-white",
                  "disabled:opacity-50",
                ].join(" ")}
              >
                {isReporting ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </form>
        )}

        {reportSuccess && (
          <div
            role="status"
            className={[
              "border-b border-[var(--border-subtle)] bg-emerald-50 px-5 py-2 text-xs",
              "font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
            ].join(" ")}
          >
            Report recorded. Thank you for helping keep the item bank accurate.
          </div>
        )}

        {suggestReport && !reportSuccess && (
          <div
            className={[
              "flex items-center justify-between gap-2 border-b",
              "border-[var(--border-subtle)] bg-amber-50 px-5 py-2 text-xs text-amber-900",
            ].join(" ")}
          >
            <span>The tutor flagged a potential item issue.</span>
            <button
              type="button"
              onClick={() => setIsReportOpen(true)}
              className="font-semibold underline"
            >
              Open report note
            </button>
          </div>
        )}

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {history.length === 0 && (
            <div className="space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                Ask a follow-up question about your response, the rubric, or why the key works.
              </p>
              <div className="flex flex-wrap gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitQuestion(prompt)}
                    className={[
                      "rounded-full border border-[var(--border-subtle)]",
                      "bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium",
                      "hover:border-[var(--accent)]",
                    ].join(" ")}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {history.map((turn, idx) => (
            <div
              key={`${turn.role}-${idx}`}
              className={
                turn.role === "user"
                  ? "ml-8 rounded-xl bg-[var(--accent)] px-3.5 py-2.5 text-sm text-white"
                  : [
                      "mr-6 rounded-xl border border-[var(--border-subtle)]",
                      "bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm leading-relaxed",
                    ].join(" ")
              }
            >
              <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
                <MessageSquare className="h-3 w-3" aria-hidden="true" />
                <span>{turn.role === "user" ? "You" : "TOEFL26 Tutor"}</span>
              </p>
              <p className="whitespace-pre-wrap">{turn.text}</p>
            </div>
          ))}

          {isSending && (
            <p role="status" className="text-xs font-medium text-[var(--text-secondary)]">
              Thinking...
            </p>
          )}
          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {errorMsg}
            </p>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="border-t border-[var(--border-subtle)] p-4"
        >
          <label htmlFor={inputId} className="sr-only">
            Ask the tutor a question
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id={inputId}
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask why an option works or how to raise your band..."
              className={[
                "flex-1 resize-none rounded-lg border border-[var(--border-subtle)]",
                "bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]",
                "focus-visible:outline-none focus-visible:ring-2",
                "focus-visible:ring-[var(--accent)]",
              ].join(" ")}
            />
            <button
              type="submit"
              disabled={isSending || question.trim().length === 0}
              className={[
                "inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5",
                "py-2.5 text-xs font-semibold text-white disabled:opacity-50",
                "focus-visible:outline-none focus-visible:ring-2",
                "focus-visible:ring-[var(--accent)]",
              ].join(" ")}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ask</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
