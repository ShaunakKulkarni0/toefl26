"use client";

import { useCallback, useEffect, useId, useState } from "react";
import {
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Globe,
  Mail,
  Megaphone,
  MessageCircle,
  ShieldCheck,
  Tag,
  Utensils,
  XCircle,
} from "lucide-react";
import type {
  DailyLifeGenre,
  DailyLifeItem,
  DailyLifeRender,
  McqOptionKey,
  McqQuestion,
} from "@/core";

/** Props for the Read in Daily Life genre-framed stimulus and MCQ renderer. */
export interface DailyLifeRendererProps {
  item: DailyLifeItem;
  answers: Record<string, McqOptionKey | null>;
  onAnswerChange: (questionId: string, choice: McqOptionKey) => void;
  activeQuestionIndex?: number;
  onQuestionIndexChange?: (idx: number) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
}

const OPTION_KEYS: readonly McqOptionKey[] = ["A", "B", "C", "D"];

const GENRE_META: Record<DailyLifeGenre, { label: string }> = {
  email: { label: "Email" },
  text_chain: { label: "Messages" },
  menu: { label: "Menu" },
  schedule: { label: "Schedule" },
  notice: { label: "Notice" },
  sign: { label: "Sign" },
  flyer: { label: "Flyer" },
  ad: { label: "Advertisement" },
  webpage: { label: "Webpage" },
  social_post: { label: "Social Post" },
  form: { label: "Form" },
  label: { label: "Product Label" },
  policy: { label: "Policy" },
};

