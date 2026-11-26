"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  ListChecks,
  Pause,
  Play,
  X,
} from "lucide-react";
import { getRemainingMs, getTimerWarningLevel } from "@/core";
import type { TimerWarningLevel } from "@/core";

/** Item entry displayed inside the ExamShell question review modal. */
export interface ExamShellReviewItem {
  index: number;
  label: string;
  answered: boolean;
}

/** Props for the ExamShell navigation, timer, and review wrapper. */
export interface ExamShellProps {
  sectionLabel: string;
  taskLabel: string;
  questionCounterLabel: string;
  startedAtMs: number;
  durationMs: number;
  pausedMs?: number;
  isPaused?: boolean;
  onTogglePause?: () => void;
  onTimerExpire?: () => void;
  mode: "mock" | "practice";
  canGoBack: boolean;
  canGoNext: boolean;
  nextLabel?: string;
  onBack?: () => void;
  onNext: () => void;
  reviewItems?: ExamShellReviewItem[];
  onJumpToItem?: (index: number) => void;
  children: ReactNode;
}

function formatClock(remainingMs: number): string {
  const totalSeconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

function getTimerBadgeStyle(level: TimerWarningLevel, isHidden: boolean): string {
  if (isHidden) {
    return [
      "border-[var(--border-subtle)] bg-[var(--bg-surface)]",
      "text-[var(--text-secondary)]",
    ].join(" ");
  }
  if (level === "one_min" || level === "expired") {
    return "border-red-700 bg-red-50 text-red-900";
  }
  if (level === "five_min") {
    return "border-amber-600 bg-amber-50 text-amber-900";
  }
  return [
    "border-[var(--border-subtle)] bg-[var(--bg-surface)]",
    "text-[var(--text-primary)]",
  ].join(" ");
}

function getWarningAnnouncement(level: TimerWarningLevel): string {
  if (level === "five_min") {
    return "5 minutes remaining.";
  }
  if (level === "one_min") {
    return "1 minute remaining.";
  }
  if (level === "expired") {
    return "Time expired.";
  }
  return "";
}

/**
 * Exam header, wall-clock timer, Review modal, and Back/Next shell supporting
 * Mock Light Lock and Practice Pause/Resume controls.
 */
export function ExamShell({
  sectionLabel,
  taskLabel,
  questionCounterLabel,
  startedAtMs,
  durationMs,
  pausedMs = 0,
  isPaused = false,
  onTogglePause,
  onTimerExpire,
  mode,
  canGoBack,
  canGoNext,
  nextLabel = "Next",
  onBack,
  onNext,
  reviewItems,
  onJumpToItem,
  children,
}: ExamShellProps) {
  const [nowMs, setNowMs] = useState<number>(() => startedAtMs);
  const [hasMounted, setHasMounted] = useState(false);
  const [isTimeHidden, setIsTimeHidden] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const hasExpiredRef = useRef(false);
  const lastWarningLevelRef = useRef<TimerWarningLevel>("none");
  const onTimerExpireRef = useRef(onTimerExpire);
  const onBackRef = useRef(onBack);
  const onNextRef = useRef(onNext);
  const reviewButtonRef = useRef<HTMLButtonElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeModalButtonRef = useRef<HTMLButtonElement | null>(null);

  onTimerExpireRef.current = onTimerExpire;
  onBackRef.current = onBack;
  onNextRef.current = onNext;

  useEffect(() => {
    hasExpiredRef.current = false;
    lastWarningLevelRef.current = "none";
    setAnnouncement("");
    setNowMs(Date.now());
    setHasMounted(true);
  }, [startedAtMs, durationMs]);

  useEffect(() => {
    if (isPaused) {
      return;
    }
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(intervalId);
  }, [isPaused]);

  const remainingMs = useMemo(
    () => getRemainingMs(startedAtMs, durationMs, nowMs, pausedMs),
    [startedAtMs, durationMs, nowMs, pausedMs],
  );
  const warningLevel = useMemo(() => getTimerWarningLevel(remainingMs), [remainingMs]);

  useEffect(() => {
    if (!hasMounted) {
      return;
    }
    if (warningLevel !== lastWarningLevelRef.current) {
      lastWarningLevelRef.current = warningLevel;
      const msg = getWarningAnnouncement(warningLevel);
      if (msg) {
        setAnnouncement(msg);
      }
    }
    if (remainingMs <= 0 && !isPaused && !hasExpiredRef.current) {
      hasExpiredRef.current = true;
      onTimerExpireRef.current?.();
    }
  }, [hasMounted, isPaused, remainingMs, warningLevel]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isReviewOpen || !e.altKey || e.ctrlKey || e.metaKey) {
        return;
      }
      const key = e.key.toLowerCase();
      if ((key === "n" || e.code === "KeyN") && canGoNext) {
        e.preventDefault();
        onNextRef.current();
      } else if ((key === "b" || e.code === "KeyB") && canGoBack && onBackRef.current) {
        e.preventDefault();
        onBackRef.current();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canGoBack, canGoNext, isReviewOpen]);

  useEffect(() => {
    if (!isReviewOpen) {
      return;
    }
    closeModalButtonRef.current?.focus();

    function handleModalKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsReviewOpen(false);
        reviewButtonRef.current?.focus();
        return;
      }
      if (e.key !== "Tab" || !modalRef.current) {
        return;
      }
      const focusables = modalRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) {
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        return;
      }
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleModalKeyDown);
    return () => window.removeEventListener("keydown", handleModalKeyDown);
  }, [isReviewOpen]);

  function closeReviewModal() {
    setIsReviewOpen(false);
    requestAnimationFrame(() => reviewButtonRef.current?.focus());
  }

  const rootCls = [
    mode === "mock" ? "exam-light-lock" : "",
    "min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]",
  ]
    .filter(Boolean)
    .join(" ");

  const navBtnCls = [
    "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]",
    "shadow-sm transition-colors hover:bg-slate-100 disabled:cursor-not-allowed",
    "disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2",
    "focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1",
    mode === "practice" ? "dark:hover:bg-slate-800" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const primaryBtnCls = [
    "inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5",
    "text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-95",
    "disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none",
    "focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1",
  ].join(" ");

  const formattedTime = formatClock(remainingMs);

  return (
    <div className={rootCls}>
      <header
        data-print-hide="true"
        className={[
          "sticky top-0 z-30 border-b border-[var(--border-subtle)]",
          "bg-[var(--bg-surface)]/95 backdrop-blur-sm",
        ].join(" ")}
      >
        <div
          className={[
            "mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3",
          ].join(" ")}
        >
          {/* Section, task, and counter metadata */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={[
                "rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold",
                "uppercase tracking-wide text-white",
              ].join(" ")}
            >
              {sectionLabel}
            </span>
            <span className="text-sm font-semibold text-[var(--text-primary)]">{taskLabel}</span>
            <span
              className={[
                "rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                "px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]",
              ].join(" ")}
            >
              {questionCounterLabel}
            </span>
            {mode === "practice" && isPaused && (
              <span
                className={[
                  "rounded-md border border-amber-600 bg-amber-50 px-2 py-0.5",
                  "text-xs font-semibold text-amber-900",
                ].join(" ")}
              >
                Paused
              </span>
            )}
          </div>

          {/* Timer and navigation controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={[
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs",
                "font-semibold",
                getTimerBadgeStyle(warningLevel, isTimeHidden),
              ].join(" ")}
              aria-label={isTimeHidden ? "Timer hidden" : `Time remaining ${formattedTime}`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="inline-block w-[4.75rem] text-center font-mono tabular-nums">
                {isTimeHidden ? "Hidden" : formattedTime}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsTimeHidden((prev) => !prev)}
              className={navBtnCls}
            >
              {isTimeHidden ? (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isTimeHidden ? "Show Time" : "Hide Time"}</span>
            </button>

            {mode === "practice" && onTogglePause && (
              <button type="button" onClick={onTogglePause} className={navBtnCls}>
                {isPaused ? (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isPaused ? "Resume" : "Pause"}</span>
              </button>
            )}

            {reviewItems !== undefined && (
              <button
                ref={reviewButtonRef}
                type="button"
                onClick={() => setIsReviewOpen(true)}
                className={navBtnCls}
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Review</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onBack?.()}
              disabled={!canGoBack || !onBack}
              title="Back (Alt+B)"
              className={navBtnCls}
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!canGoNext}
              title={`${nextLabel} (Alt+N)`}
              className={primaryBtnCls}
            >
              <span>{nextLabel}</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>

      {isReviewOpen && reviewItems !== undefined && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeReviewModal();
            }
          }}
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="exam-review-dialog-title"
            className={[
              "flex max-h-[85vh] w-full max-w-xl flex-col rounded-xl border",
              "border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl",
            ].join(" ")}
          >
            <div
              className={[
                "flex items-center justify-between border-b border-[var(--border-subtle)]",
                "px-5 py-4",
              ].join(" ")}
            >
              <h2
                id="exam-review-dialog-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Review Questions
              </h2>
              <button
                ref={closeModalButtonRef}
                type="button"
                onClick={closeReviewModal}
                aria-label="Close review dialog"
                className={navBtnCls}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Close</span>
              </button>
            </div>

            <div className="overflow-y-auto p-5">
              {reviewItems.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">No items to review.</p>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {reviewItems.map((item) => (
                    <li
                      key={item.index}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {item.label}
                        </p>
                        <p
                          className={[
                            "mt-0.5 inline-flex items-center gap-1 text-xs font-medium",
                            item.answered
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-[var(--text-secondary)]",
                          ].join(" ")}
                        >
                          {item.answered && (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{item.answered ? "Answered" : "Unanswered"}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!onJumpToItem}
                        onClick={() => {
                          onJumpToItem?.(item.index);
                          closeReviewModal();
                        }}
                        className={navBtnCls}
                      >
                        Go to item
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
