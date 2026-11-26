"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";

/** Props for the accessible collapsible Strategy Tips disclosure widget. */
export interface StrategyTipsWidgetProps {
  title: string;
  markdown: string;
  defaultOpen?: boolean;
}

type MarkdownBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "paragraph"; text: string };

const INLINE_TOKEN_REGEX = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;

/** Parse inline bold, italic, and code spans into React nodes without HTML injection. */
function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let tokenIndex = 0;

  for (const match of text.matchAll(INLINE_TOKEN_REGEX)) {
    const start = match.index ?? 0;
    const token = match[0];

    if (start > cursor) {
      nodes.push(text.slice(cursor, start));
    }

    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={tokenIndex} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={tokenIndex} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={tokenIndex}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(token);
    }

    tokenIndex += 1;
    cursor = start + token.length;
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes;
}

/** Parse simple markdown headings, bullet lists, and paragraphs into structured blocks. */
function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let listBuffer: string[] = [];
  let paragraphBuffer: string[] = [];

  const flushList = () => {
    if (listBuffer.length > 0) {
      blocks.push({ kind: "list", items: listBuffer });
      listBuffer = [];
    }
  };

  const flushParagraph = () => {
    if (paragraphBuffer.length > 0) {
      blocks.push({ kind: "paragraph", text: paragraphBuffer.join(" ") });
      paragraphBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0) {
      flushList();
      flushParagraph();
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      flushParagraph();
      const hashes = headingMatch[1] ?? "#";
      const headingText = headingMatch[2] ?? "";
      const level = Math.min(hashes.length, 3) as 1 | 2 | 3;
      blocks.push({ kind: "heading", level, text: headingText });
      continue;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      flushParagraph();
      listBuffer.push(line.slice(2).trim());
      continue;
    }

    flushList();
    paragraphBuffer.push(line);
  }

  flushList();
  flushParagraph();
  return blocks;
}

/** Collapsible Strategy Tips card rendering safe Markdown headings, bullets, and emphasis. */
export function StrategyTipsWidget({
  title,
  markdown,
  defaultOpen = false,
}: StrategyTipsWidgetProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const contentId = useId();
  const blocks = parseMarkdownBlocks(markdown);

  return (
    <aside
      aria-label={title}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={contentId}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none dark:hover:bg-slate-800/60"
      >
        <span className="flex items-center gap-2">
          <Lightbulb
            className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <span>{title}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150 motion-reduce:transition-none ${
            isOpen ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      <div
        id={contentId}
        hidden={!isOpen}
        className="border-t border-[var(--border-subtle)] px-4 py-3 text-sm text-[var(--text-secondary)]"
      >
        <div className="space-y-2.5 leading-relaxed">
          {blocks.map((block, idx) => {
            if (block.kind === "heading") {
              if (block.level === 1) {
                return (
                  <h3 key={idx} className="text-sm font-semibold text-[var(--text-primary)]">
                    {renderInlineMarkdown(block.text)}
                  </h3>
                );
              }
              return (
                <h4 key={idx} className="text-xs font-semibold uppercase tracking-wide">
                  {renderInlineMarkdown(block.text)}
                </h4>
              );
            }

            if (block.kind === "list") {
              return (
                <ul key={idx} className="list-disc space-y-1.5 pl-5">
                  {block.items.map((itemText, itemIdx) => (
                    <li key={itemIdx}>{renderInlineMarkdown(itemText)}</li>
                  ))}
                </ul>
              );
            }

            return <p key={idx}>{renderInlineMarkdown(block.text)}</p>;
          })}
        </div>
      </div>
    </aside>
  );
}
