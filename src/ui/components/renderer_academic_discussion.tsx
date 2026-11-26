"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
 * Academic Discussion renderer displaying full-width directions, a flat institutional
 * forum board, and a spellcheck-disabled editor with Cut/Paste/Undo/Redo.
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

  useEffect(() => {
    if (!readOnly) {
      textareaRef.current?.focus();
    }
  }, [item.id, readOnly]);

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

  const toolbarBtnCls = [
    "inline-flex h-8 items-center justify-center rounded-[3px] border",
    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3",
    "text-xs font-medium text-[var(--text-primary)] hover:bg-slate-100",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700",
  ].join(" ");

  const textareaCls = [
    "flex-1 min-h-[240px] lg:min-h-0 w-full resize-none border-0",
    "bg-[var(--bg-surface)] p-5 text-[16px] leading-[1.5]",
    "text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]",
    "focus-visible:outline-none",
  ].join(" ");

  return (
    <section
      aria-label="Write for an Academic Discussion task"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-surface)]"
    >
      {/* Full-width directions banner */}
      <div
        className={[
          "shrink-0 border-b border-[var(--exam-panel-border)]",
          "bg-[var(--exam-subbar-bg)] px-6 py-2.5 text-[15px] leading-[1.5]",
          "text-[var(--text-primary)]",
        ].join(" ")}
      >
        Your professor is teaching a class on {item.course}. Write a post responding to the
        professor&apos;s question. In your response, you should: express and support your opinion;
        make a contribution to the discussion in your own words. An effective response will contain
        at least {item.min_words} words.
      </div>

      {/* 50/50 split pane */}
      <div
        className={[
          "grid flex-1 min-h-0 grid-cols-1 overflow-y-auto",
          "lg:grid-cols-2 lg:overflow-hidden",
        ].join(" ")}
      >
        {/* Left forum board */}
        <aside
          className={[
            "border-b border-[var(--exam-panel-border)] p-6",
            "lg:h-full lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-r",
          ].join(" ")}
        >
          {/* Professor post */}
          <article aria-label={`Professor ${item.professor.name} prompt`} className="pb-5">
            <div className="mb-3 flex items-center gap-3">
              <div
                aria-hidden="true"
                className={[
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                  "bg-[#1F3A5F] text-xs font-semibold text-white",
                ].join(" ")}
              >
                {getInitials(item.professor.name)}
              </div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {item.professor.name}
              </div>
            </div>
            <p className="text-[17px] leading-[1.6] text-[var(--text-primary)]">
              {item.professor.post}
            </p>
          </article>

          {/* 1px divider between professor prompt and student posts */}
          <div className="border-t border-[var(--exam-panel-border)] pt-5 space-y-5">
            {item.students.map((student, idx) => (
              <article
                key={`${student.name}-${idx}`}
                aria-label={`Student ${student.name} post`}
                className={idx > 0 ? "border-t border-[var(--exam-panel-border)] pt-5" : ""}
              >
                <div className="mb-2.5 flex items-center gap-3">
                  <div
                    aria-hidden="true"
                    className={[
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                      "bg-slate-700 text-xs font-semibold text-white",
                    ].join(" ")}
                  >
                    {getInitials(student.name)}
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    {student.name}
                  </div>
                </div>
                <p className="text-[16px] leading-[1.6] text-[var(--text-primary)]">
                  {student.post}
                </p>
              </article>
            ))}
          </div>
        </aside>

        {/* Right response editor */}
        <div className="flex flex-col h-full min-h-0 bg-[var(--bg-surface)]">
          <div
            role="toolbar"
            aria-label="Text editing actions"
            className={[
              "flex shrink-0 flex-wrap items-center justify-between gap-2 border-b",
              "border-[var(--exam-panel-border)] bg-[var(--exam-subbar-bg)] px-4 py-2",
            ].join(" ")}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCut}
                disabled={readOnly}
                className={toolbarBtnCls}
              >
                Cut
              </button>
              <button
                type="button"
                onClick={handlePaste}
                disabled={readOnly}
                className={toolbarBtnCls}
              >
                Paste
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                className={toolbarBtnCls}
              >
                Undo
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                className={toolbarBtnCls}
              >
                Redo
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
              {showWordCount && (
                <span className="text-[var(--text-primary)]">Word Count: {wordCount}</span>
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

          <div className="flex flex-1 min-h-0 flex-col overflow-y-auto">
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

          {mode === "practice" && (
            <div
              className={[
                "flex shrink-0 flex-wrap items-center justify-between gap-2 border-t",
                "border-[var(--exam-panel-border)] bg-[var(--exam-subbar-bg)]",
                "px-5 py-2 text-xs text-[var(--text-secondary)]",
              ].join(" ")}
            >
              <span>
                {meetsMinimum
                  ? `Minimum ${item.min_words} words reached.`
                  : `${item.min_words - wordCount} more words recommended.`}
              </span>
              <span aria-live="polite">{toolbarNotice}</span>
            </div>
          )}
          {mode === "mock" && (
            <div aria-live="polite" className="sr-only">
              {toolbarNotice}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
