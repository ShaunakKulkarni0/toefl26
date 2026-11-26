"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ClipboardPaste, Redo2, Scissors, Undo2 } from "lucide-react";
import type { AcademicDiscussionItem } from "@/core";

/** Props for the Write for an Academic Discussion task renderer. */
export interface AcademicDiscussionRendererProps {
  item: AcademicDiscussionItem;
  value: string;
  onChange: (next: string) => void;
  mode: "mock" | "practice";
  readOnly?: boolean;
}

interface HistoryState {
  stack: string[];
  index: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  const first = parts[0]?.charAt(0) ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? "") : "";
  return (first + second).toUpperCase();
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

/**
 * Academic Discussion renderer displaying the course header, professor prompt, two
 * contrasting student posts, and a spellcheck-disabled editor with Cut/Paste/Undo/Redo.
 */
export function AcademicDiscussionRenderer({
  item,
  value,
  onChange,
  mode,
  readOnly = false,
}: AcademicDiscussionRendererProps) {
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
  const meetsMinimum = wordCount >= item.min_words;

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

  const threadPanelCls = [
    "space-y-4 rounded-xl border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] p-5 shadow-sm lg:col-span-6",
  ].join(" ");
  const composerCls = [
    "flex flex-col rounded-xl border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] shadow-sm lg:col-span-6",
  ].join(" ");
  const toolbarBtnCls = [
    "inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]",
    "hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50",
    "dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2",
    "focus-visible:ring-blue-600 focus-visible:ring-offset-1",
  ].join(" ");
  const textareaCls = [
    "h-full min-h-72 w-full resize-y rounded-lg border border-[var(--border-subtle)]",
    "bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)]",
    "placeholder:text-[var(--text-secondary)] focus-visible:outline-none",
    "focus-visible:ring-2 focus-visible:ring-blue-600",
  ].join(" ");

  return (
    <section
      aria-label="Write for an Academic Discussion task"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      {/* Discussion thread panel */}
      <aside className={threadPanelCls}>
        <div className="border-b border-[var(--border-subtle)] pb-3">
          <p
            className={[
              "text-xs font-semibold uppercase tracking-wide",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            Course Discussion
          </p>
          <h2 className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
            {item.course}
          </h2>
        </div>

        {/* Professor prompt */}
        <article
          aria-label={`Professor ${item.professor.name} prompt`}
          className={[
            "rounded-lg border border-blue-200 bg-blue-50/60 p-4",
            "dark:border-blue-900 dark:bg-blue-950/30",
          ].join(" ")}
        >
          <div className="mb-2 flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className={[
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                "bg-blue-700 text-xs font-semibold text-white dark:bg-blue-600",
              ].join(" ")}
            >
              {getInitials(item.professor.name)}
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {item.professor.name}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">Professor</div>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-[var(--text-primary)]">
            {item.professor.post}
          </p>
        </article>

        {/* Two classmate posts */}
        <div className="space-y-3">
          {item.students.map((student, idx) => (
            <article
              key={`${student.name}-${idx}`}
              aria-label={`Student ${student.name} post`}
              className={[
                "rounded-lg border border-[var(--border-subtle)]",
                "bg-[var(--bg-canvas)] p-3.5",
              ].join(" ")}
            >
              <div className="mb-1.5 flex items-center gap-2.5">
                <div
                  aria-hidden="true"
                  className={[
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                    "bg-slate-700 text-xs font-semibold text-white dark:bg-slate-600",
                  ].join(" ")}
                >
                  {getInitials(student.name)}
                </div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {student.name}
                </div>
              </div>
              <p className="text-sm leading-relaxed text-[var(--text-primary)]">{student.post}</p>
            </article>
          ))}
        </div>

        <p
          className={[
            "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
            "px-3.5 py-2.5 text-xs font-medium text-[var(--text-secondary)]",
          ].join(" ")}
        >
          Express and support your opinion, contribute in your own words, and write at least{" "}
          {item.min_words} words.
        </p>
      </aside>

      {/* Response composer */}
      <div className={composerCls}>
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

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            {showWordCount && (
              <span
                className={
                  meetsMinimum
                    ? "inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"
                    : "text-[var(--text-secondary)]"
                }
              >
                {meetsMinimum && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                Word count: {wordCount} / {item.min_words} min
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowWordCount((prev) => !prev)}
              className={toolbarBtnCls}
            >
              {showWordCount ? "Hide Word Count" : "Show Word Count"}
            </button>
          </div>
        </div>

        <div className="flex-1 p-4">
          <label htmlFor={`academic-discussion-editor-${item.id}`} className="sr-only">
            Academic discussion response
          </label>
          <textarea
            id={`academic-discussion-editor-${item.id}`}
            ref={textareaRef}
            value={value}
            onChange={(e) => commitEdit(e.target.value)}
            onKeyDown={handleEditorKeyDown}
            readOnly={readOnly}
            rows={14}
            placeholder="Write your discussion contribution here..."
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

        <div
          className={[
            "flex flex-wrap items-center justify-between gap-2 border-t",
            "border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]",
          ].join(" ")}
        >
          <span>
            {mode === "practice"
              ? meetsMinimum
                ? `Minimum ${item.min_words} words reached.`
                : `${item.min_words - wordCount} more words recommended.`
              : `Recommended minimum: ${item.min_words} words`}
          </span>
          <span aria-live="polite">{toolbarNotice}</span>
        </div>
      </div>
    </section>
  );
}
