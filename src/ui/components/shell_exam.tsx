"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  getRemainingMs,
  getTimerWarningLevel,
  type TimerWarningLevel,
} from "../../core/exam/exam_timer";
import { EXAM_LAYOUT_CONFIG } from "../exam/layout_config";

export interface ExamShellReviewItem {
  index: number;
  label: string;
  taskType?: string;
  answered: boolean;
}

export interface ExamShellProps {
  sectionLabel: string;
  taskLabel?: string;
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
  hideBack?: boolean;
  hideNext?: boolean;
  hideTimer?: boolean;
  overrideTimerText?: string | null;
  nextLabel?: string;
  onBack?: () => void;
  onNext: () => void;
  reviewItems?: ExamShellReviewItem[];
  onJumpToItem?: (index: number) => void;
  helpDirections?: string;
  sectionKey?: string;
  extraHeaderActions?: ReactNode;
  practiceStripSlot?: ReactNode;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((el) => {
    if (el.getAttribute("aria-hidden") === "true") {
      return false;
    }
    return el.offsetParent !== null || el === document.activeElement;
  });
}

interface ExamModalDialogProps {
  open: boolean;
  titleId: string;
  onClose?: () => void;
  closeOnEsc?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  maxWidthClass?: string;
  children: ReactNode;
}

