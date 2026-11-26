"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  type BuildASentenceItem,
  createSeededRng,
  scoreBuildASentence,
  seededShuffle,
} from "@/core";

/** Props for the Build a Sentence task renderer. */
export interface BuildASentenceRendererProps {
  item: BuildASentenceItem;
  seed?: number;
  value: (string | null)[];
  onChange: (next: (string | null)[]) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
  showPaceHint?: boolean;
  mode?: "mock" | "practice";
  showDirections?: boolean;
}

interface BankToken {
  bankIndex: number;
  text: string;
}

type TemplatePart =
  { kind: "text"; text: string; key: string } | { kind: "slot"; slotIndex: number; key: string };

type DragPayload = { source: "bank"; bankIndex: number } | { source: "slot"; slotIndex: number };

const DRAG_MIME = "application/x-toefl-bas";
const PUNCTUATION_ONLY_RE = /^[.,!?;:]+$/;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  const first = parts[0]?.charAt(0) ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? "") : "";
  return (first + second).toUpperCase();
}

function capitalizeFirst(text: string): string {
  if (text.length === 0) {
    return text;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function parseTemplate(template: readonly string[]): {
  parts: TemplatePart[];
  slotCount: number;
} {
  const parts: TemplatePart[] = [];
  let slotIndex = 0;

  for (let i = 0; i < template.length; i += 1) {
    const token = template[i];
    if (token === undefined) {
      continue;
    }
    if (token === "_") {
      parts.push({ kind: "slot", slotIndex, key: `slot-${slotIndex}` });
      slotIndex += 1;
    } else {
      parts.push({ kind: "text", text: token, key: `text-${i}` });
    }
  }

  return { parts, slotCount: slotIndex };
}

function reconcileSlotToBank(
  current: readonly (number | null)[],
  value: readonly (string | null)[],
  bankTokens: readonly BankToken[],
  slotCount: number,
): (number | null)[] {
  const next: (number | null)[] = Array.from({ length: slotCount }, () => null);
  const usedBankIndices = new Set<number>();
  const bankByIndex = new Map<number, BankToken>();
  for (const token of bankTokens) {
    bankByIndex.set(token.bankIndex, token);
  }

  for (let s = 0; s < slotCount; s += 1) {
    const val = value[s] ?? null;
    const prevBankIdx = current[s] ?? null;
    if (val !== null && prevBankIdx !== null && !usedBankIndices.has(prevBankIdx)) {
      const token = bankByIndex.get(prevBankIdx);
      if (token && token.text.toLowerCase() === val.toLowerCase()) {
        next[s] = prevBankIdx;
        usedBankIndices.add(prevBankIdx);
      }
    }
  }

  for (let s = 0; s < slotCount; s += 1) {
    const val = value[s] ?? null;
    if (val === null || next[s] !== null) {
      continue;
    }
    const match = bankTokens.find(
      (token) =>
        !usedBankIndices.has(token.bankIndex) && token.text.toLowerCase() === val.toLowerCase(),
    );
    if (match) {
      next[s] = match.bankIndex;
      usedBankIndices.add(match.bankIndex);
    }
  }

  return next;
}

function buildCanonicalSentence(item: BuildASentenceItem): string {
  const capitalizeSlotZero = item.template[0] === "_";
  let slotIdx = 0;
  const tokens: string[] = [];

  for (const part of item.template) {
    if (part === "_") {
      const raw = item.answer[slotIdx] ?? "";
      tokens.push(slotIdx === 0 && capitalizeSlotZero ? capitalizeFirst(raw) : raw);
      slotIdx += 1;
    } else if (PUNCTUATION_ONLY_RE.test(part) && tokens.length > 0) {
      const last = tokens[tokens.length - 1] ?? "";
      tokens[tokens.length - 1] = `${last}${part}`;
    } else {
      tokens.push(part);
    }
  }

  return tokens.join(" ");
}

/**
 * Institutional Build a Sentence renderer supporting click, HTML5 drag-and-drop,
 * ghost-placeholder bank stability (`UI-UX.md` §5.1), and full keyboard navigation.
 */
export function BuildASentenceRenderer({
  item,
  seed = 1,
  value,
  onChange,
  readOnly = false,
  showFeedback = false,
  showPaceHint = false,
  mode = "practice",
  showDirections = true,
}: BuildASentenceRendererProps) {
  const { parts, slotCount } = useMemo(() => parseTemplate(item.template), [item.template]);
  const capitalizeSlotZero = item.template[0] === "_";
  const isMockMode = mode === "mock";

  const longestChunkChars = useMemo(
    () => Math.max(4, ...item.chunks.map((chunk) => chunk.length)),
    [item.chunks],
  );

  const bankTokens = useMemo<BankToken[]>(() => {
    const indexed = item.chunks.map((text, bankIndex) => ({ bankIndex, text }));
    return seededShuffle(indexed, createSeededRng(seed));
  }, [item.chunks, seed]);

  const bankByIndex = useMemo(() => {
    const map = new Map<number, BankToken>();
    for (const token of bankTokens) {
      map.set(token.bankIndex, token);
    }
    return map;
  }, [bankTokens]);

  const [slotToBank, setSlotToBank] = useState<(number | null)[]>(() =>
    reconcileSlotToBank([], value, bankTokens, slotCount),
  );
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [dragOverBank, setDragOverBank] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const slotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const bankRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    setSlotToBank((prev) => {
      const next = reconcileSlotToBank(prev, value, bankTokens, slotCount);
      const unchanged = prev.length === next.length && prev.every((val, idx) => val === next[idx]);
      return unchanged ? prev : next;
    });
  }, [value, bankTokens, slotCount]);

  const normalizedValue = useMemo<(string | null)[]>(
    () => Array.from({ length: slotCount }, (_, idx) => value[idx] ?? null),
    [slotCount, value],
  );

  const usedBankIndices = useMemo(() => {
    const set = new Set<number>();
    for (const idx of slotToBank) {
      if (idx !== null) {
        set.add(idx);
      }
    }
    return set;
  }, [slotToBank]);

  const hasPlacedChunks = normalizedValue.some((entry) => entry !== null);

  function commitMapping(nextMapping: (number | null)[], message: string) {
    setSlotToBank(nextMapping);
    const nextValue = nextMapping.map((bankIdx) =>
      bankIdx === null ? null : (bankByIndex.get(bankIdx)?.text ?? null),
    );
    onChange(nextValue);
    setAnnouncement(message);
  }

  function placeBankTokenInSlot(bankIndex: number, targetSlot?: number, moveFocusAfter = false) {
    if (readOnly) {
      return;
    }
    const token = bankByIndex.get(bankIndex);
    if (!token || usedBankIndices.has(bankIndex)) {
      return;
    }
    const slotIdx =
      targetSlot !== undefined ? targetSlot : normalizedValue.findIndex((entry) => entry === null);
    if (slotIdx < 0 || slotIdx >= slotCount) {
      setAnnouncement("All slots are filled. Remove a word from a slot first.");
      return;
    }
    const nextMapping = [...slotToBank];
    nextMapping[slotIdx] = bankIndex;
    commitMapping(nextMapping, `Placed "${token.text}" in slot ${slotIdx + 1}.`);

    if (moveFocusAfter) {
      requestAnimationFrame(() => {
        const nextBankBtn = bankRefs.current.find(
          (el): el is HTMLButtonElement => el !== null && el !== undefined,
        );
        if (nextBankBtn) {
          nextBankBtn.focus();
        } else {
          slotRefs.current[slotIdx]?.focus();
        }
      });
    }
  }

  function removeFromSlot(slotIdx: number) {
    if (readOnly) {
      return;
    }
    const currentText = normalizedValue[slotIdx];
    if (currentText === null || currentText === undefined) {
      return;
    }
    const nextMapping = [...slotToBank];
    nextMapping[slotIdx] = null;
    commitMapping(nextMapping, `Returned "${currentText}" to the word bank.`);
  }

  function moveOrSwapSlot(fromSlot: number, toSlot: number) {
    if (readOnly || fromSlot === toSlot) {
      return;
    }
    if (fromSlot < 0 || fromSlot >= slotCount || toSlot < 0 || toSlot >= slotCount) {
      return;
    }
    const nextMapping = [...slotToBank];
    const fromBank = nextMapping[fromSlot] ?? null;
    const toBank = nextMapping[toSlot] ?? null;
    if (fromBank === null) {
      return;
    }
    nextMapping[toSlot] = fromBank;
    nextMapping[fromSlot] = toBank;
    commitMapping(nextMapping, `Moved chunk from slot ${fromSlot + 1} to slot ${toSlot + 1}.`);
  }

  function handleReset() {
    if (readOnly || !hasPlacedChunks) {
      return;
    }
    commitMapping(
      Array.from({ length: slotCount }, () => null),
      "Cleared all placed chunks.",
    );
  }

  function moveArrowFocus(currentGroup: "slot" | "bank", currentIdx: number, delta: number) {
    const allSlots = slotRefs.current.slice(0, slotCount);
    const allBanks = bankRefs.current.slice(0, bankTokens.length);
    const currentEl = currentGroup === "slot" ? allSlots[currentIdx] : allBanks[currentIdx];
    const focusable = [...allSlots, ...allBanks].filter(
      (el): el is HTMLButtonElement => el !== null && el !== undefined,
    );
    if (focusable.length === 0) {
      return;
    }
    const currentPos = currentEl ? focusable.indexOf(currentEl) : -1;
    const nextPos =
      currentPos === -1
        ? delta > 0
          ? 0
          : focusable.length - 1
        : (currentPos + delta + focusable.length) % focusable.length;
    focusable[nextPos]?.focus();
  }

  function handleArrowKey(
    e: React.KeyboardEvent<HTMLButtonElement>,
    group: "slot" | "bank",
    idx: number,
  ) {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      moveArrowFocus(group, idx, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      moveArrowFocus(group, idx, -1);
    }
  }

  function parseDragPayload(e: React.DragEvent): DragPayload | null {
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<DragPayload>;
      if (parsed.source === "bank" && typeof parsed.bankIndex === "number") {
        return { source: "bank", bankIndex: parsed.bankIndex };
      }
      if (parsed.source === "slot" && typeof parsed.slotIndex === "number") {
        return { source: "slot", slotIndex: parsed.slotIndex };
      }
      return null;
    } catch {
      return null;
    }
  }

  const isCorrect = showFeedback ? scoreBuildASentence(item, normalizedValue) === 1 : false;
  const canonicalSentence = useMemo(() => buildCanonicalSentence(item), [item]);

  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 " +
    "focus-visible:ring-offset-1 motion-reduce:transition-none";
  const slotMinWidthStyle: React.CSSProperties = {
    minWidth: `max(64px, ${longestChunkChars + 2}ch)`,
  };

  return (
    <section
      aria-label="Build a Sentence task"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-surface)]"
    >
      {showDirections && (
        <div
          className={[
            "shrink-0 border-b border-[var(--exam-panel-border)]",
            "bg-[var(--exam-subbar-bg)] px-6 py-2.5 text-[15px] font-medium",
            "text-[var(--text-primary)]",
          ].join(" ")}
        >
          Make an appropriate sentence.
        </div>
      )}

      <div className="flex-1 min-h-0">
        <div className="mx-auto h-full max-w-[760px] overflow-y-auto px-6 py-6">
          {!isMockMode && (showPaceHint || !readOnly) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                {showPaceHint && (
                  <span
                    className={[
                      "inline-block rounded-[3px] border border-[var(--exam-panel-border)]",
                      "bg-[var(--exam-subbar-bg)] px-2.5 py-1 text-xs font-medium",
                      "text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    Target pace: 35s
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleReset}
                disabled={readOnly || !hasPlacedChunks}
                className={[
                  "inline-flex h-8 items-center rounded-[3px] border",
                  "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3",
                  "text-xs font-medium text-[var(--text-primary)]",
                  "hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50",
                  focusRingCls,
                ].join(" ")}
              >
                Reset
              </button>
            </div>
          )}

          {/* Stacked Speaker A / Speaker B rows */}
          <div className="space-y-5 border-b border-[var(--exam-panel-border)] pb-6">
            {/* Speaker A */}
            <div className="flex items-start gap-3.5">
              <div
                aria-hidden="true"
                className={[
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                  "bg-slate-700 text-xs font-semibold text-white",
                ].join(" ")}
              >
                {getInitials(item.speaker_a.name)}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="mb-1 text-xs font-semibold text-[var(--text-secondary)]">
                  {item.speaker_a.name}
                </div>
                <p className="text-[16px] leading-[1.6] text-[var(--text-primary)]">
                  {item.speaker_a.line}
                </p>
              </div>
            </div>

            {/* Speaker B */}
            <div className="flex items-start gap-3.5">
              <div
                aria-hidden="true"
                className={[
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                  "bg-[#1F3A5F] text-xs font-semibold text-white",
                ].join(" ")}
              >
                {getInitials(item.speaker_b.name)}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                  {item.speaker_b.name}
                </div>
                <div
                  role="group"
                  aria-label="Reply sentence slots"
                  className={[
                    "flex flex-wrap items-center gap-x-2 gap-y-2.5",
                    "text-[16px] leading-[1.6] text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  {parts.map((part) => {
                    if (part.kind === "text") {
                      const isPunct = PUNCTUATION_ONLY_RE.test(part.text);
                      return (
                        <span
                          key={part.key}
                          className={isPunct ? "-ml-1 font-medium" : "font-normal"}
                        >
                          {part.text}
                        </span>
                      );
                    }

                    const { slotIndex } = part;
                    const rawPlaced = normalizedValue[slotIndex] ?? null;
                    const displayPlaced =
                      rawPlaced !== null && slotIndex === 0 && capitalizeSlotZero
                        ? capitalizeFirst(rawPlaced)
                        : rawPlaced;
                    const isDragTarget = dragOverSlot === slotIndex;

                    return (
                      <button
                        key={part.key}
                        ref={(el) => {
                          slotRefs.current[slotIndex] = el;
                        }}
                        type="button"
                        draggable={!readOnly && rawPlaced !== null}
                        style={slotMinWidthStyle}
                        onClick={() => removeFromSlot(slotIndex)}
                        onKeyDown={(e) => {
                          handleArrowKey(e, "slot", slotIndex);
                          if (
                            (e.key === "Backspace" || e.key === "Delete") &&
                            rawPlaced !== null
                          ) {
                            e.preventDefault();
                            removeFromSlot(slotIndex);
                          }
                        }}
                        onDragStart={(e) => {
                          if (readOnly || rawPlaced === null) {
                            e.preventDefault();
                            return;
                          }
                          const payload: DragPayload = { source: "slot", slotIndex };
                          e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
                          e.dataTransfer.setData("text/plain", rawPlaced);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => {
                          if (readOnly) {
                            return;
                          }
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverSlot !== slotIndex) {
                            setDragOverSlot(slotIndex);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverSlot === slotIndex) {
                            setDragOverSlot(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverSlot(null);
                          if (readOnly) {
                            return;
                          }
                          const payload = parseDragPayload(e);
                          if (!payload) {
                            return;
                          }
                          if (payload.source === "bank") {
                            placeBankTokenInSlot(payload.bankIndex, slotIndex);
                          } else {
                            moveOrSwapSlot(payload.slotIndex, slotIndex);
                          }
                        }}
                        aria-label={
                          displayPlaced !== null
                            ? `Slot ${slotIndex + 1} of ${slotCount}, contains '${displayPlaced}'`
                            : `Slot ${slotIndex + 1} of ${slotCount}, empty`
                        }
                        className={[
                          "inline-flex min-h-[38px] min-w-[64px] items-center justify-center",
                          "rounded-[3px] px-3 py-1.5 text-[15px] font-medium",
                          "transition-colors",
                          focusRingCls,
                          displayPlaced !== null
                            ? [
                                "border border-[var(--exam-panel-border)] bg-white",
                                "text-[var(--text-primary)] hover:border-blue-600",
                                "dark:bg-[var(--bg-canvas)]",
                              ].join(" ")
                            : [
                                "border border-dashed border-slate-400 bg-transparent",
                                "text-transparent",
                              ].join(" "),
                          isDragTarget ? "ring-2 ring-blue-600 ring-offset-1" : "",
                          readOnly ? "cursor-default" : "cursor-pointer",
                        ].join(" ")}
                      >
                        {displayPlaced ?? "\u00A0"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Chunk Bank Tray with non-reflowing ghost placeholders */}
          <div className="mt-6">
            <div
              role="group"
              aria-label="Available word chunks"
              onDragOver={(e) => {
                if (readOnly) {
                  return;
                }
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (!dragOverBank) {
                  setDragOverBank(true);
                }
              }}
              onDragLeave={() => setDragOverBank(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverBank(false);
                if (readOnly) {
                  return;
                }
                const payload = parseDragPayload(e);
                if (payload && payload.source === "slot") {
                  removeFromSlot(payload.slotIndex);
                }
              }}
              className={[
                "flex flex-wrap gap-2.5 rounded-[3px] border",
                "border-[var(--exam-panel-border)] bg-[var(--exam-subbar-bg)] p-4",
                "transition-colors motion-reduce:transition-none",
                dragOverBank ? "border-blue-600" : "",
              ].join(" ")}
            >
              {bankTokens.map((token, idx) => {
                const isUsed = usedBankIndices.has(token.bankIndex);
                if (isUsed) {
                  bankRefs.current[idx] = null;
                  return (
                    <div
                      key={token.bankIndex}
                      aria-hidden="true"
                      className={[
                        "select-none rounded-[3px] border border-dashed",
                        "border-[var(--exam-panel-border)] bg-transparent",
                        "px-3 py-2 text-[15px] font-medium",
                      ].join(" ")}
                    >
                      <span className="invisible">{token.text}</span>
                    </div>
                  );
                }

                return (
                  <button
                    key={token.bankIndex}
                    ref={(el) => {
                      bankRefs.current[idx] = el;
                    }}
                    type="button"
                    disabled={readOnly}
                    draggable={!readOnly}
                    onClick={(e) => {
                      if (!readOnly) {
                        placeBankTokenInSlot(token.bankIndex, undefined, e.detail === 0);
                      }
                    }}
                    onKeyDown={(e) => {
                      handleArrowKey(e, "bank", idx);
                    }}
                    onDragStart={(e) => {
                      if (readOnly) {
                        e.preventDefault();
                        return;
                      }
                      const payload: DragPayload = {
                        source: "bank",
                        bankIndex: token.bankIndex,
                      };
                      e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
                      e.dataTransfer.setData("text/plain", token.text);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    aria-label={`Place "${token.text}"`}
                    className={[
                      "rounded-[3px] border border-[var(--exam-panel-border)] bg-white",
                      "px-3 py-2 text-[15px] font-medium text-[var(--text-primary)]",
                      "transition-colors hover:border-blue-600",
                      "disabled:cursor-not-allowed disabled:opacity-60",
                      "dark:bg-[var(--bg-surface)]",
                      readOnly ? "cursor-default" : "cursor-pointer",
                      focusRingCls,
                    ].join(" ")}
                  >
                    {token.text}
                  </button>
                );
              })}
            </div>
          </div>

          <div aria-live="polite" className="sr-only">
            {announcement}
          </div>

          {/* Practice mode feedback (§7.4) */}
          {!isMockMode && showFeedback && (
            <div
              role="status"
              className={[
                "mt-5 rounded-[3px] border p-4 text-sm",
                isCorrect
                  ? "border-emerald-400 bg-emerald-50 text-emerald-950"
                  : "border-rose-400 bg-rose-50 text-rose-950",
              ].join(" ")}
            >
              <div className="mb-2 font-semibold">{isCorrect ? "Correct" : "Incorrect"}</div>
              <p className="mb-1.5 text-[15px] leading-[1.6]">
                <span className="font-medium">Your sentence: </span>
                {parts.map((part, idx) => {
                  const needsSpace =
                    idx > 0 && !(part.kind === "text" && PUNCTUATION_ONLY_RE.test(part.text));
                  if (part.kind === "text") {
                    return (
                      <React.Fragment key={part.key}>
                        {needsSpace ? " " : ""}
                        <span>{part.text}</span>
                      </React.Fragment>
                    );
                  }
                  const rawPlaced = normalizedValue[part.slotIndex] ?? null;
                  const displayPlaced =
                    rawPlaced !== null && part.slotIndex === 0 && capitalizeSlotZero
                      ? capitalizeFirst(rawPlaced)
                      : rawPlaced;
                  const expected = item.answer[part.slotIndex] ?? "";
                  const isMisplaced =
                    rawPlaced === null || rawPlaced.toLowerCase() !== expected.toLowerCase();
                  return (
                    <React.Fragment key={part.key}>
                      {needsSpace ? " " : ""}
                      <span
                        className={
                          isMisplaced
                            ? "underline decoration-rose-600 decoration-2 " +
                              "underline-offset-4 font-semibold"
                            : ""
                        }
                      >
                        {displayPlaced ?? "____"}
                      </span>
                    </React.Fragment>
                  );
                })}
              </p>
              <p className="mb-2 text-[15px] leading-[1.6]">
                <span className="font-medium">Correct sentence: </span>
                {canonicalSentence}
              </p>
              <p className="text-xs opacity-90">{item.explanation}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
