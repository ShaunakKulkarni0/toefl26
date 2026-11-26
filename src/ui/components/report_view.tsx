"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Info,
  Loader2,
  Printer,
  RefreshCw,
  XCircle,
} from "lucide-react";
import type {
  GradeResult,
  Item,
  MockPlan,
  MockScoreReport,
  PracticeRecommendation,
  ReadingItem,
} from "@/core";

/** Props for the Mock Score Report component. */
export interface ReportViewProps {
  sessionId: string;
}

interface GradeJobInfo {
  id: string;
  status: string;
  error?: string;
}

interface ReportSessionPayload {
  title: string;
  completedAtMs: number | null;
  report: MockScoreReport | null;
  plan: MockPlan | null;
  itemsById: Record<string, Item>;
  stage2Items: ReadingItem[];
  answers: Record<string, unknown>;
  gradeJobs: Record<string, GradeJobInfo>;
  audioByQuestion: Record<string, string>;
}

const BAND_TOOLTIP_TEXT =
  "Estimate based on ETS's published structure and scoring guides. " +
  "Overall band is partial because Speaking includes Take an Interview only.";

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function formatBand(band: number | null | undefined): string {
  return typeof band === "number" && Number.isFinite(band) ? band.toFixed(1) : "—";
}

function normalizePayload(rawInput: unknown): ReportSessionPayload {
  const raw = asRecord(rawInput) ?? {};
  const session = asRecord(raw.session) ?? raw;
  const plan =
    (raw.plan as MockPlan | undefined) ?? (session.plan as MockPlan | undefined) ?? null;
  const report =
    (raw.report as MockScoreReport | undefined) ??
    (session.report as MockScoreReport | undefined) ??
    null;

  const itemsByIdRaw = asRecord(raw.itemsById) ?? {};
  const itemsById: Record<string, Item> = {};
  for (const [k, v] of Object.entries(itemsByIdRaw)) {
    const rec = asRecord(v);
    if (rec && typeof rec.id === "string") {
      itemsById[k] = rec as unknown as Item;
    }
  }
  if (plan) {
    for (const item of plan.reading.routerItems) {
      itemsById[item.id] = item;
    }
    for (const item of plan.writing.buildASentenceItems) {
      itemsById[item.id] = item;
    }
    itemsById[plan.writing.emailItem.id] = plan.writing.emailItem;
    itemsById[plan.writing.academicDiscussionItem.id] = plan.writing.academicDiscussionItem;
    itemsById[plan.speaking.interviewItem.id] = plan.speaking.interviewItem;
  }
  const stage2Items = Array.isArray(raw.stage2Items)
    ? (raw.stage2Items as ReadingItem[])
    : Array.isArray(session.stage2Items)
      ? (session.stage2Items as ReadingItem[])
      : [];
  for (const item of stage2Items) {
    itemsById[item.id] = item;
  }

  const gradeJobs: Record<string, GradeJobInfo> = {};
  const jobsSource = raw.gradeJobs ?? session.gradeJobs ?? raw.grades;
  if (Array.isArray(jobsSource)) {
    for (const entry of jobsSource) {
      const rec = asRecord(entry);
      if (rec && typeof rec.id === "string") {
        const key =
          (rec.taskKey as string | undefined) ?? (rec.itemId as string | undefined) ?? rec.id;
        gradeJobs[key] = {
          id: rec.id,
          status: typeof rec.status === "string" ? rec.status : "completed",
          error: typeof rec.error === "string" ? rec.error : undefined,
        };
      }
    }
  } else {
    const jobsRec = asRecord(jobsSource);
    if (jobsRec) {
      for (const [k, v] of Object.entries(jobsRec)) {
        const rec = asRecord(v);
        if (rec && typeof rec.id === "string") {
          gradeJobs[k] = {
            id: rec.id,
            status: typeof rec.status === "string" ? rec.status : "completed",
            error: typeof rec.error === "string" ? rec.error : undefined,
          };
        }
      }
    }
  }

  const answers = asRecord(session.answers ?? raw.answers) ?? {};
  const speakingAns = asRecord(answers.speaking);
  const audioRaw = asRecord(raw.audioByQuestion) ?? asRecord(speakingAns?.audioIds) ?? {};
  const audioByQuestion: Record<string, string> = {};
  for (const [k, v] of Object.entries(audioRaw)) {
    if (typeof v === "string") {
      audioByQuestion[k] = v;
    } else {
      const rec = asRecord(v);
      if (rec && typeof rec.id === "string") {
        audioByQuestion[k] = rec.id;
      }
    }
  }

  const title =
    (plan?.title as string | undefined) ??
    (session.title as string | undefined) ??
    "Mock Test Score Report";
  const completedAtMs = typeof session.completedAtMs === "number" ? session.completedAtMs : null;

  return {
    title,
    completedAtMs,
    report,
    plan,
    itemsById,
    stage2Items,
    answers,
    gradeJobs,
    audioByQuestion,
  };
}