function ExamModalDialog({
  open,
  titleId,
  onClose,
  closeOnEsc = true,
  initialFocusRef,
  maxWidthClass = "max-w-[480px]",
  children,
}: ExamModalDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      return;
    }
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const timer = window.setTimeout(() => {
      const target = initialFocusRef?.current;
      if (target) {
        target.focus();
        return;
      }
      const root = dialogRef.current;
      if (!root) {
        return;
      }
      const focusables = getFocusableElements(root);
      const first = focusables[0];
      if (first) {
        first.focus();
      } else {
        root.focus();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (closeOnEsc && onCloseRef.current) {
          event.preventDefault();
          event.stopPropagation();
          onCloseRef.current();
        } else {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }

      if (event.key !== "Tab") {
        return;
      }
      const root = dialogRef.current;
      if (!root) {
        return;
      }
      const focusables = getFocusableElements(root);
      if (focusables.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        return;
      }
      const active = document.activeElement;
      if (!root.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", handleKeyDown, true);
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [open, closeOnEsc, initialFocusRef]);

  if (!open) {
    return null;
  }

  return (
    <div className={"fixed inset-0 z-50 flex items-center justify-center " + "bg-black/45 p-4"}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={
          `w-full ${maxWidthClass} rounded-[4px] border ` +
          "border-[var(--exam-panel-border)] bg-[var(--exam-bg)] " +
          "p-6 text-[var(--exam-text)]"
        }
      >
        {children}
      </div>
    </div>
  );
}

export function DirectionsBanner({ text }: { text: string }) {
  return (
    <div
      className={
        "shrink-0 border-b border-[var(--exam-panel-border)] " +
        "bg-[var(--exam-bg)] px-6 py-2.5 text-[15px] leading-snug " +
        "text-[var(--exam-text-muted)]"
      }
    >
      {text}
    </div>
  );
}

export function SectionDirectionsScreen({
  title,
  description,
  note,
}: {
  title: string;
  description: string;
  note?: string;
}) {
  return (
    <div className="h-full overflow-y-auto px-6 py-10">
      <div className="mx-auto flex max-w-[720px] flex-col gap-4 text-[var(--exam-text)]">
        <h1 className="text-[24px] font-semibold leading-tight">{title}</h1>
        <p className="text-[15px] leading-relaxed">{description}</p>
        {note ? (
          <p
            className={
              "rounded-[4px] border border-[var(--exam-panel-border)] " +
              "bg-[var(--exam-subbar-bg)] px-4 py-3 text-[14px] leading-relaxed"
            }
          >
            {note}
          </p>
        ) : null}
        <p className="pt-2 text-[15px] font-medium text-[var(--exam-text-muted)]">
          Select Continue to begin.
        </p>
      </div>
    </div>
  );
}

export function ConfirmLeaveModal({
  open,
  title,
  unansweredCount,
  description,
  confirmLabel,
  onReturn,
  onContinue,
}: {
  open: boolean;
  title?: string;
  unansweredCount?: number;
  description?: string;
  confirmLabel?: string;
  onReturn: () => void;
  onContinue: () => void;
}) {
  const titleId = useId();
  const returnBtnRef = useRef<HTMLButtonElement | null>(null);

  return (
    <ExamModalDialog
      open={open}
      titleId={titleId}
      onClose={onReturn}
      closeOnEsc={true}
      initialFocusRef={returnBtnRef}
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {title ?? "Confirm Navigation"}
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-[var(--exam-text-muted)]">
        {description
          ? description
          : typeof unansweredCount === "number" && unansweredCount > 0
            ? `You have ${unansweredCount} unanswered ` +
              `${unansweredCount === 1 ? "question" : "questions"}. ` +
              "Are you sure you want to continue?"
            : "Once you leave this screen, you may not be able to return."}
      </p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          ref={returnBtnRef}
          type="button"
          onClick={onReturn}
          className={
            "rounded-[4px] border border-[var(--exam-panel-border)] " +
            "bg-[var(--exam-bg)] px-4 py-2 text-sm font-medium " +
            "text-[var(--exam-text)] hover:bg-[var(--exam-subbar-bg)]"
          }
        >
          Return
        </button>
        <button
          type="button"
          onClick={onContinue}
          className={
            "rounded-[4px] bg-[var(--exam-accent)] px-4 py-2 " +
            "text-sm font-medium text-white hover:opacity-95"
          }
        >
          {confirmLabel ?? "Continue"}
        </button>
      </div>
    </ExamModalDialog>
  );
}

export function TimeUpModal({
  open,
  onContinue,
  autoContinueSec = EXAM_LAYOUT_CONFIG.timeUpAutoContinueSec,
}: {
  open: boolean;
  onContinue: () => void;
  autoContinueSec?: number;
}) {
  const titleId = useId();
  const continueBtnRef = useRef<HTMLButtonElement | null>(null);
  const onContinueRef = useRef(onContinue);
  onContinueRef.current = onContinue;
  const [secondsLeft, setSecondsLeft] = useState(autoContinueSec);
  const triggeredRef = useRef(false);

  useEffect(() => {
    if (!open) {
      triggeredRef.current = false;
      setSecondsLeft(autoContinueSec);
      return;
    }
    setSecondsLeft(autoContinueSec);
    if (autoContinueSec <= 0) {
      return;
    }

    const deadline = Date.now() + autoContinueSec * 1000;
    const interval = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0 && !triggeredRef.current) {
        triggeredRef.current = true;
        window.clearInterval(interval);
        onContinueRef.current();
      }
    }, 250);

    return () => {
      window.clearInterval(interval);
    };
  }, [open, autoContinueSec]);

  const handleManualContinue = () => {
    if (triggeredRef.current) {
      return;
    }
    triggeredRef.current = true;
    onContinue();
  };

  return (
    <ExamModalDialog
      open={open}
      titleId={titleId}
      closeOnEsc={false}
      initialFocusRef={continueBtnRef}
    >
      <h2 id={titleId} className="text-lg font-semibold">
        Time is up
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-[var(--exam-text-muted)]">
        Your answers have been saved. Select Continue to move on.
      </p>
      {autoContinueSec > 0 ? (
        <p className="mt-2 text-xs text-[var(--exam-text-muted)] tabular-nums">
          Continuing automatically in {secondsLeft}s.
        </p>
      ) : null}
      <div className="mt-6 flex items-center justify-end">
        <button
          ref={continueBtnRef}
          type="button"
          onClick={handleManualContinue}
          className={
            "rounded-[4px] bg-[var(--exam-accent)] px-4 py-2 " +
            "text-sm font-medium text-white hover:opacity-95"
          }
        >
          Continue
        </button>
      </div>
    </ExamModalDialog>
  );
}