/** Compute 1-2 uppercase initials for chat/social avatars. */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  }
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** Render multi-paragraph prose split on blank lines. */
function BodyParagraphs({ text }: { text: string }) {
  const paragraphs = text
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-[var(--text-primary)]">
      {paragraphs.map((paragraph, idx) => (
        <p key={idx} className="whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}

/** Render optional bullets, key-value fields, sections, and footer shared across frames. */
function SupplementaryRenderBlocks({ render }: { render: DailyLifeRender }) {
  return (
    <>
      {render.body ? <BodyParagraphs text={render.body} /> : null}

      {render.bullets && render.bullets.length > 0 ? (
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-primary)]">
          {render.bullets.map((bullet, idx) => (
            <li key={idx}>{bullet}</li>
          ))}
        </ul>
      ) : null}

      {render.fields && render.fields.length > 0 ? (
        <dl className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] text-sm">
          {render.fields.map((field, idx) => (
            <div key={idx} className="grid grid-cols-3 gap-2 px-3 py-2">
              <dt className="font-medium text-[var(--text-secondary)]">{field.label}</dt>
              <dd className="col-span-2 text-[var(--text-primary)]">{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {render.sections && render.sections.length > 0 ? (
        <div className="space-y-4">
          {render.sections.map((section, secIdx) => (
            <div key={secIdx} className="space-y-2">
              <h4 className="border-b border-[var(--border-subtle)] pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {section.heading}
              </h4>
              <ul className="space-y-2">
                {section.items.map((entry, itemIdx) => (
                  <li key={itemIdx} className="flex items-start justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{entry.name}</p>
                      {entry.detail ? (
                        <p className="text-xs text-[var(--text-secondary)]">{entry.detail}</p>
                      ) : null}
                    </div>
                    {entry.price ? (
                      <span className="shrink-0 font-mono text-sm font-semibold text-[var(--text-primary)]">
                        {entry.price}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      {render.footer ? (
        <p className="border-t border-[var(--border-subtle)] pt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
          {render.footer}
        </p>
      ) : null}
    </>
  );
}

/** Pick an appropriate decorative icon for structured card genres. */
function GenreIcon({ genre }: { genre: DailyLifeGenre }) {
  const cls = "h-4 w-4 shrink-0 text-[var(--accent)]";
  switch (genre) {
    case "email":
      return <Mail className={cls} aria-hidden="true" />;
    case "text_chain":
      return <MessageCircle className={cls} aria-hidden="true" />;
    case "menu":
      return <Utensils className={cls} aria-hidden="true" />;
    case "schedule":
      return <Calendar className={cls} aria-hidden="true" />;
    case "webpage":
      return <Globe className={cls} aria-hidden="true" />;
    case "form":
      return <ClipboardList className={cls} aria-hidden="true" />;
    case "label":
      return <Tag className={cls} aria-hidden="true" />;
    case "policy":
      return <ShieldCheck className={cls} aria-hidden="true" />;
    case "flyer":
    case "ad":
      return <Megaphone className={cls} aria-hidden="true" />;
    default:
      return <Bell className={cls} aria-hidden="true" />;
  }
}

/** Genre-aware stimulus frame rendering realistic Daily Life documents. */
function DailyLifeStimulusFrame({
  genre,
  render,
}: {
  genre: DailyLifeGenre;
  render: DailyLifeRender;
}) {
  const meta = GENRE_META[genre];

  if (genre === "email") {
    return (
      <article
        aria-label="Email message stimulus"
        className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-slate-50 px-4 py-2.5 dark:bg-slate-800/60">
          <GenreIcon genre={genre} />
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {meta.label}
          </span>
        </div>
        <div className="space-y-4 p-4 sm:p-5">
          <dl className="space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-slate-50/60 p-3 text-xs dark:bg-slate-900/40">
            {render.from ? (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold text-[var(--text-secondary)]">From:</dt>
                <dd className="text-[var(--text-primary)]">{render.from}</dd>
              </div>
            ) : null}
            {render.to ? (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold text-[var(--text-secondary)]">To:</dt>
                <dd className="text-[var(--text-primary)]">{render.to}</dd>
              </div>
            ) : null}
            {render.date ? (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold text-[var(--text-secondary)]">Date:</dt>
                <dd className="text-[var(--text-primary)]">{render.date}</dd>
              </div>
            ) : null}
            {render.subject || render.title ? (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold text-[var(--text-secondary)]">
                  Subject:
                </dt>
                <dd className="font-semibold text-[var(--text-primary)]">
                  {render.subject ?? render.title}
                </dd>
              </div>
            ) : null}
          </dl>
          <SupplementaryRenderBlocks render={render} />
        </div>
      </article>
    );
  }

  if (genre === "text_chain") {
    const firstSender = render.messages?.[0]?.from;
    return (
      <article
        aria-label="Text message thread stimulus"
        className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
          <div className="flex items-center gap-2">
            <GenreIcon genre={genre} />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {render.title ?? "Group Chat"}
              </h3>
              {render.participants && render.participants.length > 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  {render.participants.join(", ")}
                </p>
              ) : null}
            </div>
          </div>
          {render.date ? (
            <span className="text-xs text-[var(--text-secondary)]">{render.date}</span>
          ) : null}
        </div>
        <div className="space-y-3 bg-slate-50/50 p-4 dark:bg-slate-900/30">
          {render.messages?.map((msg, idx) => {
            const isFirstSender = firstSender !== undefined && msg.from === firstSender;
            return (
              <div key={idx} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isFirstSender
                      ? "bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-200"
                      : "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200"
                  }`}
                >
                  {getInitials(msg.from)}
                </span>
                <div className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 shadow-xs">
                  <div className="mb-1 flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {msg.from}
                    </span>
                    <time className="text-[11px] text-[var(--text-secondary)]">{msg.time}</time>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-primary)]">{msg.text}</p>
                </div>
              </div>
            );
          })}
          {render.footer ? (
            <p className="pt-1 text-center text-xs text-[var(--text-secondary)]">
              {render.footer}
            </p>
          ) : null}
        </div>
      </article>
    );
  }

  if (genre === "menu") {
    return (
      <article
        aria-label="Menu stimulus"
        className="overflow-hidden rounded-xl border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
      >
        <div className="border-b border-[var(--border-subtle)] bg-amber-50/70 px-5 py-4 text-center dark:bg-amber-950/20">
          <div className="mb-1 flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--text-secondary)]">
            <GenreIcon genre={genre} />
            <span>{meta.label}</span>
          </div>
          {render.title ? (
            <h3 className="text-lg font-bold text-[var(--text-primary)]">{render.title}</h3>
          ) : null}
          {render.subtitle ? (
            <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
              {render.subtitle}
            </p>
          ) : null}
        </div>
        <div className="space-y-4 p-5">
          <SupplementaryRenderBlocks render={render} />
        </div>
      </article>
    );
  }

  if (genre === "schedule") {
    return (
      <article
        aria-label="Schedule table stimulus"
        className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
      >
        <div className="border-b border-[var(--border-subtle)] bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            <GenreIcon genre={genre} />
            <span>{meta.label}</span>
          </div>
          {render.title ? (
            <h3 className="mt-1 text-base font-bold text-[var(--text-primary)]">{render.title}</h3>
          ) : null}
          {render.subtitle ? (
            <p className="text-xs text-[var(--text-secondary)]">{render.subtitle}</p>
          ) : null}
        </div>
        <div className="space-y-4 p-4">
          {render.headers && render.rows ? (
            <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">{render.title ?? "Schedule"}</caption>
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-[var(--text-secondary)] dark:bg-slate-800/80">
                  <tr>
                    {render.headers.map((header, idx) => (
                      <th key={idx} scope="col" className="px-3 py-2.5">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {render.rows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="even:bg-slate-50/60 dark:even:bg-slate-900/30">
                      {row.map((cell, cellIdx) => (
                        <td key={cellIdx} className="px-3 py-2 text-[var(--text-primary)]">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <SupplementaryRenderBlocks render={render} />
        </div>
      </article>
    );
  }

  const isBannerGenre = genre === "flyer" || genre === "ad" || genre === "sign";
  const isBrowserGenre = genre === "webpage";
  const isSocialGenre = genre === "social_post";

  return (
    <article
      aria-label={`${meta.label} stimulus`}
      className={`overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm ${
        genre === "notice" || genre === "policy" ? "border-l-4 border-l-[var(--accent)]" : ""
      }`}
    >
      {isBrowserGenre ? (
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-slate-100 px-4 py-2 text-xs text-[var(--text-secondary)] dark:bg-slate-800">
          <GenreIcon genre={genre} />
          <span className="truncate font-mono">
            {render.subtitle ?? render.title ?? "campus-portal.local"}
          </span>
        </div>
      ) : (
        <div
          className={`flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5 ${
            isBannerGenre
              ? "bg-blue-50/80 dark:bg-blue-950/30"
              : "bg-slate-50 dark:bg-slate-800/60"
          }`}
        >
          <div className="flex items-center gap-2">
            <GenreIcon genre={genre} />
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              {meta.label}
            </span>
          </div>
          {render.date ? (
            <span className="text-xs text-[var(--text-secondary)]">{render.date}</span>
          ) : null}
        </div>
      )}

      <div className="space-y-4 p-4 sm:p-5">
        {isSocialGenre && render.from ? (
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-900 dark:bg-blue-900/60 dark:text-blue-200"
            >
              {getInitials(render.from)}
            </span>
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">{render.from}</p>
              {render.date ? (
                <p className="text-xs text-[var(--text-secondary)]">{render.date}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        {render.title || render.subtitle || render.subject ? (
          <header className={genre === "sign" ? "text-center" : ""}>
            {render.title ? (
              <h3 className="text-base font-bold text-[var(--text-primary)] sm:text-lg">
                {render.title}
              </h3>
            ) : null}
            {render.subtitle && !isBrowserGenre ? (
              <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
                {render.subtitle}
              </p>
            ) : null}
            {render.subject ? (
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {render.subject}
              </p>
            ) : null}
          </header>
        ) : null}

        <SupplementaryRenderBlocks render={render} />
      </div>
    </article>
  );
}

/** Interactive Read in Daily Life task renderer with genre frames and MCQ panel. */
export function DailyLifeRenderer({
  item,
  answers,
  onAnswerChange,
  activeQuestionIndex,
  onQuestionIndexChange,
  readOnly = false,
  showFeedback = false,
}: DailyLifeRendererProps) {
  const [internalIndex, setInternalIndex] = useState(0);
  const stemId = useId();

  useEffect(() => {
    setInternalIndex(0);
  }, [item.id]);

  const maxIdx = Math.max(0, item.questions.length - 1);
  const resolvedIndex = Math.min(Math.max(activeQuestionIndex ?? internalIndex, 0), maxIdx);
  const activeQuestion: McqQuestion | undefined = item.questions[resolvedIndex];

  const handleIndexChange = useCallback(
    (nextIdx: number) => {
      const clamped = Math.min(Math.max(nextIdx, 0), maxIdx);
      if (activeQuestionIndex === undefined) {
        setInternalIndex(clamped);
      }
      onQuestionIndexChange?.(clamped);
    },
    [activeQuestionIndex, maxIdx, onQuestionIndexChange],
  );

  useEffect(() => {
    if (readOnly || !activeQuestion) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const keyMap: Record<string, McqOptionKey> = {
        "1": "A",
        "2": "B",
        "3": "C",
        "4": "D",
        a: "A",
        b: "B",
        c: "C",
        d: "D",
      };
      const choice = keyMap[event.key.toLowerCase()];
      if (choice) {
        event.preventDefault();
        onAnswerChange(activeQuestion.id, choice);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeQuestion, onAnswerChange, readOnly]);

  if (!activeQuestion) {
    return null;
  }

  const selectedChoice = answers[activeQuestion.id] ?? null;
  const isQuestionCorrect = selectedChoice !== null && selectedChoice === activeQuestion.answer;

  return (
    <section
      aria-label="Read in Daily Life task"
      className="grid gap-6 md:grid-cols-2 md:items-start"
    >
      <div className="md:sticky md:top-4">
        <DailyLifeStimulusFrame genre={item.stimulus.genre} render={item.stimulus.render} />
      </div>

      <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm">
        {item.questions.length > 1 ? (
          <nav
            aria-label="Question navigation"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3"
          >
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Question {resolvedIndex + 1} of {item.questions.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={resolvedIndex === 0}
                onClick={() => handleIndexChange(resolvedIndex - 1)}
                aria-label="Previous question"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              {item.questions.map((q, idx) => {
                const isActive = idx === resolvedIndex;
                const qChoice = answers[q.id] ?? null;
                const qAnswered = qChoice !== null;
                const qCorrect = showFeedback && qChoice === q.answer;
                const qWrong = showFeedback && qChoice !== q.answer;

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => handleIndexChange(idx)}
                    aria-current={isActive ? "step" : undefined}
                    aria-label={`Question ${idx + 1}${qAnswered ? ", answered" : ""}${
                      showFeedback ? (qCorrect ? ", correct" : ", incorrect") : ""
                    }`}
                    className={`inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none ${
                      isActive
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white dark:text-slate-950"
                        : qCorrect
                          ? "border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-200"
                          : qWrong
                            ? "border-rose-600 bg-rose-50 text-rose-900 dark:border-rose-400 dark:bg-rose-950/40 dark:text-rose-200"
                            : qAnswered
                              ? "border-slate-400 bg-slate-100 text-[var(--text-primary)] dark:border-slate-600 dark:bg-slate-800"
                              : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>{idx + 1}</span>
                    {showFeedback && qCorrect ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : null}
                    {showFeedback && qWrong ? (
                      <XCircle className="h-3 w-3" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={resolvedIndex === maxIdx}
                onClick={() => handleIndexChange(resolvedIndex + 1)}
                aria-label="Next question"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </nav>
        ) : null}

        <div>
          <p
            id={stemId}
            className="text-base font-semibold leading-snug text-[var(--text-primary)]"
          >
            {activeQuestion.stem}
          </p>
          {!readOnly ? (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Shortcuts: press A–D or 1–4 to choose an option.
            </p>
          ) : null}
        </div>

        <div role="radiogroup" aria-labelledby={stemId} className="space-y-2.5">
          {OPTION_KEYS.map((optionKey, optIdx) => {
            const optionText = activeQuestion.options[optionKey];
            const isSelected = selectedChoice === optionKey;
            const isAnswerKey = activeQuestion.answer === optionKey;
            const rationale = activeQuestion.distractor_rationale[optionKey];

            let optionStyle =
              "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-slate-50 dark:hover:bg-slate-800/60";
            if (showFeedback) {
              if (isAnswerKey) {
                optionStyle =
                  "border-emerald-600 bg-emerald-50/70 dark:border-emerald-400 dark:bg-emerald-950/30";
              } else if (isSelected) {
                optionStyle =
                  "border-rose-600 bg-rose-50/70 dark:border-rose-400 dark:bg-rose-950/30";
              }
            } else if (isSelected) {
              optionStyle =
                "border-[var(--accent)] bg-blue-50/70 ring-1 ring-[var(--accent)] dark:bg-blue-950/30";
            }

            return (
              <div key={optionKey} className="space-y-1.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={readOnly}
                  onClick={() => {
                    if (!readOnly) {
                      onAnswerChange(activeQuestion.id, optionKey);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (readOnly) {
                      return;
                    }
                    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                      e.preventDefault();
                      const nextKey = OPTION_KEYS[(optIdx + 1) % OPTION_KEYS.length] ?? "A";
                      onAnswerChange(activeQuestion.id, nextKey);
                    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                      e.preventDefault();
                      const prevKey =
                        OPTION_KEYS[(optIdx - 1 + OPTION_KEYS.length) % OPTION_KEYS.length] ?? "A";
                      onAnswerChange(activeQuestion.id, prevKey);
                    }
                  }}
                  className={`flex w-full items-start gap-3 rounded-lg border p-3.5 text-left text-sm transition-colors disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none ${optionStyle}`}
                >
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                      isSelected
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white dark:text-slate-950"
                        : "border-slate-400 text-[var(--text-primary)] dark:border-slate-600"
                    }`}
                  >
                    {optionKey}
                  </span>
                  <span className="flex-1 leading-relaxed text-[var(--text-primary)]">
                    {optionText}
                  </span>
                  {showFeedback && isAnswerKey ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Answer Key</span>
                    </span>
                  ) : null}
                  {showFeedback && isSelected && !isAnswerKey ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Your Choice</span>
                    </span>
                  ) : null}
                </button>

                {showFeedback && rationale ? (
                  <p className="ml-9 rounded-md border border-[var(--border-subtle)] bg-slate-50 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)] dark:bg-slate-900/50">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Why {optionKey} is incorrect:{" "}
                    </span>
                    {rationale}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        {showFeedback ? (
          <div
            role="status"
            className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-slate-50 p-4 text-sm dark:bg-slate-900/60"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-900 dark:bg-slate-700 dark:text-slate-100">
                Answer: {activeQuestion.answer}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  isQuestionCorrect
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-rose-700 dark:text-rose-300"
                }`}
              >
                {isQuestionCorrect ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Correct</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{selectedChoice ? "Incorrect" : "Unanswered"}</span>
                  </>
                )}
              </span>
            </div>
            <p className="leading-relaxed text-[var(--text-primary)]">
              {activeQuestion.explanation}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
