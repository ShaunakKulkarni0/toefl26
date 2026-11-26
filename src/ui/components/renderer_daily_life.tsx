"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight, Globe } from "lucide-react";
import {
  getSkillTagMeta,
  type DailyLifeGenre,
  type DailyLifeItem,
  type DailyLifeRender,
  type McqOptionKey,
  type McqQuestion,
} from "@/core";
import { EXAM_LAYOUT_CONFIG } from "@/ui/exam/layout_config";

/** Props for the Read in Daily Life genre-framed stimulus and MCQ renderer. */
export interface DailyLifeRendererProps {
  item: DailyLifeItem;
  answers: Record<string, McqOptionKey | null>;
  onAnswerChange: (questionId: string, choice: McqOptionKey) => void;
  activeQuestionIndex?: number;
  onQuestionIndexChange?: (idx: number) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
  mode?: "mock" | "practice";
  showDirections?: boolean;
  showStepArrows?: boolean;
}

const OPTION_KEYS: readonly McqOptionKey[] = ["A", "B", "C", "D"];

const GENRE_DIRECTION_PHRASE: Record<DailyLifeGenre, string> = {
  email: "an email",
  text_chain: "a text message chain",
  menu: "a menu",
  schedule: "a schedule",
  notice: "a notice",
  sign: "a sign",
  flyer: "a flyer",
  ad: "an advertisement",
  webpage: "a webpage",
  social_post: "a social media post",
  form: "a form",
  label: "a product label",
  policy: "a policy",
};

/** Extract optional skill/type tags from an MCQ question safely. */
function getQuestionSkillTags(question: McqQuestion): string[] {
  const candidate = question as McqQuestion & {
    skill?: string;
    question_type?: string;
    skill_tag?: string;
    subskill?: string;
    category?: string;
    tags?: string[];
  };
  const tags: string[] = [];
  for (const field of [
    candidate.skill,
    candidate.question_type,
    candidate.skill_tag,
    candidate.subskill,
    candidate.category,
  ]) {
    if (typeof field === "string" && field.trim().length > 0) {
      tags.push(field.trim());
    }
  }
  if (Array.isArray(candidate.tags)) {
    for (const tag of candidate.tags) {
      if (typeof tag === "string" && tag.trim().length > 0) {
        tags.push(tag.trim());
      }
    }
  }
  return Array.from(new Set(tags));
}