function buildPracticeHref(rec: PracticeRecommendation): string {
  const params = new URLSearchParams();
  if (rec.taskType) {
    params.set("taskType", rec.taskType);
  }
  if (rec.tag) {
    params.set("tag", rec.tag);
  }
  if (typeof rec.difficulty === "number") {
    params.set("difficulty", String(rec.difficulty));
  }
  const qs = params.toString();
  return qs ? `/practice?${qs}` : "/practice";
}

/**
 * Full Mock Score Report viewer with band summary, adaptive Reading review,
 * Writing & Speaking rubric diagnostics, retry grading triggers, Practice links,
 * Print/PDF, and JSON export.
 */
export function ReportView({ sessionId }: ReportViewProps) {
  const [data, setData] = useState<ReportSessionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingGradeId, setRetryingGradeId] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [showTooltip, setShowTooltip] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to load report (${res.status}).`);
      }
      const json: unknown = await res.json();
      setData(normalizePayload(json));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load mock report.");
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  async function handleRetryGrading(gradeId: string) {
    setRetryingGradeId(gradeId);
    setRetryError(null);
    try {
      const res = await fetch(`/api/grade/${gradeId}/retry`, { method: "POST" });
      if (!res.ok) {
        throw new Error(`Retry grading failed (${res.status}).`);
      }
      await loadReport();
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setRetryingGradeId(null);
    }
  }

  function handleExportJson() {
    if (!data?.report) {
      return;
    }
    const blob = new Blob([JSON.stringify(data.report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `toefl26-report-${sessionId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const readingTaskBreakdown = useMemo(() => {
    if (!data?.report?.reading) {
      return [];
    }
    const totals = new Map<
      ReadingItem["type"],
      { correct: number; total: number; items: number }
    >();
    for (const entry of data.report.reading.questionReview) {
      if (entry.isUnscored) {
        continue;
      }
      const prev = totals.get(entry.taskType) ?? { correct: 0, total: 0, items: 0 };
      totals.set(entry.taskType, {
        correct: prev.correct + entry.correct,
        total: prev.total + entry.total,
        items: prev.items + 1,
      });
    }
    return Array.from(totals.entries()).map(([taskType, stats]) => ({
      taskType,
      ...stats,
    }));
  }, [data]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" aria-hidden="true" />
          <span>Loading score report...</span>
        </div>
      </div>
    );
  }

  if (error || !data || !data.report) {
    return (
      <div
        role="alert"
        className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
      >
        <p className="font-semibold">Score report unavailable</p>
        <p>{error ?? "This session does not have a completed score report yet."}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadReport()}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Reload
          </button>
          <Link
            href="/mock"
            className={[
              "rounded-lg border border-red-400 bg-white px-3 py-1.5 text-xs",
              "font-semibold text-red-900",
            ].join(" ")}
          >
            Back to Mock Tests
          </Link>
        </div>
      </div>
    );
  }

  const { report, itemsById, answers, gradeJobs, audioByQuestion } = data;
  const writingAns = asRecord(answers.writing);
  const basAnswers = asRecord(writingAns?.buildASentence) ?? {};
  const emailResponse = typeof writingAns?.email === "string" ? writingAns.email : "";
  const adResponse =
    typeof writingAns?.academicDiscussion === "string" ? writingAns.academicDiscussion : "";
  const readingAns = asRecord(answers.reading);
  const ctwAnswers = asRecord(readingAns?.completeTheWords) ?? {};
  const speakingAns = asRecord(answers.speaking);
  const speakingTranscripts = asRecord(speakingAns?.transcripts) ?? {};

  const sectionCardCls = [
    "space-y-5 rounded-xl border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] p-6 shadow-sm",
  ].join(" ");

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
            TOEFL26 Diagnostic Score Report
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            {data.title}
          </h1>
          {data.completedAtMs && (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Completed on {new Date(data.completedAtMs).toLocaleString()}
            </p>
          )}
        </div>

        <div data-print-hide="true" className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className={[
              "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]",
              "bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold",
              "text-[var(--text-primary)] hover:border-[var(--accent)]",
            ].join(" ")}
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className={[
              "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]",
              "bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold",
              "text-[var(--text-primary)] hover:border-[var(--accent)]",
            ].join(" ")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Report JSON</span>
          </button>
          <Link
            href="/mock"
            className={[
              "rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white",
              "hover:opacity-95",
            ].join(" ")}
          >
            All Mocks
          </Link>
        </div>
      </header>

      {retryError && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900"
        >
          {retryError}
        </div>
      )}

      {/* Band Summary Cards */}
      <section
        aria-label="Estimated band summary"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div
          className={[
            "relative rounded-xl border-2 border-[var(--accent)] bg-[var(--bg-surface)] p-5",
            "shadow-sm",
          ].join(" ")}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
              Estimated Overall
            </span>
            <button
              type="button"
              aria-label="About estimated bands"
              aria-expanded={showTooltip}
              onClick={() => setShowTooltip((prev) => !prev)}
              className={[
                "rounded p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-[var(--text-primary)]">
            {formatBand(report.overall.band)}
            <span className="ml-1.5 text-sm font-medium text-[var(--text-secondary)]">/ 6.0</span>
          </p>
          <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
            {report.overall.isPartial
              ? "Partial (Speaking: Interview only; no Listening)"
              : "Estimated Band"}
          </p>
          {showTooltip && (
            <div
              role="note"
              className={[
                "mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                "p-2.5 text-xs text-[var(--text-secondary)]",
              ].join(" ")}
            >
              {BAND_TOOLTIP_TEXT}
            </div>
          )}
        </div>

        <BandSummaryCard
          label="Reading"
          band={report.reading?.band ?? null}
          detail={
            report.reading
              ? `${report.reading.totals.scoredCorrect}/${report.reading.totals.scoredTotal} ` +
                "scored"
              : "Not completed"
          }
        />
        <BandSummaryCard
          label="Writing"
          band={report.writing?.band ?? null}
          detail={
            report.writing
              ? `BaS ${report.writing.buildASentence.correct}/` +
                `${report.writing.buildASentence.total}`
              : "Not completed"
          }
        />
        <BandSummaryCard
          label="Speaking (Partial)"
          band={report.speaking?.band ?? null}
          detail={
            report.speaking
              ? `Interview ${report.speaking.interview.rawTotal}/` +
                `${report.speaking.interview.maxRawTotal}`
              : "Not completed"
          }
        />
      </section>

      {/* What to practise next (Top 3 weaknesses) */}
      <section
        aria-label="What to practise next"
        className={[
          "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
          "p-6 shadow-sm",
        ].join(" ")}
      >
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">What to practise next</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Top 3 priority areas identified from accuracy, pacing, and rubric errors.
        </p>
        {report.recommendations.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            No critical weaknesses detected in this session.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {report.recommendations.slice(0, 3).map((rec, idx) => (
              <div
                key={rec.id}
                className={[
                  "flex flex-col justify-between rounded-lg border border-[var(--border-subtle)]",
                  "bg-[var(--bg-canvas)] p-4",
                ].join(" ")}
              >
                <div>
                  <span
                    className={[
                      "text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]",
                    ].join(" ")}
                  >
                    Priority #{idx + 1}
                  </span>
                  <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {rec.title}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{rec.rule}</p>
                </div>
                <Link
                  href={buildPracticeHref(rec)}
                  className={[
                    "mt-3 inline-flex items-center gap-1 text-xs font-semibold",
                    "text-[var(--accent)] hover:underline print:hidden",
                  ].join(" ")}
                >
                  <span>Practise this now</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Reading Section */}
      {report.reading && (
        <section aria-label="Reading section details" className={sectionCardCls}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[var(--text-primary)]">Reading Section</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Module 1 time: {formatDuration(report.reading.timings.routerMs)} · Module 2 time:{" "}
                {formatDuration(report.reading.timings.stage2Ms)} · Total:{" "}
                {formatDuration(report.reading.timings.totalMs)}
              </p>
            </div>
            <span
              className={[
                "rounded-full px-3 py-1 text-xs font-semibold",
                report.reading.path === "upper"
                  ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                  : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
              ].join(" ")}
            >
              {report.reading.path === "upper"
                ? "Upper module reached: band ceiling 6.0"
                : "Lower module reached: capped band ceiling"}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {readingTaskBreakdown.map((row) => (
              <div
                key={row.taskType}
                className={[
                  "rounded-lg border border-[var(--border-subtle)]",
                  "bg-[var(--bg-canvas)] p-3.5",
                ].join(" ")}
              >
                <p className="text-xs font-semibold uppercase text-[var(--text-secondary)]">
                  {row.taskType.replaceAll("_", " ")}
                </p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                  {row.correct} / {row.total}
                </p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Per-Question & Item Review
            </h3>
            {report.reading.questionReview.map((entry) => {
              const item = itemsById[entry.itemId];
              return (
                <details
                  key={`${entry.module}-${entry.itemId}`}
                  className={[
                    "rounded-lg border border-[var(--border-subtle)]",
                    "bg-[var(--bg-canvas)] p-4",
                  ].join(" ")}
                >
                  <summary
                    className={[
                      "flex cursor-pointer flex-wrap items-center justify-between gap-2",
                      "text-sm font-semibold text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    <span>
                      [{entry.module === "router" ? "Module 1" : "Module 2"}]{" "}
                      {entry.taskType.replaceAll("_", " ")} · {entry.correct}/{entry.total}
                      {entry.isUnscored ? " (Unscored pretest)" : ""}
                    </span>
                    <span className="text-xs font-normal text-[var(--text-secondary)]">
                      {formatDuration(entry.timeSpentMs)}
                    </span>
                  </summary>

                  <div
                    className={[
                      "mt-3 space-y-3 border-t border-[var(--border-subtle)] pt-3 text-xs",
                    ].join(" ")}
                  >
                    {entry.taskType === "complete_the_words" &&
                      item?.type === "complete_the_words" && (
                        <div className="space-y-2">
                          <p className="text-[var(--text-secondary)]">{item.text}</p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {entry.details.map((d, gIdx) => {
                              const given = Array.isArray(ctwAnswers[entry.itemId])
                                ? String((ctwAnswers[entry.itemId] as unknown[])[gIdx] ?? "")
                                : "";
                              return (
                                <div
                                  key={d.id}
                                  className={[
                                    "rounded border border-[var(--border-subtle)]",
                                    "bg-[var(--bg-surface)] p-2",
                                  ].join(" ")}
                                >
                                  <span className="font-semibold">Gap {gIdx + 1}: </span>
                                  <span
                                    className={d.isCorrect ? "text-emerald-700" : "text-red-700"}
                                  >
                                    {given || "—"} ({d.isCorrect ? "Correct" : "Incorrect"})
                                  </span>
                                  {d.tags.length > 0 && (
                                    <span
                                      className={[
                                        "ml-2 text-[10px] text-[var(--text-secondary)]",
                                      ].join(" ")}
                                    >
                                      [{d.tags.join(", ")}]
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    {entry.taskType !== "complete_the_words" &&
                      (item?.type === "daily_life" || item?.type === "academic_passage") && (
                        <div className="space-y-3">
                          {item.questions.map((q) => {
                            const detail = entry.details.find((d) => d.id === q.id);
                            return (
                              <div
                                key={q.id}
                                className={[
                                  "space-y-1.5 rounded border border-[var(--border-subtle)]",
                                  "bg-[var(--bg-surface)] p-3",
                                ].join(" ")}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="font-semibold text-[var(--text-primary)]">
                                    {q.stem}
                                  </p>
                                  {detail?.isCorrect ? (
                                    <CheckCircle2
                                      className="h-4 w-4 shrink-0 text-emerald-600"
                                      aria-label="Correct"
                                    />
                                  ) : (
                                    <XCircle
                                      className="h-4 w-4 shrink-0 text-red-600"
                                      aria-label="Incorrect"
                                    />
                                  )}
                                </div>
                                <p>
                                  Your answer: <strong>{detail?.chosen ?? "Unanswered"}</strong> ·
                                  Correct key: <strong>{q.answer}</strong>
                                </p>
                                <p className="text-[var(--text-secondary)]">{q.explanation}</p>
                                {q.distractor_rationale && (
                                  <ul
                                    className={[
                                      "list-disc space-y-0.5 pl-4",
                                      "text-[var(--text-secondary)]",
                                    ].join(" ")}
                                  >
                                    {Object.entries(q.distractor_rationale).map(
                                      ([optKey, rationale]) =>
                                        rationale ? (
                                          <li key={optKey}>
                                            <strong>{optKey}:</strong> {String(rationale)}
                                          </li>
                                        ) : null,
                                    )}
                                  </ul>
                                )}
                                {detail && detail.tags.length > 0 && (
                                  <div className="flex flex-wrap gap-1 pt-1">
                                    {detail.tags.map((tag) => (
                                      <span
                                        key={tag}
                                        className={[
                                          "rounded bg-[var(--bg-canvas)] px-2 py-0.5",
                                          "text-[10px] font-medium",
                                          "text-[var(--text-secondary)]",
                                        ].join(" ")}
                                      >
                                        {tag}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      )}

      {/* Writing Section */}
      {report.writing && (
        <section aria-label="Writing section details" className={sectionCardCls}>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Writing Section</h2>

          {/* Build a Sentence */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Build a Sentence ({report.writing.buildASentence.correct} /{" "}
              {report.writing.buildASentence.total})
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {report.writing.buildASentence.perItem.map((entry, idx) => {
                const item = itemsById[entry.itemId];
                const placed = Array.isArray(basAnswers[entry.itemId])
                  ? (basAnswers[entry.itemId] as (string | null)[])
                      .filter((x): x is string => typeof x === "string")
                      .join(" ")
                  : "";
                const target = item?.type === "build_a_sentence" ? item.answer.join(" ") : "";
                return (
                  <div
                    key={entry.itemId}
                    className={[
                      "rounded-lg border border-[var(--border-subtle)]",
                      "bg-[var(--bg-canvas)] p-3 text-xs",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Item {idx + 1}</span>
                      <span
                        className={
                          entry.isCorrect
                            ? "font-semibold text-emerald-700"
                            : "font-semibold text-red-700"
                        }
                      >
                        {entry.isCorrect ? "Correct" : "Incorrect"}
                      </span>
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">Yours: {placed || "—"}</p>
                    {target && <p className="mt-0.5 text-[var(--text-primary)]">Key: {target}</p>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Email */}
          {report.writing.email && (
            <ConstructedWritingCard
              title="Write an Email"
              response={emailResponse}
              grade={report.writing.email.grade}
              timeSpentMs={report.writing.email.timeSpentMs}
              job={
                gradeJobs[report.writing.email.itemId] ?? gradeJobs.write_email ?? gradeJobs.email
              }
              retryingGradeId={retryingGradeId}
              onRetry={handleRetryGrading}
            />
          )}

          {/* Academic Discussion */}
          {report.writing.academicDiscussion && (
            <ConstructedWritingCard
              title="Academic Discussion"
              response={adResponse}
              grade={report.writing.academicDiscussion.grade}
              timeSpentMs={report.writing.academicDiscussion.timeSpentMs}
              job={
                gradeJobs[report.writing.academicDiscussion.itemId] ??
                gradeJobs.academic_discussion
              }
              retryingGradeId={retryingGradeId}
              onRetry={handleRetryGrading}
            />
          )}
        </section>
      )}

      {/* Speaking Section */}
      {report.speaking && (
        <section aria-label="Speaking section details" className={sectionCardCls}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-[var(--text-primary)]">
                Speaking (Partial) — Take an Interview
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Total Interview Score: {report.speaking.interview.rawTotal} /{" "}
                {report.speaking.interview.maxRawTotal}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {report.speaking.interview.questionScores.map((qScore) => {
              const interviewItem = itemsById[report.speaking?.interview.itemId ?? ""];
              const qPrompt =
                interviewItem?.type === "interview"
                  ? interviewItem.questions.find((q) => q.n === qScore.questionN)?.text
                  : undefined;
              const audioId = audioByQuestion[String(qScore.questionN)];
              const job =
                gradeJobs[`interview_q${qScore.questionN}`] ??
                gradeJobs[`q${qScore.questionN}`] ??
                gradeJobs[String(qScore.questionN)];
              const gradeRec = qScore.grade as unknown as Record<string, unknown> | null;
              const transcript =
                (typeof gradeRec?.transcript === "string" ? gradeRec.transcript : null) ??
                (typeof speakingTranscripts[String(qScore.questionN)] === "string"
                  ? String(speakingTranscripts[String(qScore.questionN)])
                  : null);

              return (
                <article
                  key={qScore.questionN}
                  className={[
                    "space-y-3 rounded-lg border border-[var(--border-subtle)]",
                    "bg-[var(--bg-canvas)] p-4",
                  ].join(" ")}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Question {qScore.questionN}
                      {qPrompt ? `: ${qPrompt}` : ""}
                    </h3>
                    <span
                      className={[
                        "rounded bg-[var(--bg-surface)] px-2.5 py-1 text-xs",
                        "font-semibold text-[var(--accent)]",
                      ].join(" ")}
                    >
                      Score:{" "}
                      {qScore.rubricScore !== null ? `${qScore.rubricScore} / 5` : "Pending"}
                    </span>
                  </div>

                  {audioId && (
                    <audio
                      controls
                      src={`/api/audio/${audioId}`}
                      aria-label={`Speaking question ${qScore.questionN} playback`}
                      className="w-full"
                    />
                  )}

                  {job?.status === "failed" && (
                    <FailedGradeBanner
                      error={job.error}
                      busy={retryingGradeId === job.id}
                      onRetry={() => void handleRetryGrading(job.id)}
                    />
                  )}

                  {transcript && (
                    <div
                      className={[
                        "rounded border border-[var(--border-subtle)]",
                        "bg-[var(--bg-surface)] p-3 text-xs",
                      ].join(" ")}
                    >
                      <p className="font-semibold text-[var(--text-secondary)]">
                        Verbatim Transcript
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-[var(--text-primary)]">
                        {transcript}
                      </p>
                    </div>
                  )}

                  {qScore.grade && (
                    <div className="space-y-3 text-xs">
                      {qScore.grade.delivery && (
                        <div className="grid grid-cols-3 gap-2">
                          <div
                            className={[
                              "rounded border border-[var(--border-subtle)]",
                              "bg-[var(--bg-surface)] p-2",
                            ].join(" ")}
                          >
                            <span className="block text-[10px] text-[var(--text-secondary)]">
                              Words / Min
                            </span>
                            <span className="font-semibold">
                              {qScore.grade.delivery.words_per_minute}
                            </span>
                          </div>
                          <div
                            className={[
                              "rounded border border-[var(--border-subtle)]",
                              "bg-[var(--bg-surface)] p-2",
                            ].join(" ")}
                          >
                            <span className="block text-[10px] text-[var(--text-secondary)]">
                              Filler Count
                            </span>
                            <span className="font-semibold">
                              {qScore.grade.delivery.filler_count}
                            </span>
                          </div>
                          <div
                            className={[
                              "rounded border border-[var(--border-subtle)]",
                              "bg-[var(--bg-surface)] p-2",
                            ].join(" ")}
                          >
                            <span className="block text-[10px] text-[var(--text-secondary)]">
                              Long Pauses
                            </span>
                            <span className="font-semibold">
                              {qScore.grade.delivery.long_pauses}
                            </span>
                          </div>
                        </div>
                      )}

                      <GradeFeedbackDetails grade={qScore.grade} />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

interface BandSummaryCardProps {
  label: string;
  band: number | null;
  detail: string;
}

function BandSummaryCard({ label, band, detail }: BandSummaryCardProps) {
  return (
    <div
      className={[
        "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
        "p-5 shadow-sm",
      ].join(" ")}
    >
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
        {label}
      </span>
      <p className="mt-2 text-3xl font-bold tabular-nums text-[var(--text-primary)]">
        {formatBand(band)}
        <span className="ml-1.5 text-sm font-medium text-[var(--text-secondary)]">/ 6.0</span>
      </p>
      <p className="mt-1 text-xs text-[var(--text-secondary)]">{detail}</p>
    </div>
  );
}

interface FailedGradeBannerProps {
  error?: string;
  busy: boolean;
  onRetry: () => void;
}

function FailedGradeBanner({ error, busy, onRetry }: FailedGradeBannerProps) {
  return (
    <div
      role="alert"
      className={[
        "flex flex-wrap items-center justify-between gap-2 rounded-lg border",
        "border-red-300 bg-red-50 p-3 text-xs text-red-900",
      ].join(" ")}
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{error || "Automated grading failed for this response."}</span>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onRetry}
        className={[
          "inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5",
          "font-semibold text-white hover:bg-red-800 disabled:opacity-50",
        ].join(" ")}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
        <span>{busy ? "Retrying..." : "Retry Grading"}</span>
      </button>
    </div>
  );
}

interface ConstructedWritingCardProps {
  title: string;
  response: string;
  grade: GradeResult | null;
  timeSpentMs: number;
  job?: GradeJobInfo;
  retryingGradeId: string | null;
  onRetry: (gradeId: string) => Promise<void>;
}

function ConstructedWritingCard({
  title,
  response,
  grade,
  timeSpentMs,
  job,
  retryingGradeId,
  onRetry,
}: ConstructedWritingCardProps) {
  return (
    <article
      className={[
        "space-y-4 rounded-lg border border-[var(--border-subtle)]",
        "bg-[var(--bg-canvas)] p-4",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Time used: {formatDuration(timeSpentMs)}
          </p>
        </div>
        <span
          className={[
            "rounded bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold",
            "text-[var(--accent)]",
          ].join(" ")}
        >
          Holistic Score: {grade ? `${grade.rubric_score} / 5` : "Pending"}
        </span>
      </div>

      {job?.status === "failed" && (
        <FailedGradeBanner
          error={job.error}
          busy={retryingGradeId === job.id}
          onRetry={() => void onRetry(job.id)}
        />
      )}

      {response && (
        <div
          className={[
            "rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
            "p-3 text-xs",
          ].join(" ")}
        >
          <p className="font-semibold text-[var(--text-secondary)]">Your Response</p>
          <p className="mt-1 whitespace-pre-wrap text-[var(--text-primary)]">{response}</p>
        </div>
      )}

      {grade && <GradeFeedbackDetails grade={grade} />}
    </article>
  );
}

function GradeFeedbackDetails({ grade }: { grade: GradeResult }) {
  const gradeRec = grade as unknown as Record<string, unknown>;
  const checklist = Array.isArray(gradeRec.checklist)
    ? (gradeRec.checklist as Array<Record<string, unknown>>)
    : [];
  const modelAnswer =
    typeof gradeRec.model_answer === "string"
      ? gradeRec.model_answer
      : typeof gradeRec.sample_response === "string"
        ? gradeRec.sample_response
        : null;
  const priorities = Array.isArray(gradeRec.priorities)
    ? (gradeRec.priorities as string[])
    : Array.isArray(gradeRec.improvements)
      ? (gradeRec.improvements as string[])
      : [];

  return (
    <div className="space-y-3 text-xs">
      {/* Sub-dimensions */}
      {grade.dimension_scores && Object.keys(grade.dimension_scores).length > 0 && (
        <div className="grid gap-2 sm:grid-cols-3">
          {Object.entries(grade.dimension_scores).map(([dim, score]) => (
            <div
              key={dim}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
            >
              <span className="block capitalize text-[var(--text-secondary)]">
                {dim.replaceAll("_", " ")}
              </span>
              <span className="font-semibold text-[var(--text-primary)]">{score} / 5</span>
            </div>
          ))}
        </div>
      )}

      {/* Checklist */}
      {checklist.length > 0 && (
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <p className="font-semibold text-[var(--text-primary)]">Checklist</p>
          <ul className="mt-1.5 space-y-1">
            {checklist.map((c, idx) => (
              <li key={idx} className="flex items-center gap-1.5">
                {c.met ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                )}
                <span>{String(c.criterion ?? c.label ?? `Criterion ${idx + 1}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Quoted Errors */}
      {grade.errors && grade.errors.length > 0 && (
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <p className="font-semibold text-[var(--text-primary)]">Quoted Errors & Corrections</p>
          <ul className="mt-1.5 space-y-1.5">
            {grade.errors.map((err, idx) => (
              <li key={idx}>
                <span className="line-through text-red-700">&ldquo;{err.quote}&rdquo;</span> &rarr;{" "}
                <span className="font-semibold text-emerald-700">
                  &ldquo;{err.correction}&rdquo;
                </span>
                {err.problem && (
                  <span className="ml-1.5 text-[var(--text-secondary)]">({err.problem})</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Strengths & Priorities */}
      <div className="grid gap-3 sm:grid-cols-2">
        {grade.strengths && grade.strengths.length > 0 && (
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">Strengths</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
              {grade.strengths.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        {priorities.length > 0 && (
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <p className="font-semibold text-amber-800 dark:text-amber-300">Priorities</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
              {priorities.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Model Answer */}
      {modelAnswer && (
        <details
          className={[
            "rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3",
          ].join(" ")}
        >
          <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
            View Model Answer
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-[var(--text-secondary)]">{modelAnswer}</p>
        </details>
      )}
    </div>
  );
}
