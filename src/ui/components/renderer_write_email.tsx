"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardPaste, Redo2, Scissors, Undo2 } from "lucide-react";
import type { WriteEmailItem } from "@/core";

/** Props for the Write an Email task renderer. */
export interface WriteEmailRendererProps {
  item: WriteEmailItem;
  value: string;
  onChange: (next: string) => void;
  mode: "mock" | "practice";
  readOnly?: boolean;
}

interface HistoryState {
  stack: string[];
  index: number;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

function countSentences(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed
    .split(/[.!?]+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0).length;
}

/**
 * Split-pane Write an Email renderer with Cut/Paste/Undo/Redo toolbar, disabled browser
 * writing assistance, and mode-aware word/sentence counters.
 */
export function WriteEmailRenderer({
  item,
  value,
  onChange,
  mode,
  readOnly = false,
}: WriteEmailRendererProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const internalClipboardRef = useRef<string>("");
  const lastItemIdRef = useRef<string>(item.id);

  const [history, setHistory] = useState<HistoryState>(() => ({
    stack: [value],
    index: 0,
  }));
  const [toolbarNotice, setToolbarNotice] = useState("");
  const [showWordCount, setShowWordCount] = useState(true);

  useEffect(() => {
    if (lastItemIdRef.current !== item.id) {
      lastItemIdRef.current = item.id;
      setHistory({ stack: [value], index: 0 });
      setToolbarNotice("");
      return;
    }
    setHistory((prev) => {
      if (prev.stack[prev.index] === value) {
        return prev;
      }
      const sliced = prev.stack.slice(0, prev.index + 1);
      return { stack: [...sliced, value], index: sliced.length };
    });
  }, [item.id, value]);

  const canUndo = !readOnly && history.index > 0;
  const canRedo = !readOnly && history.index < history.stack.length - 1;

  const wordCount = useMemo(() => countWords(value), [value]);
  const sentenceCount = useMemo(() => countSentences(value), [value]);

  function commitEdit(nextValue: string, caretPos?: number) {
    setHistory((prev) => {
      if (prev.stack[prev.index] === nextValue) {
        return prev;
      }
      const nextStack = [...prev.stack.slice(0, prev.index + 1), nextValue];
      return { stack: nextStack, index: nextStack.length - 1 };
    });
    onChange(nextValue);

    if (caretPos !== undefined) {
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(caretPos, caretPos);
        }
      });
    }
  }

  function handleUndo() {
    if (!canUndo) {
      return;
    }
    const nextIndex = history.index - 1;
    const prevValue = history.stack[nextIndex];
    if (prevValue === undefined) {
      return;
    }
    setHistory((prev) => ({ ...prev, index: nextIndex }));
    onChange(prevValue);
    setToolbarNotice("Undid last change.");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleRedo() {
    if (!canRedo) {
      return;
    }
    const nextIndex = history.index + 1;
    const nextValue = history.stack[nextIndex];
    if (nextValue === undefined) {
      return;
    }
    setHistory((prev) => ({ ...prev, index: nextIndex }));
    onChange(nextValue);
    setToolbarNotice("Redid change.");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  async function handleCut() {
    if (readOnly) {
      return;
    }
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    if (start === end) {
      setToolbarNotice("Select text first to cut.");
      el.focus();
      return;
    }
    const selected = value.slice(start, end);
    internalClipboardRef.current = selected;
    try {
      await navigator.clipboard?.writeText?.(selected);
    } catch {
      // Fallback internal clipboard already holds the cut text.
    }
    const nextValue = value.slice(0, start) + value.slice(end);
    commitEdit(nextValue, start);
    setToolbarNotice("Cut selected text.");
  }

  async function handlePaste() {
    if (readOnly) {
      return;
    }
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;

    let pasted = "";
    try {
      if (navigator.clipboard?.readText) {
        pasted = await navigator.clipboard.readText();
      }
    } catch {
      pasted = "";
    }
    if (!pasted) {
      pasted = internalClipboardRef.current;
    }
    if (!pasted) {
      setToolbarNotice("Clipboard is empty or blocked; use Ctrl/Cmd+V.");
      el.focus();
      return;
    }

    const nextValue = value.slice(0, start) + pasted + value.slice(end);
    commitEdit(nextValue, start + pasted.length);
    setToolbarNotice("Pasted text.");
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (readOnly) {
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) {
      return;
    }
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) {
      e.preventDefault();
      handleUndo();
    } else if ((key === "z" && e.shiftKey) || key === "y") {
      e.preventDefault();
      handleRedo();
    }
  }

  const panelCls =
    "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm " +
    "lg:col-span-5";
  const composerCls =
    "flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] " +
    "shadow-sm lg:col-span-7";
  const toolbarBtnCls = [
    "inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]",
    "hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50",
    "dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2",
    "focus-visible:ring-blue-600 focus-visible:ring-offset-1",
  ].join(" ");
  const textareaCls = [
    "h-full min-h-64 w-full resize-y rounded-lg border border-[var(--border-subtle)]",
    "bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)]",
    "placeholder:text-[var(--text-secondary)] focus-visible:outline-none",
    "focus-visible:ring-2 focus-visible:ring-blue-600",
  ].join(" ");

  return (
    <section aria-label="Write an Email task" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Prompt panel */}
      <aside className={panelCls}>
        <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">Email Prompt</h2>
        <p className="mb-4 text-sm leading-relaxed text-[var(--text-primary)]">{item.situation}</p>
        <p className="mb-2 text-sm font-medium text-[var(--text-primary)]">
          Write an email to {item.recipient}. In your email, do the following:
        </p>
        <ul className="mb-4 list-disc space-y-1.5 pl-5 text-sm text-[var(--text-primary)]">
          {item.goals.map((goal, idx) => (
            <li key={idx}>{goal}</li>
          ))}
        </ul>
        <p className="text-sm font-medium text-[var(--text-secondary)]">
          Write as much as you can and in complete sentences.
        </p>
      </aside>

      {/* Email composer */}
      <div className={composerCls}>
        {/* Read-only To / Subject headers */}
        <div className="space-y-2 border-b border-[var(--border-subtle)] px-5 py-4 text-sm">
          <div className="flex items-baseline gap-2">
            <span className="w-16 shrink-0 font-semibold text-[var(--text-secondary)]">To:</span>
            <span className="font-medium text-[var(--text-primary)]">{item.to}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="w-16 shrink-0 font-semibold text-[var(--text-secondary)]">
              Subject:
            </span>
            <span className="font-medium text-[var(--text-primary)]">{item.subject}</span>
          </div>
        </div>

        {/* Editing toolbar */}
        <div
          role="toolbar"
          aria-label="Text editing actions"
          className={[
            "flex flex-wrap items-center justify-between gap-2 border-b",
            "border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5",
          ].join(" ")}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCut}
              disabled={readOnly}
              className={toolbarBtnCls}
            >
              <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
              Cut
            </button>
            <button
              type="button"
              onClick={handlePaste}
              disabled={readOnly}
              className={toolbarBtnCls}
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              Paste
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              className={toolbarBtnCls}
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              className={toolbarBtnCls}
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              Redo
            </button>
          </div>

          <div
            className={[
              "flex flex-wrap items-center gap-3 text-xs font-medium",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            {showWordCount && <span>Word count: {wordCount}</span>}
            {mode === "practice" && <span>Sentences: {sentenceCount}</span>}
            <button
              type="button"
              onClick={() => setShowWordCount((prev) => !prev)}
              className={toolbarBtnCls}
            >
              {showWordCount ? "Hide Word Count" : "Show Word Count"}
            </button>
          </div>
        </div>

        {/* Plain-text textarea */}
        <div className="flex-1 p-4">
          <label htmlFor={`write-email-editor-${item.id}`} className="sr-only">
            Email response
          </label>
          <textarea
            id={`write-email-editor-${item.id}`}
            ref={textareaRef}
            value={value}
            onChange={(e) => commitEdit(e.target.value)}
            onKeyDown={handleEditorKeyDown}
            readOnly={readOnly}
            rows={12}
            placeholder="Write your email here..."
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            autoComplete="off"
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
            className={textareaCls}
          />
        </div>

        {/* Footer guidance & status */}
        <div
          className={[
            "flex flex-wrap items-center justify-between gap-2 border-t",
            "border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]",
          ].join(" ")}
        >
          {mode === "practice" ? (
            <span className="font-medium text-blue-700 dark:text-blue-300">
              Target: 120-150 words, 7-12 sentences
            </span>
          ) : (
            <span>Plain-text editor (spellcheck disabled)</span>
          )}
          <span aria-live="polite">{toolbarNotice}</span>
        </div>
      </div>
    </section>
  );
}
