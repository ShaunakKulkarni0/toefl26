"use client";

import React, { useId, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import type { GradeResult } from "@/core/schemas/schema_grader";

/** Props for the AI Diagnostic Feedback Card (`UI-UX.md` §7.5). */
export interface AnnotatedResponseWidgetProps {
  taskLabel: string;
  responseText: string;
  grade: GradeResult | null;
  status?: string;
  model?: string;
  errorMessage?: string;
  onRetry?: () => void;
  audioSrc?: string;
}

type ErrorEntry = GradeResult["errors"][number];
type Severity = ErrorEntry["severity"];
type ChecklistGlyph = "yes" | "partly" | "no";

interface AnnotatedSegment {
  text: string;
  error: ErrorEntry | null;
  errorIdx: number;
}

interface ChecklistRow {
  label: string;
  status: ChecklistGlyph;
  evidence?: string;
}

const DIMENSION_LABELS: ReadonlyArray<[keyof GradeResult["dimension_scores"], string]> = [
  ["task_fulfilment", "Task fulfilment"],
  ["elaboration", "Elaboration"],
  ["organisation", "Organisation"],
  ["social_conventions", "Social conventions"],
  ["engagement_with_discussion", "Engagement with discussion"],
  ["coherence", "Coherence"],
  ["sentence_variety", "Sentence variety"],
  ["lexical_sophistication", "Lexical sophistication"],
  ["collocation_accuracy", "Collocation accuracy"],
  ["new_contribution", "New contribution"],
  ["grammar_accuracy", "Grammar accuracy"],
  ["vocabulary_range_precision", "Vocabulary range & precision"],
  ["fluency_pace", "Fluency & pace"],
  ["pronunciation_intelligibility", "Pronunciation & intelligibility"],
];

function getSeverityUnderlineClass(severity: Severity): string {
  if (severity === "major") {
    return "decoration-[#B3261E] bg-[#B3261E]/10";
  }
  if (severity === "moderate") {
    return "decoration-[#EA580C] bg-[#EA580C]/10";
  }
  return "decoration-[#D97706] bg-[#D97706]/10";
}

function getSeverityBadgeClass(severity: Severity): string {
  if (severity === "major") {
    return "border-[#B3261E] text-[#B3261E]";
  }
  if (severity === "moderate") {
    return "border-[#EA580C] text-[#EA580C]";
  }
  return "border-[#D97706] text-[#B45309]";
}

function getChecklistSymbol(status: ChecklistGlyph): string {
  if (status === "yes") {
    return "✓";
  }
  if (status === "partly") {
    return "◐";
  }
  return "✕";
}

function getChecklistToneClass(status: ChecklistGlyph): string {
  if (status === "yes") {
    return "text-[#1B5E20]";
  }
  if (status === "partly") {
    return "text-[#B45309]";
  }
  return "text-[#B3261E]";
}

function findQuoteRange(
  source: string,
  quote: string,
  occupied: Array<[number, number]>,
): [number, number] | null {
  const trimmed = quote.trim();
  if (!trimmed) {
    return null;
  }

  const lowerSource = source.toLowerCase();
  const lowerQuote = trimmed.toLowerCase();
  let searchFrom = 0;

  while (searchFrom < source.length) {
    let idx = source.indexOf(trimmed, searchFrom);
    if (idx === -1) {
      idx = lowerSource.indexOf(lowerQuote, searchFrom);
    }
    if (idx === -1) {
      return null;
    }
    const end = idx + trimmed.length;
    const overlaps = occupied.some(([s, e]) => idx < e && end > s);
    if (!overlaps) {
      return [idx, end];
    }
    searchFrom = idx + 1;
  }
  return null;
}

function buildAnnotatedSegments(text: string, errors: readonly ErrorEntry[]): AnnotatedSegment[] {
  if (!text) {
    return [];
  }
  const matches: Array<{ start: number; end: number; error: ErrorEntry; errorIdx: number }> = [];
  const occupied: Array<[number, number]> = [];

  errors.forEach((err, errorIdx) => {
    const range = findQuoteRange(text, err.quote, occupied);
    if (range) {
      occupied.push(range);
      matches.push({ start: range[0], end: range[1], error: err, errorIdx });
    }
  });

  matches.sort((a, b) => a.start - b.start);

  const segments: AnnotatedSegment[] = [];
  let cursor = 0;

  for (const m of matches) {
    if (m.start > cursor) {
      segments.push({ text: text.slice(cursor, m.start), error: null, errorIdx: -1 });
    }
    segments.push({
      text: text.slice(m.start, m.end),
      error: m.error,
      errorIdx: m.errorIdx,
    });
    cursor = m.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), error: null, errorIdx: -1 });
  }

  return segments;
}

