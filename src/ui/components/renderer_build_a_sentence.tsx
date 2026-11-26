"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, RotateCcw, XCircle } from "lucide-react";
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
 * Interactive chat-framed Build a Sentence renderer supporting click, HTML5 drag-and-drop,
 * and full keyboard navigation without requiring drag-and-drop.
 */
export function BuildASentenceRenderer({
  item,
  seed = 1,
  value,
  onChange,
  readOnly = false,
  showFeedback = false,
  showPaceHint = false,
}: BuildASentenceRendererProps) {
  const { parts, slotCount } = useMemo(() => parseTemplate(item.template), [item.template]);
  const capitalizeSlotZero = item.template[0] === "_";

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

  function placeBankTokenInSlot(bankIndex: number, targetSlot?: number) {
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
    const ordered: (HTMLButtonElement | null)[] = [
      ...slotRefs.current.slice(0, slotCount),
      ...bankRefs.current.slice(0, bankTokens.length),
    ];
    const flatIdx = currentGroup === "slot" ? currentIdx : slotCount + currentIdx;
    if (ordered.length === 0) {
      return;
    }
    const nextIdx = (flatIdx + delta + ordered.length) % ordered.length;
    ordered[nextIdx]?.focus();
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

  const cardCls =
    "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm";
  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 " +
    "focus-visible:ring-offset-2 motion-reduce:transition-none";
  const bubbleCls =
    "inline-block rounded-2xl rounded-tl-sm border border-[var(--border-subtle)] " +
    "bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] shadow-xs";

  return (
    <section aria-label="Build a Sentence task" className={cardCls}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-[var(--text-secondary)]">
          Arrange the chunks to complete the reply.
        </p>
        <div className="flex items-center gap-2">
          {showPaceHint && (
            <span
              className={[
                "rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5",
                "text-xs font-medium text-blue-800 dark:border-blue-800",
                "dark:bg-blue-950/60 dark:text-blue-200",
              ].join(" ")}
            >
              Target pace: 35s
            </span>
          )}
          <button
            type="button"
            onClick={handleReset}
            disabled={readOnly || !hasPlacedChunks}
            className={[
              "inline-flex items-center gap-1.5 rounded-lg border",
              "border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium",
              "text-[var(--text-primary)] transition-colors hover:bg-slate-100",
              "disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800",
              focusRingCls,
            ].join(" ")}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* Chat-style dialogue frame */}
      <div
        className={[
          "space-y-4 rounded-lg border border-[var(--border-subtle)]",
          "bg-[var(--bg-canvas)] p-4",
        ].join(" ")}
      >
        {/* Speaker A */}
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className={[
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
              "bg-slate-700 text-xs font-semibold text-white dark:bg-slate-600",
            ].join(" ")}
          >
            {getInitials(item.speaker_a.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-1 text-xs font-semibold text-[var(--text-secondary)]">
              {item.speaker_a.name}
            </div>
            <div className={bubbleCls}>{item.speaker_a.line}</div>
          </div>
        </div>

        {/* Speaker B reply template */}
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className={[
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
              "bg-blue-700 text-xs font-semibold text-white dark:bg-blue-600",
            ].join(" ")}
          >
            {getInitials(item.speaker_b.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-1 text-xs font-semibold text-[var(--text-secondary)]">
              {item.speaker_b.name}
            </div>
            <div
              role="group"
              aria-label="Reply sentence slots"
              className={[
                "flex flex-wrap items-center gap-x-2 gap-y-2 rounded-2xl rounded-tl-sm",
                "border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
                "px-4 py-3 text-sm text-[var(--text-primary)] shadow-xs",
              ].join(" ")}
            >
              {parts.map((part) => {
                if (part.kind === "text") {
                  const isPunct = PUNCTUATION_ONLY_RE.test(part.text);
                  return (
                    <span key={part.key} className={isPunct ? "-ml-1 font-medium" : "font-normal"}>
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
                    onClick={() => removeFromSlot(slotIndex)}
                    onKeyDown={(e) => {
                      handleArrowKey(e, "slot", slotIndex);
                      if ((e.key === "Backspace" || e.key === "Delete") && rawPlaced !== null) {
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
                        ? `Slot ${slotIndex + 1}: ${displayPlaced}. Activate to remove.`
                        : `Slot ${slotIndex + 1}: empty.`
                    }
                    className={[
                      "min-h-8 min-w-16 rounded-md px-3 py-1 text-sm font-medium",
                      "transition-colors",
                      focusRingCls,
                      displayPlaced !== null
                        ? [
                            "border border-blue-600 bg-blue-50 text-blue-900 hover:bg-blue-100",
                            "dark:border-blue-400 dark:bg-blue-950/70 dark:text-blue-100",
                            "dark:hover:bg-blue-900/70",
                          ].join(" ")
                        : [
                            "border border-dashed border-slate-400 bg-slate-50 text-slate-500",
                            "dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-400",
                          ].join(" "),
                      isDragTarget ? "ring-2 ring-blue-500 ring-offset-1" : "",
                      readOnly ? "cursor-default" : "cursor-pointer",
                    ].join(" ")}
                  >
                    {displayPlaced ?? "____"}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Word Bank */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <span
            className={[
              "text-xs font-semibold uppercase tracking-wide",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            Word Bank
          </span>
          <span className="text-xs text-[var(--text-secondary)]">
            Use click, drag-and-drop, or arrow keys + Enter/Space
          </span>
        </div>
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
            "flex flex-wrap gap-2 rounded-lg border border-[var(--border-subtle)] p-3",
            "transition-colors motion-reduce:transition-none",
            dragOverBank ? "border-blue-500 bg-blue-50/40 dark:bg-blue-950/30" : "",
          ].join(" ")}
        >
          {bankTokens.map((token, idx) => {
            const isUsed = usedBankIndices.has(token.bankIndex);
            const isDisabled = readOnly || isUsed;
            return (
              <button
                key={token.bankIndex}
                ref={(el) => {
                  bankRefs.current[idx] = el;
                }}
                type="button"
                aria-disabled={isDisabled}
                draggable={!isDisabled}
                onClick={() => {
                  if (!isDisabled) {
                    placeBankTokenInSlot(token.bankIndex);
                  }
                }}
                onKeyDown={(e) => {
                  handleArrowKey(e, "bank", idx);
                  if ((e.key === "Enter" || e.key === " ") && isDisabled) {
                    e.preventDefault();
                  }
                }}
                onDragStart={(e) => {
                  if (isDisabled) {
                    e.preventDefault();
                    return;
                  }
                  const payload: DragPayload = { source: "bank", bankIndex: token.bankIndex };
                  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
                  e.dataTransfer.setData("text/plain", token.text);
                  e.dataTransfer.effectAllowed = "move";
                }}
                aria-label={isUsed ? `${token.text} (already placed)` : `Place "${token.text}"`}
                className={[
                  "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
                  focusRingCls,
                  isUsed
                    ? [
                        "cursor-not-allowed border-dashed border-slate-300 bg-slate-100",
                        "text-slate-400 line-through dark:border-slate-700",
                        "dark:bg-slate-800/50 dark:text-slate-500",
                      ].join(" ")
                    : [
                        "cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-surface)]",
                        "text-[var(--text-primary)] shadow-xs hover:border-blue-500",
                        "hover:bg-blue-50 dark:hover:bg-blue-950/50",
                      ].join(" "),
                ].join(" ")}
              >
                {token.text}
              </button>
            );
          })}
        </div>
      </div>

      {/* Screen-reader live status */}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Practice feedback */}
      {showFeedback && (
        <div
          role="status"
          className={[
            "mt-4 rounded-lg border p-4 text-sm",
            isCorrect
              ? [
                  "border-emerald-300 bg-emerald-50 text-emerald-950",
                  "dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100",
                ].join(" ")
              : [
                  "border-rose-300 bg-rose-50 text-rose-950",
                  "dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100",
                ].join(" "),
          ].join(" ")}
        >
          <div className="mb-1.5 flex items-center gap-2 font-semibold">
            {isCorrect ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Correct</span>
              </>
            ) : (
              <>
                <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <span>Incorrect</span>
              </>
            )}
          </div>
          <p className="mb-1">
            <span className="font-medium">Canonical sentence:</span> {canonicalSentence}
          </p>
          <p className="text-xs opacity-90">{item.explanation}</p>
        </div>
      )}
    </section>
  );
}