export function HelpModal({
  open,
  onClose,
  directionsText,
}: {
  open: boolean;
  onClose: () => void;
  directionsText?: string;
}) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  return (
    <ExamModalDialog
      open={open}
      titleId={titleId}
      onClose={onClose}
      closeOnEsc={true}
      initialFocusRef={closeBtnRef}
      maxWidthClass="max-w-[640px]"
    >
      <div className="flex max-h-[80vh] flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold">
            Help &amp; Directions
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className={
              "rounded-[4px] border border-[var(--exam-panel-border)] " +
              "bg-[var(--exam-bg)] px-3 py-1.5 text-sm font-medium " +
              "hover:bg-[var(--exam-subbar-bg)]"
            }
          >
            Close
          </button>
        </div>

        <p
          className={
            "rounded-[4px] border border-[var(--exam-panel-border)] " +
            "bg-[var(--exam-subbar-bg)] px-3 py-2 text-sm font-medium"
          }
        >
          The timer continues to run while Help is open.
        </p>

        <div className="overflow-y-auto pr-1 flex flex-col gap-4">
          <div>
            <h3 className="text-sm font-semibold">Current Task Directions</h3>
            <p className="mt-1 text-sm leading-relaxed text-[var(--exam-text-muted)]">
              {directionsText && directionsText.trim().length > 0
                ? directionsText
                : "Follow the on-screen instructions for the current task."}
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold">Keyboard Shortcuts</h3>
            <table
              className={
                "mt-2 w-full border-collapse border " +
                "border-[var(--exam-panel-border)] text-left text-sm"
              }
            >
              <thead>
                <tr className="bg-[var(--exam-subbar-bg)]">
                  <th
                    className={
                      "border border-[var(--exam-panel-border)] px-3 py-1.5 " + "font-semibold"
                    }
                  >
                    Shortcut
                  </th>
                  <th
                    className={
                      "border border-[var(--exam-panel-border)] px-3 py-1.5 " + "font-semibold"
                    }
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {EXAM_LAYOUT_CONFIG.shortcuts.map((shortcut) => (
                  <tr key={shortcut.key}>
                    <td
                      className={
                        "border border-[var(--exam-panel-border)] px-3 py-1.5 " +
                        "font-mono text-xs whitespace-nowrap"
                      }
                    >
                      {shortcut.key}
                    </td>
                    <td
                      className={
                        "border border-[var(--exam-panel-border)] px-3 py-1.5 " +
                        "text-[var(--exam-text-muted)]"
                      }
                    >
                      {shortcut.action}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </ExamModalDialog>
  );
}

export function ResumeModal({ open, onContinue }: { open: boolean; onContinue: () => void }) {
  const titleId = useId();
  const continueBtnRef = useRef<HTMLButtonElement | null>(null);

  return (
    <ExamModalDialog
      open={open}
      titleId={titleId}
      onClose={onContinue}
      closeOnEsc={true}
      initialFocusRef={continueBtnRef}
    >
      <h2 id={titleId} className="text-lg font-semibold">
        Resuming Test
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-[var(--exam-text-muted)]">
        Resuming your test. Time continued to run while you were away.
      </p>
      <div className="mt-6 flex items-center justify-end">
        <button
          ref={continueBtnRef}
          type="button"
          onClick={onContinue}
          className={
            "rounded-[4px] bg-[var(--exam-accent)] px-4 py-2 " +
            "text-sm font-medium text-white hover:opacity-95"
          }
        >
          Continue
        </button>
      </div>
    </ExamModalDialog>
  );
}

function ReviewModal({
  open,
  items,
  onClose,
  onJumpToItem,
}: {
  open: boolean;
  items: readonly ExamShellReviewItem[];
  onClose: () => void;
  onJumpToItem?: (index: number) => void;
}) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  return (
    <ExamModalDialog
      open={open}
      titleId={titleId}
      onClose={onClose}
      closeOnEsc={true}
      initialFocusRef={closeBtnRef}
      maxWidthClass="max-w-[600px]"
    >
      <div className="flex max-h-[80vh] flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold">
            Review Questions
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className={
              "rounded-[4px] border border-[var(--exam-panel-border)] " +
              "bg-[var(--exam-bg)] px-3 py-1.5 text-sm font-medium " +
              "hover:bg-[var(--exam-subbar-bg)]"
            }
          >
            Close
          </button>
        </div>

        <div className="overflow-y-auto border border-[var(--exam-panel-border)] rounded-[4px]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="bg-[var(--exam-subbar-bg)]">
                <th
                  className={"border-b border-[var(--exam-panel-border)] px-3 py-2 font-semibold"}
                >
                  Question
                </th>
                <th
                  className={"border-b border-[var(--exam-panel-border)] px-3 py-2 font-semibold"}
                >
                  Status
                </th>
                {onJumpToItem ? (
                  <th
                    className={
                      "border-b border-[var(--exam-panel-border)] px-3 py-2 " +
                      "text-right font-semibold"
                    }
                  >
                    Action
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.index}
                  className="border-b border-[var(--exam-panel-border)] last:border-b-0"
                >
                  <td className="px-3 py-2">
                    <div className="font-medium">{item.label}</div>
                    {item.taskType ? (
                      <div className="text-xs text-[var(--exam-text-muted)]">{item.taskType}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        item.answered
                          ? "font-medium text-[var(--exam-correct)]"
                          : "text-[var(--exam-text-muted)]"
                      }
                    >
                      {item.answered ? "Answered" : "Not Answered"}
                    </span>
                  </td>
                  {onJumpToItem ? (
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToItem(item.index);
                          onClose();
                        }}
                        className={
                          "rounded-[4px] border border-[var(--exam-panel-border)] " +
                          "px-2.5 py-1 text-xs font-medium " +
                          "hover:bg-[var(--exam-subbar-bg)]"
                        }
                      >
                        Go to
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ExamModalDialog>
  );
}

function formatHms(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function getTimerStorageKey(sectionKey?: string): string {
  return `toefl26.hideTimer.${sectionKey ?? "default"}`;
}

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
  hideBack = false,
  hideNext = false,
  hideTimer = false,
  overrideTimerText = null,
  nextLabel,
  onBack,
  onNext,
  reviewItems,
  onJumpToItem,
  helpDirections,
  sectionKey,
  extraHeaderActions,
  practiceStripSlot,
  children,
}: ExamShellProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isTimerHidden, setIsTimerHidden] = useState<boolean>(false);
  const [fiveMinNoticeVisible, setFiveMinNoticeVisible] = useState<boolean>(false);
  const [srAnnouncement, setSrAnnouncement] = useState<string>("");
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const [reviewOpen, setReviewOpen] = useState<boolean>(false);

  const hasExpiredRef = useRef<boolean>(false);
  const hasAutoShownFiveMinRef = useRef<boolean>(false);
  const lastAnnouncedLevelRef = useRef<TimerWarningLevel>("none");
  const onTimerExpireRef = useRef(onTimerExpire);
  onTimerExpireRef.current = onTimerExpire;

  const storageKey = useMemo(() => getTimerStorageKey(sectionKey), [sectionKey]);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      setIsTimerHidden(saved === "true");
    } catch {
      setIsTimerHidden(false);
    }
  }, [storageKey]);

  const setPersistedTimerHidden = useCallback(
    (nextHidden: boolean) => {
      setIsTimerHidden(nextHidden);
      try {
        window.sessionStorage.setItem(storageKey, nextHidden ? "true" : "false");
      } catch {
        // Ignore sessionStorage unavailability
      }
    },
    [storageKey],
  );

  useEffect(() => {
    hasExpiredRef.current = false;
    hasAutoShownFiveMinRef.current = false;
    lastAnnouncedLevelRef.current = "none";
    setFiveMinNoticeVisible(false);
    setSrAnnouncement("");
    setNowMs(Date.now());
  }, [startedAtMs, durationMs]);

  useEffect(() => {
    if (isPaused || hideTimer || overrideTimerText !== null) {
      return;
    }
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => {
      window.clearInterval(interval);
    };
  }, [isPaused, hideTimer, overrideTimerText]);

  const remainingMs = useMemo(
    () => getRemainingMs(startedAtMs, durationMs, nowMs, pausedMs),
    [startedAtMs, durationMs, nowMs, pausedMs],
  );

  const warningLevel = useMemo(() => getTimerWarningLevel(remainingMs), [remainingMs]);

  useEffect(() => {
    if (hideTimer || overrideTimerText !== null) {
      return;
    }

    if (
      EXAM_LAYOUT_CONFIG.autoShowTimerAtFiveMin &&
      !hasAutoShownFiveMinRef.current &&
      remainingMs > 0 &&
      remainingMs <= 300_000
    ) {
      hasAutoShownFiveMinRef.current = true;
      if (isTimerHidden) {
        setPersistedTimerHidden(false);
        setFiveMinNoticeVisible(true);
      }
    }

    if (warningLevel !== lastAnnouncedLevelRef.current) {
      if (warningLevel === "five_min" && lastAnnouncedLevelRef.current === "none") {
        lastAnnouncedLevelRef.current = "five_min";
        setSrAnnouncement("5 minutes remaining");
      } else if (
        warningLevel === "one_min" &&
        lastAnnouncedLevelRef.current !== "one_min" &&
        lastAnnouncedLevelRef.current !== "expired"
      ) {
        lastAnnouncedLevelRef.current = "one_min";
        setSrAnnouncement("1 minute remaining");
      } else if (warningLevel === "expired") {
        lastAnnouncedLevelRef.current = "expired";
        setSrAnnouncement("Time is up");
      }
    }

    if (remainingMs <= 0 && !isPaused && !hasExpiredRef.current) {
      hasExpiredRef.current = true;
      onTimerExpireRef.current?.();
    }
  }, [
    hideTimer,
    overrideTimerText,
    remainingMs,
    warningLevel,
    isTimerHidden,
    isPaused,
    setPersistedTimerHidden,
  ]);

  const handleToggleTimerVisibility = useCallback(() => {
    const nextHidden = !isTimerHidden;
    setPersistedTimerHidden(nextHidden);
    if (nextHidden) {
      setFiveMinNoticeVisible(false);
    }
  }, [isTimerHidden, setPersistedTimerHidden]);

  const handleBack = useCallback(() => {
    if (hideBack || !canGoBack) {
      return;
    }
    onBack?.();
  }, [hideBack, canGoBack, onBack]);

  const handleNext = useCallback(() => {
    if (hideNext || !canGoNext) {
      return;
    }
    onNext();
  }, [hideNext, canGoNext, onNext]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      const key = event.key.toLowerCase();
      const code = event.code;

      if (code === "KeyN" || key === "n") {
        if (!helpOpen && !reviewOpen && !hideNext && canGoNext) {
          event.preventDefault();
          onNext();
        }
        return;
      }

      if (code === "KeyB" || key === "b") {
        if (!helpOpen && !reviewOpen && !hideBack && canGoBack && onBack) {
          event.preventDefault();
          onBack();
        }
        return;
      }

      if (code === "KeyH" || key === "h") {
        if (!reviewOpen) {
          event.preventDefault();
          setHelpOpen((prev) => !prev);
        }
        return;
      }

      if (code === "KeyT" || key === "t") {
        if (!hideTimer) {
          event.preventDefault();
          handleToggleTimerVisibility();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    helpOpen,
    reviewOpen,
    hideNext,
    canGoNext,
    onNext,
    hideBack,
    canGoBack,
    onBack,
    hideTimer,
    handleToggleTimerVisibility,
  ]);

  const showReviewButton = Boolean(
    reviewItems && reviewItems.length > 0 && EXAM_LAYOUT_CONFIG.showReviewButtonInReading,
  );
  const resolvedNextLabel = nextLabel ?? "Next ▶";
  const displayTime =
    overrideTimerText !== null && overrideTimerText !== undefined
      ? overrideTimerText
      : formatHms(remainingMs);
  const isOneMinWarning =
    overrideTimerText === null && (warningLevel === "one_min" || warningLevel === "expired");

  return (
    <div
      className={
        "h-screen flex flex-col overflow-hidden bg-[var(--exam-bg)] " +
        "text-[var(--exam-text)] " +
        (mode === "mock" ? "exam-light-lock" : "")
      }
    >
      {mode === "mock" ? (
        <div
          className={"flex flex-1 flex-col items-center justify-center p-6 text-center md:hidden"}
        >
          <div
            className={
              "max-w-md rounded-[4px] border border-[var(--exam-panel-border)] " +
              "bg-[var(--exam-bg)] p-6"
            }
          >
            <h1 className="text-lg font-semibold">Larger Screen Required for Mock Test</h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--exam-text-muted)]">
              Mock Test mode simulates real TOEFL iBT delivery and requires a screen width of at
              least 768px. Resize your browser window or use a tablet or computer to continue.
            </p>
          </div>
        </div>
      ) : null}

      <div
        className={
          "min-h-0 flex-1 flex-col overflow-hidden " +
          (mode === "mock" ? "hidden md:flex" : "flex")
        }
      >
        {mode === "mock" ? (
          <div
            role="status"
            className={
              "hidden shrink-0 border-b border-[var(--exam-panel-border)] " +
              "bg-[var(--exam-practice-bg)] px-4 py-1.5 text-center text-xs " +
              "font-medium text-[var(--exam-text)] md:block lg:hidden"
            }
          >
            The real test is taken on a computer. Use a larger screen for realistic practice.
          </div>
        ) : null}

        <header
          className={
            "flex h-[48px] shrink-0 items-center justify-between gap-3 " +
            "bg-[var(--exam-header-bg)] px-4 text-[var(--exam-header-fg)]"
          }
        >
          <div className="min-w-0 truncate text-[15px] font-semibold">
            {EXAM_LAYOUT_CONFIG.appLabel} · {sectionLabel}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {extraHeaderActions}
            {showReviewButton ? (
              <button
                type="button"
                onClick={() => setReviewOpen(true)}
                aria-label="Review"
                title="Review"
                className={
                  "flex h-8 items-center gap-1.5 rounded-[4px] border " +
                  "border-white/25 bg-transparent px-3 text-sm font-medium " +
                  "text-[var(--exam-header-fg)] hover:bg-white/10"
                }
              >
                <span>Review</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Help"
              title="Help (Alt+H)"
              aria-keyshortcuts="Alt+H"
              className={
                "flex h-8 items-center gap-1.5 rounded-[4px] border " +
                "border-white/25 bg-transparent px-3 text-sm font-medium " +
                "text-[var(--exam-header-fg)] hover:bg-white/10"
              }
            >
              <span aria-hidden="true">?</span>
              <span className="hidden lg:inline">Help</span>
            </button>

            {!hideBack ? (
              <button
                type="button"
                onClick={handleBack}
                disabled={!canGoBack}
                aria-disabled={!canGoBack ? "true" : undefined}
                aria-label="Back"
                title="Back (Alt+B)"
                aria-keyshortcuts="Alt+B"
                className={
                  "flex h-8 items-center gap-1.5 rounded-[4px] border px-3 " +
                  "text-sm font-medium " +
                  (canGoBack
                    ? "border-white/25 bg-transparent text-[var(--exam-header-fg)] " +
                      "hover:bg-white/10"
                    : "cursor-not-allowed border-[#A7B0BC]/40 bg-transparent " + "text-[#A7B0BC]")
                }
              >
                <span aria-hidden="true">◀</span>
                <span className="hidden lg:inline">Back</span>
              </button>
            ) : null}

            {!hideNext ? (
              <button
                type="button"
                onClick={handleNext}
                disabled={!canGoNext}
                aria-disabled={!canGoNext ? "true" : undefined}
                title={`${resolvedNextLabel} (Alt+N)`}
                aria-keyshortcuts="Alt+N"
                className={
                  "flex h-8 items-center rounded-[4px] px-3.5 text-sm font-medium " +
                  (canGoNext
                    ? "bg-[#2F6FB2] text-white hover:opacity-95"
                    : "cursor-not-allowed bg-[#A7B0BC] text-[#1A1A1A]")
                }
              >
                {resolvedNextLabel}
              </button>
            ) : null}
          </div>
        </header>

        <div
          className={
            "flex h-[36px] shrink-0 items-center justify-between gap-4 " +
            "border-b border-[var(--exam-panel-border)] " +
            "bg-[var(--exam-subbar-bg)] px-4 text-[13px] text-[var(--exam-text)]"
          }
        >
          <div className="flex min-w-0 items-center gap-3 truncate">
            <span className="font-medium">{questionCounterLabel}</span>
            {taskLabel ? (
              <span className="hidden truncate text-[var(--exam-text-muted)] sm:inline">
                {taskLabel}
              </span>
            ) : null}
          </div>

          {!hideTimer ? (
            <div className="flex shrink-0 items-center gap-3">
              {fiveMinNoticeVisible && !isTimerHidden ? (
                <span
                  className={
                    "rounded-[4px] border border-[var(--exam-panel-border)] " +
                    "bg-[var(--exam-bg)] px-2 py-0.5 text-xs font-medium " +
                    "text-[var(--exam-warning)]"
                  }
                >
                  5 minutes remaining
                </span>
              ) : null}
              <button
                type="button"
                onClick={handleToggleTimerVisibility}
                aria-keyshortcuts="Alt+T"
                title="Hide or show time (Alt+T)"
                className={
                  "min-w-[82px] rounded-[4px] border " +
                  "border-[var(--exam-panel-border)] bg-[var(--exam-bg)] " +
                  "px-2 py-0.5 text-center text-xs font-medium " +
                  "text-[var(--exam-text)] hover:bg-[var(--exam-selected-bg)]"
                }
              >
                {isTimerHidden ? "Show Time" : "Hide Time"}
              </button>
              <span
                aria-live="off"
                className={
                  "w-[74px] text-right font-mono text-[14px] font-semibold " +
                  "tabular-nums " +
                  (isOneMinWarning ? "text-[var(--exam-warning)]" : "text-[var(--exam-text)]")
                }
              >
                {isTimerHidden ? "--:--:--" : displayTime}
              </span>
            </div>
          ) : null}
        </div>

        {mode === "practice" ? (
          <div
            className={
              "flex h-[40px] shrink-0 items-center justify-between gap-3 " +
              "border-b border-[var(--exam-panel-border)] " +
              "bg-[var(--exam-practice-bg)] px-4 text-xs text-[var(--exam-text)]"
            }
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={
                  "rounded-[4px] border border-[var(--exam-panel-border)] " +
                  "bg-[var(--exam-bg)] px-2 py-0.5 font-semibold tracking-wide"
                }
              >
                PRACTICE
              </span>
              {practiceStripSlot}
            </div>
            {onTogglePause ? (
              <button
                type="button"
                onClick={onTogglePause}
                className={
                  "shrink-0 rounded-[4px] border " +
                  "border-[var(--exam-panel-border)] bg-[var(--exam-bg)] " +
                  "px-2.5 py-1 text-xs font-medium hover:bg-[var(--exam-subbar-bg)]"
                }
              >
                {isPaused ? "Resume Timer" : "Pause Timer"}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {srAnnouncement}
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">{children}</div>
      </div>

      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        directionsText={helpDirections}
      />

      {showReviewButton && reviewItems ? (
        <ReviewModal
          open={reviewOpen}
          items={reviewItems}
          onClose={() => setReviewOpen(false)}
          onJumpToItem={onJumpToItem}
        />
      ) : null}
    </div>
  );
}