/** Render multi-paragraph prose split on blank lines. */
function BodyParagraphs({ text }: { text: string }) {
  const paragraphs = text
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-[var(--text-primary)]">
      {paragraphs.map((paragraph, idx) => (
        <p key={idx} className="whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}

/** Render optional bullets, key-value fields, sections, and footer shared across frames. */
function SupplementaryRenderBlocks({
  render,
  sectionsAsTable = false,
}: {
  render: DailyLifeRender;
  sectionsAsTable?: boolean;
}) {
  return (
    <>
      {render.body ? <BodyParagraphs text={render.body} /> : null}

      {render.bullets && render.bullets.length > 0 ? (
        <ul
          className={
            "list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed " +
            "text-[var(--text-primary)]"
          }
        >
          {render.bullets.map((bullet, idx) => (
            <li key={idx}>{bullet}</li>
          ))}
        </ul>
      ) : null}

      {render.fields && render.fields.length > 0 ? (
        <dl
          className={
            "divide-y divide-[var(--exam-panel-border,var(--border-subtle))] " +
            "rounded-[4px] border border-[var(--exam-panel-border,var(--border-subtle))] text-sm"
          }
        >
          {render.fields.map((field, idx) => (
            <div key={idx} className="grid grid-cols-3 gap-2 px-3 py-2">
              <dt className="font-semibold text-[var(--exam-text-muted,var(--text-secondary))]">
                {field.label}
              </dt>
              <dd className="col-span-2 text-[var(--text-primary)]">{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {render.sections && render.sections.length > 0 ? (
        sectionsAsTable ? (
          <div
            className={
              "overflow-x-auto rounded-[4px] border " +
              "border-[var(--exam-panel-border,var(--border-subtle))]"
            }
          >
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">{render.title ?? "Menu"}</caption>
              <thead
                className={
                  "bg-slate-100 text-xs font-semibold uppercase " +
                  "text-[var(--exam-text-muted,var(--text-secondary))] dark:bg-slate-800"
                }
              >
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Item
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Price
                  </th>
                </tr>
              </thead>
              {render.sections.map((section, secIdx) => (
                <tbody
                  key={secIdx}
                  className={"divide-y divide-[var(--exam-panel-border,var(--border-subtle))]"}
                >
                  <tr className="bg-slate-50 dark:bg-slate-800/50">
                    <th
                      colSpan={2}
                      scope="colgroup"
                      className={
                        "px-3 py-1.5 text-xs font-semibold uppercase tracking-wide " +
                        "text-[var(--exam-text-muted,var(--text-secondary))]"
                      }
                    >
                      {section.heading}
                    </th>
                  </tr>
                  {section.items.map((entry, itemIdx) => (
                    <tr key={itemIdx}>
                      <td className="px-3 py-2 text-[var(--text-primary)]">
                        <p className="font-medium">{entry.name}</p>
                        {entry.detail ? (
                          <p
                            className={
                              "text-xs " + "text-[var(--exam-text-muted,var(--text-secondary))]"
                            }
                          >
                            {entry.detail}
                          </p>
                        ) : null}
                      </td>
                      <td
                        className={
                          "whitespace-nowrap px-3 py-2 text-right font-mono text-sm " +
                          "font-medium text-[var(--text-primary)]"
                        }
                      >
                        {entry.price ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        ) : (
          <div className="space-y-4">
            {render.sections.map((section, secIdx) => (
              <div key={secIdx} className="space-y-2">
                <h4
                  className={
                    "border-b border-[var(--exam-panel-border,var(--border-subtle))] " +
                    "pb-1 text-xs font-semibold uppercase tracking-wider " +
                    "text-[var(--exam-text-muted,var(--text-secondary))]"
                  }
                >
                  {section.heading}
                </h4>
                <ul className="space-y-2">
                  {section.items.map((entry, itemIdx) => (
                    <li key={itemIdx} className="flex items-start justify-between gap-3 text-sm">
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">{entry.name}</p>
                        {entry.detail ? (
                          <p
                            className={
                              "text-xs " + "text-[var(--exam-text-muted,var(--text-secondary))]"
                            }
                          >
                            {entry.detail}
                          </p>
                        ) : null}
                      </div>
                      {entry.price ? (
                        <span
                          className={
                            "shrink-0 font-mono text-sm font-semibold " +
                            "text-[var(--text-primary)]"
                          }
                        >
                          {entry.price}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )
      ) : null}

      {render.footer ? (
        <p
          className={
            "border-t border-[var(--exam-panel-border,var(--border-subtle))] pt-3 " +
            "text-xs leading-relaxed text-[var(--exam-text-muted,var(--text-secondary))]"
          }
        >
          {render.footer}
        </p>
      ) : null}
    </>
  );
}

/** Shared flat table rendering for menu/schedule headers and rows. */
function StimulusTable({
  headers,
  rows,
  caption,
}: {
  headers: readonly string[];
  rows: readonly (readonly string[])[];
  caption: string;
}) {
  return (
    <div
      className={
        "overflow-x-auto rounded-[4px] border " +
        "border-[var(--exam-panel-border,var(--border-subtle))]"
      }
    >
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead
          className={
            "bg-slate-100 text-xs font-semibold uppercase " +
            "text-[var(--exam-text-muted,var(--text-secondary))] dark:bg-slate-800"
          }
        >
          <tr>
            {headers.map((header, idx) => (
              <th key={idx} scope="col" className="px-3 py-2">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--exam-panel-border,var(--border-subtle))]">
          {rows.map((row, rowIdx) => (
            <tr key={rowIdx} className="even:bg-slate-50/70 dark:even:bg-slate-900/30">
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
  );
}

/** Genre-aware institutional flat stimulus frame (`radius <= 4px`, zero shadows). */
function DailyLifeStimulusFrame({
  genre,
  render,
}: {
  genre: DailyLifeGenre;
  render: DailyLifeRender;
}) {
  const frameCls =
    "overflow-hidden rounded-[4px] border " +
    "border-[var(--exam-panel-border,var(--border-subtle))] bg-[var(--bg-surface)]";
  const mutedCls = "text-[var(--exam-text-muted,var(--text-secondary))]";

  if (genre === "email") {
    return (
      <article aria-label="Email stimulus" className={frameCls}>
        <dl
          className={
            "space-y-1 border-b border-[var(--exam-panel-border,var(--border-subtle))] " +
            "bg-slate-100 px-4 py-3 text-xs dark:bg-slate-800/70"
          }
        >
          {render.from ? (
            <div className="flex gap-2">
              <dt className={`w-16 shrink-0 font-semibold ${mutedCls}`}>From:</dt>
              <dd className="text-[var(--text-primary)]">{render.from}</dd>
            </div>
          ) : null}
          {render.to ? (
            <div className="flex gap-2">
              <dt className={`w-16 shrink-0 font-semibold ${mutedCls}`}>To:</dt>
              <dd className="text-[var(--text-primary)]">{render.to}</dd>
            </div>
          ) : null}
          {render.date ? (
            <div className="flex gap-2">
              <dt className={`w-16 shrink-0 font-semibold ${mutedCls}`}>Date:</dt>
              <dd className="text-[var(--text-primary)]">{render.date}</dd>
            </div>
          ) : null}
          {render.subject || render.title ? (
            <div className="flex gap-2">
              <dt className={`w-16 shrink-0 font-semibold ${mutedCls}`}>Subject:</dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {render.subject ?? render.title}
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="space-y-4 p-4">
          <SupplementaryRenderBlocks render={render} />
        </div>
      </article>
    );
  }

  if (genre === "text_chain") {
    const participantZero = render.participants?.[0] ?? render.messages?.[0]?.from;
    return (
      <article aria-label="Text message chain stimulus" className={frameCls}>
        <div
          className={
            "flex items-center justify-between gap-2 border-b " +
            "border-[var(--exam-panel-border,var(--border-subtle))] bg-slate-100 " +
            "px-4 py-2.5 dark:bg-slate-800/70"
          }
        >
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {render.title ?? "Messages"}
            </h3>
            {render.participants && render.participants.length > 0 ? (
              <p className={`text-xs ${mutedCls}`}>{render.participants.join(", ")}</p>
            ) : null}
          </div>
          {render.date ? <span className={`text-xs ${mutedCls}`}>{render.date}</span> : null}
        </div>
        <div className="space-y-2.5 p-4">
          {render.messages?.map((msg, idx) => {
            const isParticipantZero =
              participantZero !== undefined && msg.from === participantZero;
            return (
              <div
                key={idx}
                className={`flex ${isParticipantZero ? "justify-start" : "justify-end"}`}
              >
                <div
                  className={
                    "max-w-[82%] rounded-[4px] border px-3 py-2 " +
                    (isParticipantZero
                      ? "border-[var(--exam-panel-border,var(--border-subtle))] " +
                        "bg-slate-100 text-[var(--text-primary)] dark:bg-slate-800"
                      : "border-[#C6DCF4] bg-[#EAF2FB] text-slate-900 " +
                        "dark:border-blue-800 dark:bg-blue-950/50 dark:text-slate-100")
                  }
                >
                  <div className="mb-0.5 flex items-baseline justify-between gap-3">
                    <span className="text-xs font-semibold">{msg.from}</span>
                    <time className="text-[11px] opacity-75">{msg.time}</time>
                  </div>
                  <p className="text-sm leading-relaxed">{msg.text}</p>
                </div>
              </div>
            );
          })}
          {render.footer ? (
            <p className={`pt-1 text-center text-xs ${mutedCls}`}>{render.footer}</p>
          ) : null}
        </div>
      </article>
    );
  }

  if (genre === "menu" || genre === "schedule") {
    return (
      <article
        aria-label={genre === "menu" ? "Menu stimulus" : "Schedule stimulus"}
        className={frameCls}
      >
        {render.title || render.subtitle ? (
          <header
            className={
              "border-b border-[var(--exam-panel-border,var(--border-subtle))] " +
              "bg-slate-50 px-4 py-3 dark:bg-slate-800/50"
            }
          >
            {render.title ? (
              <h3 className="text-base font-bold text-[var(--text-primary)]">{render.title}</h3>
            ) : null}
            {render.subtitle ? (
              <p className={`mt-0.5 text-xs ${mutedCls}`}>{render.subtitle}</p>
            ) : null}
          </header>
        ) : null}
        <div className="space-y-4 p-4">
          {render.headers && render.rows ? (
            <StimulusTable
              headers={render.headers}
              rows={render.rows}
              caption={render.title ?? (genre === "menu" ? "Menu" : "Schedule")}
            />
          ) : null}
          <SupplementaryRenderBlocks render={render} sectionsAsTable={genre === "menu"} />
        </div>
      </article>
    );
  }

  const hasSiteBar = genre === "webpage" || genre === "social_post";

  return (
    <article aria-label={`${genre} stimulus`} className={frameCls}>
      {hasSiteBar ? (
        <div
          className={
            "flex items-center gap-2 border-b " +
            "border-[var(--exam-panel-border,var(--border-subtle))] bg-slate-100 " +
            `px-3 py-1.5 text-xs ${mutedCls} dark:bg-slate-800`
          }
        >
          <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate font-mono">
            {render.subtitle ?? render.title ?? "campus-portal.local"}
          </span>
        </div>
      ) : null}

      <div className="space-y-4 p-4">
        {genre === "social_post" && render.from ? (
          <div
            className={
              "flex items-baseline justify-between gap-2 border-b " +
              "border-[var(--exam-panel-border,var(--border-subtle))] pb-2"
            }
          >
            <p className="text-sm font-semibold text-[var(--text-primary)]">{render.from}</p>
            {render.date ? <span className={`text-xs ${mutedCls}`}>{render.date}</span> : null}
          </div>
        ) : null}

        {render.title || render.subtitle || render.subject || (!hasSiteBar && render.date) ? (
          <header className={genre === "sign" ? "text-center" : ""}>
            {render.title ? (
              <h3 className="text-base font-bold text-[var(--text-primary)]">{render.title}</h3>
            ) : null}
            {render.subtitle && !hasSiteBar ? (
              <p className={`mt-0.5 text-xs font-medium ${mutedCls}`}>{render.subtitle}</p>
            ) : null}
            {render.subject ? (
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {render.subject}
              </p>
            ) : null}
            {!hasSiteBar && render.date ? (
              <p className={`mt-0.5 text-xs ${mutedCls}`}>{render.date}</p>
            ) : null}
          </header>
        ) : null}

        <SupplementaryRenderBlocks render={render} />
      </div>
    </article>
  );
}

/** Interactive Read in Daily Life task renderer with institutional frames and native MCQ. */
export function DailyLifeRenderer({
  item,
  answers,
  onAnswerChange,
  activeQuestionIndex,
  onQuestionIndexChange,
  readOnly = false,
  showFeedback = false,
  mode = "practice",
  showDirections = true,
  showStepArrows = true,
}: DailyLifeRendererProps) {
  const [internalIndex, setInternalIndex] = useState(0);
  const [mobileStimulusOpen, setMobileStimulusOpen] = useState(true);
  const stemId = useId();
  const radioGroupName = useId();
  const stimulusPanelId = useId();

  useEffect(() => {
    setInternalIndex(0);
  }, [item.id]);

  const effectiveFeedback = mode !== "mock" && showFeedback;
  const showOptionLetters = EXAM_LAYOUT_CONFIG.showOptionLetters;
  const maxIdx = Math.max(0, item.questions.length - 1);
  const resolvedIndex = Math.min(Math.max(activeQuestionIndex ?? internalIndex, 0), maxIdx);
  const activeQuestion: McqQuestion | undefined = item.questions[resolvedIndex];

  const showQuestionTabs =
    item.questions.length > 1 &&
    (onQuestionIndexChange !== undefined || activeQuestionIndex === undefined);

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
      const isTextControl =
        target !== null &&
        ((target.tagName === "INPUT" && (target as HTMLInputElement).type !== "radio") ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTextControl) {
        return;
      }

      const numMap: Record<string, McqOptionKey> = {
        "1": "A",
        "2": "B",
        "3": "C",
        "4": "D",
      };
      const directChoice = numMap[event.key];
      if (directChoice) {
        event.preventDefault();
        onAnswerChange(activeQuestion.id, directChoice);
        return;
      }

      const isRadioInput =
        target !== null &&
        target.tagName === "INPUT" &&
        (target as HTMLInputElement).type === "radio";
      if (isRadioInput) {
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        const current = answers[activeQuestion.id] ?? null;
        const currIdx = current ? OPTION_KEYS.indexOf(current) : -1;
        const nextKey = OPTION_KEYS[(currIdx + 1) % OPTION_KEYS.length] ?? "A";
        onAnswerChange(activeQuestion.id, nextKey);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const current = answers[activeQuestion.id] ?? null;
        const currIdx = current ? OPTION_KEYS.indexOf(current) : 0;
        const prevKey =
          OPTION_KEYS[(currIdx - 1 + OPTION_KEYS.length) % OPTION_KEYS.length] ?? "A";
        onAnswerChange(activeQuestion.id, prevKey);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeQuestion, answers, onAnswerChange, readOnly]);

  if (!activeQuestion) {
    return null;
  }

  const selectedChoice = answers[activeQuestion.id] ?? null;
  const isQuestionCorrect = selectedChoice !== null && selectedChoice === activeQuestion.answer;
  const genrePhrase = GENRE_DIRECTION_PHRASE[item.stimulus.genre];
  const skillTags = effectiveFeedback ? getQuestionSkillTags(activeQuestion) : [];
  const distractorEntries = OPTION_KEYS.map((key, idx) => ({
    key,
    idx,
    rationale: activeQuestion.distractor_rationale[key],
  })).filter(
    (entry) =>
      entry.key !== activeQuestion.answer &&
      typeof entry.rationale === "string" &&
      entry.rationale.trim().length > 0,
  );

  return (
    <section
      aria-label="Read in Daily Life task"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-surface)] text-[var(--text-primary)]"
    >
      {showDirections !== false ? (
        <div
          className={
            "shrink-0 border-b border-[var(--exam-panel-border,var(--border-subtle))] " +
            "px-6 py-3 text-[15px] text-[var(--exam-text-muted,var(--text-secondary))]"
          }
        >
          Read {genrePhrase}.
        </div>
      ) : null}

      <div
        className={
          "flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-2 lg:divide-x " +
          "lg:divide-[var(--exam-panel-border,var(--border-subtle))]"
        }
      >
        <div
          className={
            "sticky top-0 z-10 shrink-0 border-b " +
            "border-[var(--exam-panel-border,var(--border-subtle))] bg-[var(--bg-surface)] " +
            "px-4 py-2 lg:hidden"
          }
        >
          <button
            type="button"
            aria-expanded={mobileStimulusOpen}
            aria-controls={stimulusPanelId}
            onClick={() => setMobileStimulusOpen((prev) => !prev)}
            className={
              "flex min-h-[36px] w-full items-center justify-center rounded-[4px] border " +
              "border-[var(--exam-panel-border,var(--border-subtle))] bg-[var(--bg-surface)] " +
              "px-3 py-1.5 text-sm font-semibold text-[var(--text-primary)]"
            }
          >
            {mobileStimulusOpen ? "Hide passage" : "Show passage"}
          </button>
        </div>

        <div
          id={stimulusPanelId}
          className={
            (mobileStimulusOpen
              ? "max-h-[45%] shrink-0 overflow-y-auto border-b " +
                "border-[var(--exam-panel-border,var(--border-subtle))]"
              : "hidden") +
            " p-5 lg:block lg:h-full lg:max-h-none lg:min-h-0 lg:overflow-y-auto " +
            "lg:border-b-0 lg:p-6"
          }
        >
          <DailyLifeStimulusFrame genre={item.stimulus.genre} render={item.stimulus.render} />
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 lg:h-full lg:p-6">
          {showQuestionTabs ? (
            <nav
              aria-label="Question navigation"
              className={
                "flex flex-wrap items-center justify-between gap-2 border-b " +
                "border-[var(--exam-panel-border,var(--border-subtle))] pb-3"
              }
            >
              <span
                className={
                  "text-xs font-semibold " + "text-[var(--exam-text-muted,var(--text-secondary))]"
                }
              >
                Question {resolvedIndex + 1} of {item.questions.length}
              </span>
              <div className="flex items-center gap-1.5">
                {showStepArrows ? (
                  <button
                    type="button"
                    disabled={resolvedIndex === 0}
                    onClick={() => handleIndexChange(resolvedIndex - 1)}
                    aria-label="Previous question"
                    className={
                      "inline-flex h-8 w-8 items-center justify-center rounded-[4px] border " +
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                    }
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
                {item.questions.map((q, idx) => {
                  const isActive = idx === resolvedIndex;
                  const qChoice = answers[q.id] ?? null;
                  const qCorrect = effectiveFeedback && qChoice === q.answer;
                  const qWrong = effectiveFeedback && qChoice !== q.answer;

                  let tabClass =
                    "border-[var(--exam-panel-border,var(--border-subtle))] " +
                    "text-[var(--exam-text-muted,var(--text-secondary))]";
                  if (isActive) {
                    tabClass =
                      "border-[var(--exam-accent,var(--accent))] " +
                      "bg-[var(--exam-accent,var(--accent))] text-white";
                  } else if (qCorrect) {
                    tabClass = "border-[#1E7B34] bg-[#1E7B34]/10 text-[#1E7B34]";
                  } else if (qWrong) {
                    tabClass = "border-[#B3261E] bg-[#B3261E]/10 text-[#B3261E]";
                  } else if (qChoice !== null) {
                    tabClass =
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "bg-slate-100 text-[var(--text-primary)] dark:bg-slate-800";
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => handleIndexChange(idx)}
                      aria-current={isActive ? "step" : undefined}
                      className={
                        "inline-flex h-8 min-w-8 items-center justify-center rounded-[4px] " +
                        `border px-2 text-xs font-semibold ${tabClass}`
                      }
                    >
                      {idx + 1}
                    </button>
                  );
                })}
                {showStepArrows ? (
                  <button
                    type="button"
                    disabled={resolvedIndex === maxIdx}
                    onClick={() => handleIndexChange(resolvedIndex + 1)}
                    aria-label="Next question"
                    className={
                      "inline-flex h-8 w-8 items-center justify-center rounded-[4px] border " +
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                    }
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </nav>
          ) : null}

          <p
            id={stemId}
            className="text-[16px] font-medium leading-snug text-[var(--text-primary)]"
          >
            {activeQuestion.stem}
          </p>

          <div role="radiogroup" aria-labelledby={stemId} className="space-y-2">
            {OPTION_KEYS.map((optionKey) => {
              const optionText = activeQuestion.options[optionKey];
              const isSelected = selectedChoice === optionKey;
              const isAnswerKey = activeQuestion.answer === optionKey;

              let rowTone =
                "border-[var(--exam-panel-border,var(--border-subtle))] bg-[var(--bg-surface)] " +
                "hover:bg-slate-50 dark:hover:bg-slate-800/50";
              let radioTone =
                "border-slate-400 bg-white checked:border-[5px] " +
                "checked:border-[var(--exam-accent,var(--accent))]";
              let textTone = "text-[var(--text-primary)]";

              if (effectiveFeedback) {
                if (isAnswerKey) {
                  rowTone = "border-[#1E7B34] bg-[#1E7B34]/10";
                  radioTone =
                    "border-[#1E7B34] bg-white checked:border-[5px] checked:border-[#1E7B34]";
                  textTone = "font-medium text-[#1E7B34]";
                } else if (isSelected) {
                  rowTone = "border-[#B3261E] bg-[#B3261E]/5";
                  radioTone =
                    "border-[#B3261E] bg-white checked:border-[5px] checked:border-[#B3261E]";
                  textTone = "text-[#B3261E] line-through";
                }
              } else if (isSelected) {
                rowTone =
                  "border-[var(--exam-accent,var(--accent))] bg-[#EAF2FB] dark:bg-blue-950/40";
              }

              return (
                <label
                  key={optionKey}
                  className={
                    "flex min-h-[44px] w-full items-center gap-3 rounded-[4px] border " +
                    "px-3.5 py-2.5 text-sm transition-colors " +
                    (readOnly ? "cursor-default " : "cursor-pointer ") +
                    rowTone
                  }
                >
                  <input
                    type="radio"
                    name={radioGroupName}
                    value={optionKey}
                    checked={isSelected}
                    disabled={readOnly}
                    onChange={() => {
                      if (!readOnly) {
                        onAnswerChange(activeQuestion.id, optionKey);
                      }
                    }}
                    className={
                      "h-4 w-4 shrink-0 appearance-none rounded-full border " +
                      "focus-visible:outline-2 focus-visible:outline-offset-2 " +
                      "focus-visible:outline-[var(--exam-accent,var(--accent))] " +
                      (readOnly ? "cursor-default " : "cursor-pointer ") +
                      radioTone
                    }
                  />
                  <span className={`flex-1 leading-relaxed ${textTone}`}>
                    {showOptionLetters ? (
                      <span className="mr-1.5 font-semibold">{optionKey}.</span>
                    ) : null}
                    {optionText}
                  </span>
                  {effectiveFeedback && isAnswerKey ? (
                    <span className="shrink-0 text-xs font-semibold text-[#1E7B34]">Correct</span>
                  ) : null}
                </label>
              );
            })}
          </div>

          {effectiveFeedback ? (
            <div
              role="status"
              className={
                "space-y-3 rounded-[4px] border " +
                "border-[var(--exam-panel-border,var(--border-subtle))] " +
                "bg-slate-50 p-4 text-sm dark:bg-slate-900/50"
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold uppercase tracking-wide ${
                    isQuestionCorrect ? "text-[#1E7B34]" : "text-[#B3261E]"
                  }`}
                >
                  {isQuestionCorrect ? "Correct" : selectedChoice ? "Incorrect" : "Unanswered"}
                </span>

                {skillTags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {skillTags.map((tag) => {
                      const meta = getSkillTagMeta(tag);
                      return (
                        <span
                          key={tag}
                          title={meta.description}
                          className={
                            "rounded-[4px] border " +
                            "border-[var(--exam-panel-border,var(--border-subtle))] " +
                            "bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium " +
                            "text-[var(--exam-text-muted,var(--text-secondary))]"
                          }
                        >
                          {meta.label}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <p className="leading-relaxed text-[var(--text-primary)]">
                {activeQuestion.explanation}
              </p>

              {distractorEntries.length > 0 ? (
                <details
                  className={
                    "rounded-[4px] border " +
                    "border-[var(--exam-panel-border,var(--border-subtle))] " +
                    "bg-[var(--bg-surface)]"
                  }
                >
                  <summary
                    className={
                      "cursor-pointer select-none px-3 py-2 text-xs font-semibold " +
                      "text-[var(--text-primary)]"
                    }
                  >
                    Why other options are incorrect
                  </summary>
                  <div
                    className={
                      "space-y-2 border-t " +
                      "border-[var(--exam-panel-border,var(--border-subtle))] " +
                      "px-3 py-2.5 text-xs leading-relaxed " +
                      "text-[var(--exam-text-muted,var(--text-secondary))]"
                    }
                  >
                    {distractorEntries.map((entry) => (
                      <p key={entry.key}>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {showOptionLetters ? `${entry.key}: ` : `Option ${entry.idx + 1}: `}
                        </span>
                        {entry.rationale}
                      </p>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