const TRANSCRIPT_TOKEN_RE = /(\[pause[^\]]*\]|\b(?:um+|uh+|er+|erm+|ah+|hmm+|mm+|you know)\b)/gi;

function renderStyledTranscript(transcript: string): React.ReactNode {
  const parts = transcript.split(TRANSCRIPT_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) {
      return null;
    }
    const isPauseOrFiller =
      part.startsWith("[pause") || /^(?:um+|uh+|er+|erm+|ah+|hmm+|mm+|you know)$/i.test(part);
    if (isPauseOrFiller) {
      return (
        <span key={idx} className="italic text-[var(--text-secondary)]">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function buildChecklistRows(grade: GradeResult): ChecklistRow[] {
  const rows: ChecklistRow[] = grade.task_checklist.map((entry) => ({
    label: entry.requirement,
    status: entry.met,
    evidence: entry.evidence,
  }));

  if (grade.structure_check) {
    const sc = grade.structure_check;
    rows.push(
      { label: "Greeting", status: sc.greeting ? "yes" : "no" },
      { label: "Purpose statement", status: sc.purpose_statement ? "yes" : "no" },
      { label: "Clear request", status: sc.request ? "yes" : "no" },
      { label: "Closing", status: sc.closing ? "yes" : "no" },
      { label: "Register matches recipient", status: sc.register_matches_recipient },
    );
  }

  if (grade.contribution_check) {
    const cc = grade.contribution_check;
    const noveltyStatus: ChecklistGlyph =
      cc.novelty === "new" ? "yes" : cc.novelty === "extends_classmate" ? "partly" : "no";
    const noveltyLabel =
      cc.novelty === "new"
        ? "Contribution novelty (new point)"
        : cc.novelty === "extends_classmate"
          ? "Contribution novelty (extends classmate)"
          : "Contribution novelty (repeats classmate)";

    rows.push(
      { label: "Clear opinion stated", status: cc.opinion ? "yes" : "no" },
      { label: "Supporting reasoning", status: cc.reasoning ? "yes" : "no" },
      { label: "Concrete example", status: cc.example ? "yes" : "no" },
      { label: noveltyLabel, status: noveltyStatus, evidence: cc.evidence },
    );
  }

  return rows;
}

/**
 * AI Diagnostic Feedback Card (`UI-UX.md` §7.5): holistic rubric header, inline
 * severity-coded error annotations, accessible error list, checklists, horizontal
 * dimension bars, strengths/priorities, collapsible Band 6 rewrite, and speaking block.
 */
export function AnnotatedResponseWidget({
  taskLabel,
  responseText,
  grade,
  status,
  model,
  errorMessage,
  onRetry,
  audioSrc,
}: AnnotatedResponseWidgetProps) {
  const [activeErrorIdx, setActiveErrorIdx] = useState<number | null>(null);
  const errorHeadingId = useId();

  const panelCls =
    "rounded-[3px] border border-[var(--exam-panel-border)] bg-[var(--bg-surface)] p-5";
  const subCardCls =
    "rounded-[3px] border border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-3.5";
  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A5F] " +
    "focus-visible:ring-offset-1";

  if (status === "failed") {
    return (
      <section aria-label={`${taskLabel} diagnostic feedback`} className={panelCls}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{taskLabel}</h3>
          <span className="text-xs font-medium text-[#B3261E]">Grading failed</span>
        </div>
        <div role="alert" className={[subCardCls, "space-y-3"].join(" ")}>
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" aria-hidden="true" />
            <p className="text-sm text-[var(--text-primary)]">
              {errorMessage || "Unable to grade this response right now."}
            </p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className={[
                "inline-flex items-center gap-1.5 rounded-[3px] bg-[#1F3A5F] px-3.5 py-1.5",
                "text-xs font-semibold text-white hover:bg-[#172C49]",
                focusRingCls,
              ].join(" ")}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Grading
            </button>
          )}
        </div>
      </section>
    );
  }

  if (!grade) {
    return (
      <section aria-label={`${taskLabel} diagnostic feedback`} className={panelCls}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{taskLabel}</h3>
          <span role="status" className="text-xs font-medium text-[var(--text-secondary)]">
            Grading…
          </span>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">
          Grading… Your diagnostic breakdown will appear here shortly.
        </p>
      </section>
    );
  }

  const displayText =
    responseText.trim().length > 0 ? responseText : (grade.delivery?.transcript ?? "");
  const segments = buildAnnotatedSegments(displayText, grade.errors);
  const checklistRows = buildChecklistRows(grade);
  const dimensionEntries = DIMENSION_LABELS.flatMap(([key, label]) => {
    const val = grade.dimension_scores[key];
    return typeof val === "number" ? [{ key, label, value: val }] : [];
  });
  const activeError = activeErrorIdx !== null ? (grade.errors[activeErrorIdx] ?? null) : null;

  return (
    <article
      aria-label={`${taskLabel} diagnostic feedback`}
      className={[panelCls, "space-y-6"].join(" ")}
    >
      {/* 1. Header: holistic 0-5 rubric score, Estimated band X.X, confidence */}
      <header
        className={[
          "flex flex-wrap items-center justify-between gap-4 border-b",
          "border-[var(--exam-panel-border)] pb-4",
        ].join(" ")}
      >
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{taskLabel}</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              Estimated band {grade.estimated_task_band.toFixed(1)}
            </span>
            <span>·</span>
            <span>Confidence: {grade.confidence}</span>
            {model && (
              <>
                <span>·</span>
                <span
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] font-medium",
                    "text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  Model: {model === "fake-grader-v1" ? "fake-grader-v1 (offline)" : model}
                </span>
              </>
            )}
            {grade.borderline && (
              <>
                <span>·</span>
                <span>
                  Borderline {grade.borderline.lower}–{grade.borderline.upper}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onRetry && model !== "fake-grader-v1" && (
            <button
              type="button"
              disabled={status === "pending"}
              onClick={onRetry}
              className={[
                "inline-flex items-center gap-1.5 rounded-[3px] border",
                "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] px-2.5 py-1.5",
                "text-xs font-medium text-[var(--text-primary)]",
                "hover:bg-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-60",
                "print:hidden",
                focusRingCls,
              ].join(" ")}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{status === "pending" ? "Re-grading…" : "Re-grade"}</span>
            </button>
          )}
          <div
            className={[
              "flex items-baseline gap-1 rounded-[3px] border",
              "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] px-4 py-2",
            ].join(" ")}
          >
            <span className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {grade.rubric_score}
            </span>
            <span className="text-sm font-medium text-[var(--text-secondary)]">/ 5</span>
          </div>
        </div>
      </header>

      {model === "fake-grader-v1" && (
        <div
          className={[
            "flex flex-wrap items-center justify-between gap-2 rounded-[3px] border",
            "border-[#D97706] bg-[#D97706]/10 px-3 py-2 text-xs text-[var(--text-primary)]",
          ].join(" ")}
        >
          <span>
            Graded offline with <code className="font-mono font-semibold">fake-grader-v1</code>{" "}
            (heuristic placeholder, not Gemini).
          </span>
          {onRetry && (
            <button
              type="button"
              disabled={status === "pending"}
              onClick={onRetry}
              className={[
                "inline-flex items-center gap-1.5 rounded-[3px] bg-[#1F3A5F] px-3 py-1",
                "text-xs font-semibold text-white hover:bg-[#172C49]",
                "disabled:cursor-not-allowed disabled:opacity-60",
                focusRingCls,
              ].join(" ")}
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              {status === "pending" ? "Re-grading…" : "Re-grade with Gemini"}
            </button>
          )}
        </div>
      )}

      {/* 2. Inline annotated response + accessible error detail & list */}
      <section aria-labelledby={errorHeadingId} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4
            id={errorHeadingId}
            className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
          >
            Annotated Response
          </h4>
          <div
            className={[
              "flex flex-wrap items-center gap-3 text-[11px]",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            <span className="underline decoration-[#D97706] decoration-2 underline-offset-2">
              Minor
            </span>
            <span className="underline decoration-[#EA580C] decoration-2 underline-offset-2">
              Moderate
            </span>
            <span className="underline decoration-[#B3261E] decoration-2 underline-offset-2">
              Major
            </span>
          </div>
        </div>

        <div
          className={[
            subCardCls,
            "whitespace-pre-wrap text-sm leading-7 text-[var(--text-primary)]",
          ].join(" ")}
        >
          {segments.length === 0 ? (
            <span className="italic text-[var(--text-secondary)]">
              No written response text recorded.
            </span>
          ) : (
            segments.map((seg, idx) => {
              if (!seg.error) {
                return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
              }
              const err = seg.error;
              const isActive = activeErrorIdx === seg.errorIdx;
              return (
                <span key={idx} className="relative inline">
                  <button
                    type="button"
                    onMouseEnter={() => setActiveErrorIdx(seg.errorIdx)}
                    onMouseLeave={() =>
                      setActiveErrorIdx((prev) => (prev === seg.errorIdx ? null : prev))
                    }
                    onFocus={() => setActiveErrorIdx(seg.errorIdx)}
                    onBlur={() =>
                      setActiveErrorIdx((prev) => (prev === seg.errorIdx ? null : prev))
                    }
                    onClick={() =>
                      setActiveErrorIdx((prev) => (prev === seg.errorIdx ? null : seg.errorIdx))
                    }
                    aria-label={
                      `${err.severity} ${err.category} issue: ` +
                      `${err.problem}. Correction: ${err.correction}`
                    }
                    className={[
                      "inline cursor-pointer rounded-[2px] px-0.5 text-left underline",
                      "decoration-2 underline-offset-4",
                      getSeverityUnderlineClass(err.severity),
                      focusRingCls,
                    ].join(" ")}
                  >
                    {seg.text}
                  </button>
                  {isActive && (
                    <span
                      role="tooltip"
                      className={[
                        "absolute left-0 top-full z-20 mt-1 block w-72 rounded-[3px] border",
                        "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] p-2.5",
                        "text-xs text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      <span className="mb-1 block font-semibold capitalize">
                        {err.severity} · {err.category.replace(/_/g, " ")}
                      </span>
                      <span className="block text-[var(--text-secondary)]">
                        {err.problem} →{" "}
                        <strong className="font-semibold text-[var(--text-primary)]">
                          {err.correction}
                        </strong>
                      </span>
                    </span>
                  )}
                </span>
              );
            })
          )}
        </div>

        {activeError && (
          <div
            aria-live="polite"
            className={[
              "rounded-[3px] border border-[var(--exam-panel-border)]",
              "bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]",
            ].join(" ")}
          >
            <span className="font-semibold">&ldquo;{activeError.quote}&rdquo;: </span>
            <span>{activeError.problem}</span>
            <span className="font-semibold"> → {activeError.correction}</span>
          </div>
        )}

        {/* Plain accessible & printable error list */}
        <div className="space-y-2">
          <h5 className="text-xs font-semibold text-[var(--text-primary)]">
            Language Notes ({grade.errors.length})
          </h5>
          {grade.errors.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No specific language errors flagged.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {grade.errors.map((err, idx) => (
                <li
                  key={`${err.quote}-${idx}`}
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] px-3 py-2 text-xs",
                  ].join(" ")}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span
                      className={[
                        "rounded-[3px] border px-1.5 py-0.5 text-[10px] font-semibold",
                        "uppercase",
                        getSeverityBadgeClass(err.severity),
                      ].join(" ")}
                    >
                      {err.severity}
                    </span>
                    <span className="font-medium capitalize text-[var(--text-secondary)]">
                      {err.category.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="text-[var(--text-primary)]">
                    <span className="font-semibold">&ldquo;{err.quote}&rdquo;</span> —{" "}
                    {err.problem}{" "}
                    <span className="font-semibold text-[#1B5E20]">→ {err.correction}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 3. Checklists */}
      {checklistRows.length > 0 && (
        <section aria-label="Task checklists" className="space-y-2">
          <h4
            className={[
              "text-xs font-semibold uppercase tracking-wide",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            Task &amp; Structure Checklist
          </h4>
          <ul
            className={[
              "divide-y divide-[var(--exam-panel-border)] rounded-[3px] border",
              "border-[var(--exam-panel-border)]",
            ].join(" ")}
          >
            {checklistRows.map((row, idx) => (
              <li
                key={`${row.label}-${idx}`}
                className="flex items-start gap-2.5 px-3 py-2 text-xs"
              >
                <span
                  aria-hidden="true"
                  className={["mt-0.5 font-bold", getChecklistToneClass(row.status)].join(" ")}
                >
                  {getChecklistSymbol(row.status)}
                </span>
                <div className="space-y-0.5">
                  <p className="font-medium text-[var(--text-primary)]">
                    {row.label}{" "}
                    <span className="sr-only">
                      (
                      {row.status === "yes"
                        ? "met"
                        : row.status === "partly"
                          ? "partly met"
                          : "not met"}
                      )
                    </span>
                  </p>
                  {row.evidence && (
                    <p className="italic text-[var(--text-secondary)]">
                      &ldquo;{row.evidence}&rdquo;
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 4. Dimension scores as horizontal 0-5 bars */}
      {dimensionEntries.length > 0 && (
        <section aria-label="Dimension scores" className="space-y-2.5">
          <h4
            className={[
              "text-xs font-semibold uppercase tracking-wide",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            Diagnostic Dimensions (Explanatory Only)
          </h4>
          <div className="space-y-2">
            {dimensionEntries.map((dim) => {
              const pct = Math.min(100, Math.max(0, (dim.value / 5) * 100));
              return (
                <div key={dim.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">{dim.label}</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {dim.value.toFixed(1)} / 5
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={dim.label}
                    aria-valuemin={0}
                    aria-valuemax={5}
                    aria-valuenow={dim.value}
                    className={[
                      "h-2 w-full overflow-hidden rounded-[3px] border",
                      "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
                    ].join(" ")}
                  >
                    <div className="h-full bg-[#1F3A5F]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. Strengths (max 3) & Priorities (1-3) two-column summary */}
      <section
        aria-label="Strengths and priorities"
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        <div className={subCardCls}>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#1B5E20]">
            Strengths
          </h4>
          <ul className="list-inside list-disc space-y-1 text-xs text-[var(--text-primary)]">
            {grade.strengths.slice(0, 3).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
        <div className={subCardCls}>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#B45309]">
            Priorities
          </h4>
          <ul className="list-inside list-disc space-y-1 text-xs text-[var(--text-primary)]">
            {grade.priorities.slice(0, 3).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* 6. Collapsible Band 6 rewrite */}
      {grade.model_answer && (
        <details className={["print-expand", subCardCls].join(" ")}>
          <summary
            className={[
              "cursor-pointer text-xs font-semibold text-[var(--text-primary)]",
              focusRingCls,
            ].join(" ")}
          >
            Band 6 rewrite (shown after your attempt)
          </summary>
          <p
            className={[
              "mt-3 whitespace-pre-wrap text-sm leading-relaxed",
              "text-[var(--text-primary)]",
            ].join(" ")}
          >
            {grade.model_answer}
          </p>
        </details>
      )}

      {/* 7. Speaking delivery block */}
      {(audioSrc || grade.delivery) && (
        <section aria-label="Speaking delivery" className={[subCardCls, "space-y-3"].join(" ")}>
          <h4
            className={[
              "text-xs font-semibold uppercase tracking-wide",
              "text-[var(--text-secondary)]",
            ].join(" ")}
          >
            Speaking Delivery
          </h4>

          {audioSrc && (
            <audio
              controls
              src={audioSrc}
              aria-label={`${taskLabel} recorded audio`}
              className="w-full"
            />
          )}

          {grade.delivery && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] px-3 py-2",
                  ].join(" ")}
                >
                  <p className="text-[11px] text-[var(--text-secondary)]">WPM</p>
                  <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                    {Math.round(grade.delivery.words_per_minute)}
                  </p>
                </div>
                <div
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] px-3 py-2",
                  ].join(" ")}
                >
                  <p className="text-[11px] text-[var(--text-secondary)]">Fillers</p>
                  <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                    {grade.delivery.filler_count}
                  </p>
                </div>
                <div
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] px-3 py-2",
                  ].join(" ")}
                >
                  <p className="text-[11px] text-[var(--text-secondary)]">Long pauses</p>
                  <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                    {grade.delivery.long_pauses}
                  </p>
                </div>
              </div>

              {grade.delivery.transcript && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Verbatim Transcript
                  </p>
                  <p
                    className={[
                      "rounded-[3px] border border-[var(--exam-panel-border)]",
                      "bg-[var(--bg-surface)] p-3 text-sm leading-relaxed",
                      "text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {renderStyledTranscript(grade.delivery.transcript)}
                  </p>
                </div>
              )}

              {grade.delivery.pronunciation_notes.length > 0 && (
                <ul
                  className={[
                    "list-inside list-disc space-y-1 text-xs",
                    "text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  {grade.delivery.pronunciation_notes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}
    </article>
  );
}
