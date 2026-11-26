"use client";

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { parseCtwText, type CompleteTheWordsItem } from "@/core";
import { EXAM_LAYOUT_CONFIG } from "@/ui/exam/layout_config";

/** Props for the Complete the Words C-test paragraph renderer. */
export interface CompleteTheWordsRendererProps {
  item: CompleteTheWordsItem;
  value: string[];
  onChange: (next: string[]) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
  mode?: "mock" | "practice";
  showDirections?: boolean;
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

/** Format user-reconstructed word with underscores for unfilled positions. */
function formatReconstructedWord(visible: string, chars: readonly string[]): string {
  const suffix = chars.map((ch) => (ch.length > 0 ? ch : "_")).join("");
  return `${visible}${suffix}`;
}

/** Interactive C-test paragraph renderer with per-letter inline boxes and keyboard flow. */
export function CompleteTheWordsRenderer({
  item,
  value,
  onChange,
  readOnly = false,
  showFeedback = false,
  mode = "practice",
  showDirections = true,
}: CompleteTheWordsRendererProps) {
  const parsed = useMemo(() => parseCtwText(item.text), [item.text]);
  const totalGaps = parsed.gaps.length;
  const effectiveFeedback = mode !== "mock" && showFeedback;
  const gapStyle = EXAM_LAYOUT_CONFIG.ctwGapStyle;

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

  const handleGapClick = useCallback(
    (e: MouseEvent<HTMLSpanElement>, gapIdx: number, missingLength: number) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === "INPUT") {
        return;
      }
      const chars = getGapChars(value[gapIdx], missingLength);
      const firstEmpty = chars.findIndex((ch) => ch.length === 0);
      focusBox(gapIdx, firstEmpty !== -1 ? firstEmpty : 0);
    },
    [focusBox, value],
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
          return;
        }
        if (charIdx > 0) {
          chars[charIdx - 1] = "";
          updateGapChars(gapIdx, chars);
          focusBox(gapIdx, charIdx - 1);
          return;
        }
        const prevGap = parsed.gaps[gapIdx - 1];
        if (prevGap && prevGap.missingLength > 0) {
          const prevChars = getGapChars(value[gapIdx - 1], prevGap.missingLength);
          prevChars[prevGap.missingLength - 1] = "";
          updateGapChars(gapIdx - 1, prevChars);
          focusBox(gapIdx - 1, prevGap.missingLength - 1);
        }
      }
    },
    [focusBox, focusNext, focusPrevious, parsed.gaps, readOnly, updateGapChars, value],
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
    if (!effectiveFeedback) {
      return [];
    }
    return parsed.gaps.map((gap) => {
      const suffix = (value[gap.index] ?? "").trim();
      const reconstructed = (gap.visible + suffix).toLowerCase();
      return gap.acceptedAnswers.some((accepted) => accepted.toLowerCase() === reconstructed);
    });
  }, [effectiveFeedback, parsed.gaps, value]);

  const correctCount = gapEvaluations.filter(Boolean).length;

  return (
    <section
      aria-label="Complete the Words task"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-surface)] text-[var(--text-primary)]"
    >
      {showDirections !== false ? (
        <div
          className={
            "shrink-0 border-b border-[var(--exam-panel-border,var(--border-subtle))] " +
            "px-6 py-3 text-[15px] text-[var(--exam-text-muted,var(--text-secondary))]"
          }
        >
          Fill in the missing letters in the paragraph.
        </div>
      ) : null}

      <div className="mx-auto h-full w-full max-w-[760px] overflow-y-auto px-6 py-6">
        {item.title ? (
          <h2 className="mb-4 text-lg font-bold text-[var(--text-primary)]">{item.title}</h2>
        ) : null}

        <div className="text-[18px] leading-[2.0] text-[var(--text-primary)]">
          {parsed.segments.map((segment, segIdx) => {
            if (segment.kind === "text") {
              return <span key={`text-${segIdx}`}>{segment.text}</span>;
            }

            const chars = getGapChars(value[segment.index], segment.missingLength);
            const isCorrect = effectiveFeedback ? (gapEvaluations[segment.index] ?? false) : null;
            const isFocusedGap = focusedPos?.gapIdx === segment.index;

            const groupLabel =
              `Gap ${segment.index + 1}: starts with '${segment.visible}', ` +
              `${segment.missingLength} letters missing`;

            const baseGapStyle =
              gapStyle === "underscores"
                ? "border-0 border-b-2 bg-transparent rounded-none"
                : "border border-[var(--exam-panel-border,var(--border-subtle))] " +
                  "border-b-2 rounded-[2px] bg-[var(--bg-surface)]";

            const toneClass =
              isCorrect === true
                ? "border-[#1E7B34] border-b-[#1E7B34] bg-[#1E7B34]/5 text-[#1E7B34]"
                : isCorrect === false
                  ? "border-[#B3261E] border-b-[#B3261E] bg-[#B3261E]/5 text-[#B3261E]"
                  : "border-b-[var(--text-primary)] text-[var(--text-primary)]";

            return (
              <span
                key={`gap-${segment.index}`}
                role="group"
                aria-label={groupLabel}
                onClick={(e) => handleGapClick(e, segment.index, segment.missingLength)}
                className={
                  "mx-0.5 inline-flex cursor-text items-baseline whitespace-nowrap " +
                  "border-b pb-0.5 transition-colors " +
                  (isFocusedGap
                    ? "border-b-[var(--exam-accent,var(--accent))]/70"
                    : "border-b-transparent")
                }
              >
                <span
                  className={
                    isCorrect === false
                      ? "font-medium text-[#B3261E]"
                      : "font-medium text-[var(--text-primary)]"
                  }
                >
                  {segment.visible}
                </span>
                <span className="ml-0.5 inline-flex flex-nowrap items-center gap-[2px]">
                  {chars.map((char, charIdx) => {
                    const isFocusedBox = isFocusedGap && focusedPos?.charIdx === charIdx;
                    const isTabStop = isFocusedGap
                      ? focusedPos.charIdx === charIdx
                      : charIdx === 0;
                    const inputLabel =
                      `Gap ${segment.index + 1} of ${totalGaps}, ` +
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
                        className={
                          "h-[1.35em] w-[0.9em] p-0 text-center font-mono text-[0.95em] " +
                          "font-medium leading-none " +
                          `${baseGapStyle} ${toneClass} ` +
                          (isFocusedBox
                            ? "outline-2 outline-offset-0 " +
                              "outline-[var(--exam-accent,var(--accent))]"
                            : "outline-none focus:outline-2 focus:outline-offset-0 " +
                              "focus:outline-[var(--exam-accent,var(--accent))]")
                        }
                      />
                    );
                  })}
                </span>
              </span>
            );
          })}
        </div>

        {effectiveFeedback ? (
          <div
            role="status"
            className={
              "mt-6 rounded-[4px] border " +
              "border-[var(--exam-panel-border,var(--border-subtle))] " +
              "bg-slate-50 p-4 dark:bg-slate-900/50"
            }
          >
            <div
              className={
                "mb-3 flex items-center justify-between border-b " +
                "border-[var(--exam-panel-border,var(--border-subtle))] pb-2"
              }
            >
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Review Corrections
              </span>
              <span
                className={
                  "text-xs font-semibold " + "text-[var(--exam-text-muted,var(--text-secondary))]"
                }
              >
                Score: {correctCount} / {totalGaps}
              </span>
            </div>

            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {parsed.gaps.map((gap) => {
                const isCorrect = gapEvaluations[gap.index] ?? false;
                const chars = getGapChars(value[gap.index], gap.missingLength);
                const reconstructed = formatReconstructedWord(gap.visible, chars);

                return (
                  <li
                    key={gap.index}
                    className={
                      "flex items-center justify-between gap-2 rounded-[4px] border px-3 " +
                      "py-1.5 text-xs " +
                      (isCorrect
                        ? "border-[#1E7B34]/40 bg-[#1E7B34]/5"
                        : "border-[#B3261E]/40 bg-[#B3261E]/5")
                    }
                  >
                    <span
                      className={
                        "font-semibold " + "text-[var(--exam-text-muted,var(--text-secondary))]"
                      }
                    >
                      Gap {gap.index + 1}
                    </span>
                    {isCorrect ? (
                      <span className="font-mono font-semibold text-[#1E7B34]">{gap.word}</span>
                    ) : (
                      <span className="flex items-center gap-2 font-mono">
                        <span className="text-[#B3261E] line-through">{reconstructed}</span>
                        <span className="font-semibold text-[#1E7B34]">{gap.word}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
