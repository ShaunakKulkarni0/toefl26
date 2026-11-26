"use client";

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { parseCtwText, type CompleteTheWordsItem } from "@/core";

/** Props for the Complete the Words C-test paragraph renderer. */
export interface CompleteTheWordsRendererProps {
  item: CompleteTheWordsItem;
  value: string[];
  onChange: (next: string[]) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
}

/** Extract fixed-length letter array for a gap, treating non-letters as empty slots. */
function getGapChars(rawSuffix: string | undefined, length: number): string[] {
  const chars: string[] = [];
  for (let i = 0; i < length; i += 1) {
    const ch = rawSuffix?.[i];
    chars.push(ch && /^[a-zA-Z]$/.test(ch) ? ch : "");
  }
  return chars;
}

/** Serialize fixed-length gap letters back into a suffix string, trimming trailing blanks. */
function serializeGapChars(chars: readonly string[]): string {
  let lastFilled = -1;
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    if ((chars[i] ?? "").length > 0) {
      lastFilled = i;
      break;
    }
  }
  if (lastFilled === -1) {
    return "";
  }
  return chars
    .slice(0, lastFilled + 1)
    .map((ch) => (ch.length > 0 ? ch : " "))
    .join("");
}

/** Interactive C-test paragraph renderer with per-letter inline boxes and keyboard flow. */
export function CompleteTheWordsRenderer({
  item,
  value,
  onChange,
  readOnly = false,
  showFeedback = false,
}: CompleteTheWordsRendererProps) {
  const parsed = useMemo(() => parseCtwText(item.text), [item.text]);
  const totalGaps = parsed.gaps.length;

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const [focusedPos, setFocusedPos] = useState<{ gapIdx: number; charIdx: number } | null>(null);

  const registerInputRef = useCallback(
    (gapIdx: number, charIdx: number) => (el: HTMLInputElement | null) => {
      const key = `${gapIdx}:${charIdx}`;
      if (el) {
        inputRefs.current.set(key, el);
      } else {
        inputRefs.current.delete(key);
      }
    },
    [],
  );

  const focusBox = useCallback((gapIdx: number, charIdx: number) => {
    const target = inputRefs.current.get(`${gapIdx}:${charIdx}`);
    if (target) {
      target.focus();
      target.select();
    }
  }, []);

  const focusNext = useCallback(
    (gapIdx: number, charIdx: number) => {
      const currentGap = parsed.gaps[gapIdx];
      if (!currentGap) {
        return;
      }
      if (charIdx + 1 < currentGap.missingLength) {
        focusBox(gapIdx, charIdx + 1);
        return;
      }
      const nextGap = parsed.gaps[gapIdx + 1];
      if (nextGap && nextGap.missingLength > 0) {
        focusBox(gapIdx + 1, 0);
      }
    },
    [focusBox, parsed.gaps],
  );

  const focusPrevious = useCallback(
    (gapIdx: number, charIdx: number) => {
      if (charIdx > 0) {
        focusBox(gapIdx, charIdx - 1);
        return;
      }
      const prevGap = parsed.gaps[gapIdx - 1];
      if (prevGap && prevGap.missingLength > 0) {
        focusBox(gapIdx - 1, prevGap.missingLength - 1);
      }
    },
    [focusBox, parsed.gaps],
  );

  const updateGapChars = useCallback(
    (gapIdx: number, nextChars: readonly string[]) => {
      const nextValue = Array.from({ length: totalGaps }, (_, idx) => value[idx] ?? "");
      nextValue[gapIdx] = serializeGapChars(nextChars);
      onChange(nextValue);
    },
    [onChange, totalGaps, value],
  );

  const handleKeyDown = useCallback(
    (
      e: KeyboardEvent<HTMLInputElement>,
      gapIdx: number,
      charIdx: number,
      missingLength: number,
    ) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        focusPrevious(gapIdx, charIdx);
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        focusNext(gapIdx, charIdx);
        return;
      }

      if (readOnly) {
        return;
      }

      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        const chars = getGapChars(value[gapIdx], missingLength);
        chars[charIdx] = e.key;
        updateGapChars(gapIdx, chars);
        focusNext(gapIdx, charIdx);
        return;
      }

      if (e.key === "Backspace") {
        e.preventDefault();
        const chars = getGapChars(value[gapIdx], missingLength);
        const currentChar = chars[charIdx] ?? "";
        if (currentChar.length > 0) {
          chars[charIdx] = "";
          updateGapChars(gapIdx, chars);
        } else {
          focusPrevious(gapIdx, charIdx);
        }
      }
    },
    [focusNext, focusPrevious, readOnly, updateGapChars, value],
  );

  const handleInputChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>, gapIdx: number, charIdx: number, missingLength: number) => {
      if (readOnly) {
        return;
      }
      const raw = e.target.value;
      const chars = getGapChars(value[gapIdx], missingLength);

      if (raw.length === 0) {
        chars[charIdx] = "";
        updateGapChars(gapIdx, chars);
        return;
      }

      const letters = raw.replace(/[^a-zA-Z]/g, "");
      if (letters.length === 0) {
        return;
      }

      if (letters.length === 1) {
        chars[charIdx] = letters;
        updateGapChars(gapIdx, chars);
        focusNext(gapIdx, charIdx);
        return;
      }

      // Support paste or multi-char mobile composition across remaining boxes in this gap.
      let writePos = charIdx;
      for (const ch of letters) {
        if (writePos >= missingLength) {
          break;
        }
        chars[writePos] = ch;
        writePos += 1;
      }
      updateGapChars(gapIdx, chars);
      const lastWritten = Math.min(writePos - 1, missingLength - 1);
      focusNext(gapIdx, lastWritten);
    },
    [focusNext, readOnly, updateGapChars, value],
  );

  const gapEvaluations = useMemo(() => {
    if (!showFeedback) {
      return [];
    }
    return parsed.gaps.map((gap) => {
      const suffix = (value[gap.index] ?? "").trim();
      const reconstructed = (gap.visible + suffix).toLowerCase();
      const isCorrect = gap.acceptedAnswers.some(
        (accepted) => accepted.toLowerCase() === reconstructed,
      );
      return isCorrect;
    });
  }, [parsed.gaps, showFeedback, value]);

  const correctCount = gapEvaluations.filter(Boolean).length;

  return (
    <section
      aria-label="Complete the Words task"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Complete the Words
          </p>
          {item.title ? (
            <h2 className="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
              {item.title}
            </h2>
          ) : null}
        </div>
        {showFeedback ? (
          <div
            role="status"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-slate-50 px-3 py-1 text-xs font-semibold text-[var(--text-primary)] dark:bg-slate-800/70"
          >
            <span>
              Score: {correctCount} / {totalGaps}
            </span>
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            Fill in the missing letters ({totalGaps} gaps). Use Tab to move between gaps.
          </p>
        )}
      </div>

      <div className="text-base leading-[2.35] text-[var(--text-primary)] sm:text-[1.0625rem]">
        {parsed.segments.map((segment, segIdx) => {
          if (segment.kind === "text") {
            return <span key={`text-${segIdx}`}>{segment.text}</span>;
          }

          const chars = getGapChars(value[segment.index], segment.missingLength);
          const isCorrect = showFeedback ? (gapEvaluations[segment.index] ?? false) : null;
          const groupLabel =
            `gap ${segment.index + 1} of ${totalGaps}, ` +
            `${segment.missingLength} letters missing`;

          const boxToneClass =
            isCorrect === true
              ? "border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-100"
              : isCorrect === false
                ? "border-rose-600 bg-rose-50 text-rose-950 dark:border-rose-400 dark:bg-rose-950/40 dark:text-rose-100"
                : "border-slate-400 bg-[var(--bg-surface)] text-[var(--text-primary)] dark:border-slate-600";

          return (
            <span
              key={`gap-${segment.index}`}
              role="group"
              aria-label={groupLabel}
              className="mx-0.5 inline-flex flex-wrap items-baseline gap-1 align-baseline"
            >
              <span className="inline-flex flex-nowrap items-baseline">
                <span className="font-medium tracking-wide text-[var(--text-primary)]">
                  {segment.visible}
                </span>
                <span className="ml-0.5 inline-flex flex-nowrap items-center gap-0.5">
                  {chars.map((char, charIdx) => {
                    const isFocusedGap = focusedPos?.gapIdx === segment.index;
                    const isTabStop = isFocusedGap
                      ? focusedPos.charIdx === charIdx
                      : charIdx === 0;
                    const inputLabel =
                      `gap ${segment.index + 1} of ${totalGaps}, ` +
                      `letter ${charIdx + 1} of ${segment.missingLength}`;

                    return (
                      <input
                        key={charIdx}
                        ref={registerInputRef(segment.index, charIdx)}
                        type="text"
                        inputMode="text"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        readOnly={readOnly}
                        tabIndex={isTabStop ? 0 : -1}
                        aria-label={inputLabel}
                        value={char}
                        onFocus={(e) => {
                          setFocusedPos({ gapIdx: segment.index, charIdx });
                          e.currentTarget.select();
                        }}
                        onBlur={() => {
                          setFocusedPos((prev) =>
                            prev && prev.gapIdx === segment.index && prev.charIdx === charIdx
                              ? null
                              : prev,
                          );
                        }}
                        onKeyDown={(e) =>
                          handleKeyDown(e, segment.index, charIdx, segment.missingLength)
                        }
                        onChange={(e) =>
                          handleInputChange(e, segment.index, charIdx, segment.missingLength)
                        }
                        className={`h-8 w-6 rounded border text-center font-mono text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] motion-reduce:transition-none sm:w-7 ${boxToneClass}`}
                      />
                    );
                  })}
                </span>
              </span>

              {showFeedback ? (
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium leading-tight ${
                    isCorrect
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                      : "bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200"
                  }`}
                >
                  {isCorrect ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Correct</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Expected: {segment.word}</span>
                    </>
                  )}
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
    </section>
  );
}
