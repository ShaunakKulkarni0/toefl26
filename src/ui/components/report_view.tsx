"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Info,
  Loader2,
  Printer,
  RotateCcw,
  XCircle,
} from "lucide-react";
import {
  getSkillTagMeta,
  type Item,
  type MockPlan,
  type MockScoreReport,
  type PracticeRecommendation,
  type ReadingItem,
} from "@/core";
import { AnnotatedResponseWidget } from "@/ui/components/widget_annotated_response";

/** Props for the Mock Score Report component. */
export interface ReportViewProps {
  sessionId: string;
}

type ReportTabId = "reading" | "writing" | "speaking" | "next_steps";

interface GradeJobInfo {
  id: string;
  status: string;
  model?: string;
  error?: string;
}

interface GraderStatusInfo {
  mode: "gemini" | "fake";
  model: string;
  hasApiKey: boolean;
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
  graderStatus: GraderStatusInfo | null;
  audioByQuestion: Record<string, string>;
}

const BAND_TOOLTIP_TEXT =
  "Estimate based on ETS's published structure and scoring guides. " +
  "Speaking includes Take an Interview only; overall band is partial.";

const REPORT_TABS: ReadonlyArray<{ id: ReportTabId; label: string }> = [
  { id: "reading", label: "Reading" },
  { id: "writing", label: "Writing" },
  { id: "speaking", label: "Speaking" },
  { id: "next_steps", label: "Next steps" },
];

const TASK_LABELS: Readonly<Record<string, string>> = {
  complete_the_words: "Complete the Words",
  daily_life: "Read in Daily Life",
  academic_passage: "Academic Passage",
};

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

function formatHalfBand(band: number | null | undefined): string {
  if (typeof band !== "number" || !Number.isFinite(band)) {
    return "—";
  }
  const rounded = Math.round(band * 2) / 2;
  return rounded.toFixed(1);
}

function isJobPending(job: GradeJobInfo | undefined): boolean {
  if (!job) {
    return false;
  }
  return (
    job.status === "pending" ||
    job.status === "queued" ||
    job.status === "running" ||
    job.status === "grading"
  );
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
          model: typeof rec.model === "string" ? rec.model : undefined,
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
            model: typeof rec.model === "string" ? rec.model : undefined,
            error: typeof rec.error === "string" ? rec.error : undefined,
          };
        }
      }
    }
  }

  const graderStatusRec = asRecord(raw.graderStatus);
  const graderStatus: GraderStatusInfo | null = graderStatusRec
    ? {
        mode: graderStatusRec.mode === "gemini" ? "gemini" : "fake",
        model:
          typeof graderStatusRec.model === "string" ? graderStatusRec.model : "fake-grader-v1",
        hasApiKey: Boolean(graderStatusRec.hasApiKey),
      }
    : null;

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
    graderStatus,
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

function deriveReadingSubtype(
  moduleName: string,
  isUnscored: boolean,
  details: ReadonlyArray<{ tags: readonly string[] }>,
): string {
  if (isUnscored) {
    return "Pretest (unscored)";
  }
  const tagSet = new Set<string>();
  for (const d of details) {
    for (const tag of d.tags) {
      tagSet.add(tag);
    }
  }
  const tags = Array.from(tagSet);
  const modLabel = moduleName === "router" ? "Module 1" : "Module 2";
  if (tags.length > 0) {
    return `${modLabel} · ${tags
      .slice(0, 2)
      .map((t) => getSkillTagMeta(t).label)
      .join(", ")}`;
  }
  return modLabel;
}

/**
 * Full Mock Score Report viewer (`UI-UX.md` §7.5) with four estimated band tiles,
 * tabbed Reading/Writing/Speaking/Next steps diagnostics that expand cleanly in print,
 * AnnotatedResponseWidget integration, retry grading triggers, and JSON export.
 */
export function ReportView({ sessionId }: ReportViewProps) {
  const [data, setData] = useState<ReportSessionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ReportTabId>("reading");
  const [retryingGradeId, setRetryingGradeId] = useState<string | null>(null);
  const [regradingAll, setRegradingAll] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [openTooltipId, setOpenTooltipId] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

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
      const res = await fetch(`/api/grade/${gradeId}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      if (!res.ok) {
        const errBody = asRecord(await res.json().catch(() => null));
        const errMsg =
          typeof errBody?.error === "string"
            ? errBody.error
            : `Retry grading failed (${res.status}).`;
        throw new Error(errMsg);
      }
      await loadReport();
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setRetryingGradeId(null);
    }
  }

  async function handleRegradeAll(onlyFake: boolean) {
    if (!data) {
      return;
    }
    const targetIds = Array.from(
      new Set(
        Object.values(data.gradeJobs)
          .filter((j) => (onlyFake ? j.model === "fake-grader-v1" : true))
          .map((j) => j.id),
      ),
    );
    if (targetIds.length === 0) {
      return;
    }
    setRegradingAll(true);
    setRetryError(null);
    try {
      for (const gradeId of targetIds) {
        const res = await fetch(`/api/grade/${gradeId}/retry`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true }),
        });
        if (!res.ok) {
          const errBody = asRecord(await res.json().catch(() => null));
          const errMsg =
            typeof errBody?.error === "string"
              ? errBody.error
              : `Re-grading failed (${res.status}).`;
          throw new Error(errMsg);
        }
      }
      await loadReport();
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : "Re-grading failed.");
    } finally {
      setRegradingAll(false);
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

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") {
      return;
    }
    e.preventDefault();
    const nextIdx =
      e.key === "ArrowRight"
        ? (idx + 1) % REPORT_TABS.length
        : (idx - 1 + REPORT_TABS.length) % REPORT_TABS.length;
    const target = REPORT_TABS[nextIdx];
    if (target) {
      setActiveTab(target.id);
    }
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

  const panelCls = "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5";
  const subCardCls =
    "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5";
  const btnOutlineCls = [
    "inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]",
    "hover:border-[#1F3A5F]",
  ].join(" ");

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-5 w-5 animate-spin text-[#1F3A5F]" aria-hidden="true" />
          <span>Loading score report...</span>
        </div>
      </div>
    );
  }

  if (error || !data || !data.report) {
    return (
      <div
        role="alert"
        className={[
          "space-y-3 rounded-[3px] border border-[#B3261E] bg-[var(--bg-surface)] p-5",
          "text-sm text-[var(--text-primary)]",
        ].join(" ")}
      >
        <p className="font-semibold text-[#B3261E]">Score report unavailable</p>
        <p className="text-[var(--text-secondary)]">
          {error ?? "This session does not have a completed score report yet."}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadReport()}
            className="rounded-[3px] bg-[#1F3A5F] px-3 py-1.5 text-xs font-semibold text-white"
          >
            Reload
          </button>
          <Link href="/mock" className={btnOutlineCls}>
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

  const emailJob = report.writing?.email
    ? (gradeJobs[report.writing.email.itemId] ?? gradeJobs.write_email ?? gradeJobs.email)
    : undefined;
  const adJob = report.writing?.academicDiscussion
    ? (gradeJobs[report.writing.academicDiscussion.itemId] ?? gradeJobs.academic_discussion)
    : undefined;

  const isWritingPending = Boolean(
    report.writing &&
    ((report.writing.email && !report.writing.email.grade && emailJob?.status !== "failed") ||
      (report.writing.academicDiscussion &&
        !report.writing.academicDiscussion.grade &&
        adJob?.status !== "failed") ||
      isJobPending(emailJob) ||
      isJobPending(adJob) ||
      (emailJob && retryingGradeId === emailJob.id) ||
      (adJob && retryingGradeId === adJob.id)),
  );

  const isSpeakingPending = Boolean(
    report.speaking &&
    report.speaking.interview.questionScores.some((qs) => {
      const job =
        gradeJobs[`interview_q${qs.questionN}`] ??
        gradeJobs[`q${qs.questionN}`] ??
        gradeJobs[String(qs.questionN)];
      return (
        (qs.grade === null && qs.rubricScore === null && job?.status !== "failed") ||
        isJobPending(job) ||
        Boolean(job && retryingGradeId === job.id)
      );
    }),
  );

  const isOverallPending = report.overall.band === null && (isWritingPending || isSpeakingPending);

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#1F3A5F]">
            TOEFL26 Diagnostic Score Report
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {data.title}
          </h1>
          {data.completedAtMs && (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Completed on {new Date(data.completedAtMs).toLocaleString()}
            </p>
          )}
        </div>

        <div data-print-hide="true" className="flex flex-wrap items-center gap-2 print:hidden">
          {Object.keys(gradeJobs).length > 0 && (
            <button
              type="button"
              disabled={regradingAll || retryingGradeId !== null}
              onClick={() => void handleRegradeAll(false)}
              className={[btnOutlineCls, "disabled:cursor-not-allowed disabled:opacity-60"].join(
                " ",
              )}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{regradingAll ? "Re-grading…" : "Re-grade All"}</span>
            </button>
          )}
          <button type="button" onClick={() => window.print()} className={btnOutlineCls}>
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
          <button type="button" onClick={handleExportJson} className={btnOutlineCls}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Report JSON</span>
          </button>
          <Link
            href="/mock"
            className={[
              "rounded-[3px] bg-[#1F3A5F] px-3 py-1.5 text-xs font-semibold text-white",
              "hover:bg-[#172C49]",
            ].join(" ")}
          >
            All Mocks
          </Link>
        </div>
      </header>

      {retryError && (
        <div
          role="alert"
          className={[
            "rounded-[3px] border border-[#B3261E] bg-[var(--bg-surface)] p-3 text-xs",
            "text-[#B3261E]",
          ].join(" ")}
        >
          {retryError}
        </div>
      )}

      {Object.values(gradeJobs).some((job) => job.model === "fake-grader-v1") && (
        <div
          data-print-hide="true"
          className={[
            "flex flex-wrap items-center justify-between gap-3 rounded-[3px] border",
            "border-[#D97706] bg-[#D97706]/10 px-4 py-3 text-xs text-[var(--text-primary)]",
            "print:hidden",
          ].join(" ")}
        >
          {data.graderStatus?.mode === "gemini" ? (
            <>
              <span>
                Some responses in this report were graded offline with{" "}
                <code className="font-mono font-semibold">fake-grader-v1</code>.
              </span>
              <button
                type="button"
                disabled={regradingAll || retryingGradeId !== null}
                onClick={() => void handleRegradeAll(true)}
                className={[
                  "rounded-[3px] bg-[#1F3A5F] px-3.5 py-1.5 text-xs font-semibold text-white",
                  "hover:bg-[#172C49] disabled:cursor-not-allowed disabled:opacity-60",
                ].join(" ")}
              >
                {regradingAll ? "Re-grading with Gemini…" : "Re-grade all with Gemini"}
              </button>
            </>
          ) : (
            <>
              <span>
                Some responses in this report were graded offline with{" "}
                <code className="font-mono font-semibold">fake-grader-v1</code> because{" "}
                <code className="font-mono font-semibold">GEMINI_API_KEY</code> is not configured.
              </span>
              <Link
                href="/settings"
                className="font-semibold text-[#1F3A5F] underline underline-offset-2"
              >
                Configure Gemini in Settings
              </Link>
            </>
          )}
        </div>
      )}

      {/* Top: Four Estimated Band Tiles */}
      <section
        aria-label="Estimated band summary"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <BandTile
          id="reading"
          label="Reading"
          band={report.reading?.band ?? null}
          detail={
            report.reading
              ? `${report.reading.totals.scoredCorrect}/${report.reading.totals.scoredTotal} ` +
                "scored"
              : "Not completed"
          }
          pending={false}
          tooltipOpen={openTooltipId === "reading"}
          onToggleTooltip={() =>
            setOpenTooltipId((prev) => (prev === "reading" ? null : "reading"))
          }
        />
        <BandTile
          id="writing"
          label="Writing"
          band={report.writing?.band ?? null}
          detail={
            report.writing
              ? `BaS ${report.writing.buildASentence.correct}/` +
                `${report.writing.buildASentence.total}`
              : "Not completed"
          }
          pending={isWritingPending}
          tooltipOpen={openTooltipId === "writing"}
          onToggleTooltip={() =>
            setOpenTooltipId((prev) => (prev === "writing" ? null : "writing"))
          }
        />
        <BandTile
          id="speaking"
          label="Speaking*"
          subLabel="[interview only]"
          band={report.speaking?.band ?? null}
          detail={
            report.speaking
              ? `Interview ${report.speaking.interview.rawTotal}/` +
                `${report.speaking.interview.maxRawTotal}`
              : "Not completed"
          }
          pending={isSpeakingPending}
          tooltipOpen={openTooltipId === "speaking"}
          onToggleTooltip={() =>
            setOpenTooltipId((prev) => (prev === "speaking" ? null : "speaking"))
          }
        />
        <BandTile
          id="overall"
          label="Overall"
          band={report.overall.band}
          detail={
            report.overall.isPartial
              ? "Partial (Interview only; no Listening)"
              : "Estimated Composite"
          }
          pending={isOverallPending}
          emphasized
          tooltipOpen={openTooltipId === "overall"}
          onToggleTooltip={() =>
            setOpenTooltipId((prev) => (prev === "overall" ? null : "overall"))
          }
        />
      </section>

      {/* 4 Tabs */}
      <div className="space-y-5">
        <div
          role="tablist"
          aria-label="Score report sections"
          data-print-hide="true"
          className={[
            "flex flex-wrap border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]",
            "print:hidden",
          ].join(" ")}
        >
          {REPORT_TABS.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={[
                  "border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors",
                  selected
                    ? "border-[#1F3A5F] bg-[var(--bg-canvas)] text-[#1F3A5F]"
                    : "border-transparent text-[var(--text-secondary)] " +
                      "hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Panel 1: Reading */}
        <section
          id="panel-reading"
          role="tabpanel"
          aria-labelledby="tab-reading"
          className={[
            panelCls,
            "print-expand space-y-5",
            activeTab === "reading" ? "block" : "hidden print:block",
          ].join(" ")}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Reading Section</h2>
              {report.reading && (
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {report.reading.path === "upper"
                    ? "Module 1 performance routed you to the upper Module 2 (1.0–6.0 ceiling)."
                    : "Module 1 performance routed you to the lower Module 2 (capped ceiling)."}
                </p>
              )}
            </div>
            {report.reading && (
              <div
                className={[
                  "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  "px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]",
                ].join(" ")}
              >
                Path: {report.reading.path === "upper" ? "Upper" : "Lower"}
              </div>
            )}
          </div>

          {!report.reading ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Reading section was not completed in this session.
            </p>
          ) : (
            <>
              {/* Module times used & task breakdown */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className={subCardCls}>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--text-secondary)]">
                    Module 1 Time
                  </p>
                  <p
                    className={[
                      "mt-1 text-sm font-semibold tabular-nums",
                      "text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {formatDuration(report.reading.timings.routerMs)}
                  </p>
                </div>
                <div className={subCardCls}>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--text-secondary)]">
                    Module 2 Time
                  </p>
                  <p
                    className={[
                      "mt-1 text-sm font-semibold tabular-nums",
                      "text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {formatDuration(report.reading.timings.stage2Ms)}
                  </p>
                </div>
                <div className={subCardCls}>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--text-secondary)]">
                    Total Reading Time
                  </p>
                  <p
                    className={[
                      "mt-1 text-sm font-semibold tabular-nums",
                      "text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {formatDuration(report.reading.timings.totalMs)}
                  </p>
                </div>
              </div>

              {readingTaskBreakdown.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-3">
                  {readingTaskBreakdown.map((row) => (
                    <div key={row.taskType} className={subCardCls}>
                      <p className="text-xs font-semibold text-[var(--text-secondary)]">
                        {TASK_LABELS[row.taskType] ?? row.taskType.replaceAll("_", " ")}
                      </p>
                      <p
                        className={[
                          "mt-1 text-base font-bold tabular-nums",
                          "text-[var(--text-primary)]",
                        ].join(" ")}
                      >
                        {row.correct} / {row.total}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Expandable Question Table */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Question Review
                </h3>
                <div
                  className={[
                    "overflow-x-auto rounded-[3px] border border-[var(--border-subtle)]",
                  ].join(" ")}
                >
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr
                        className={[
                          "border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                          "uppercase text-[var(--text-secondary)]",
                        ].join(" ")}
                      >
                        <th className="px-3 py-2.5 font-semibold">Task</th>
                        <th className="px-3 py-2.5 font-semibold">Subtype</th>
                        <th className="px-3 py-2.5 font-semibold">Result</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.reading.questionReview.map((entry) => {
                        const rowKey = `${entry.module}-${entry.itemId}`;
                        const isExpanded = Boolean(expandedRows[rowKey]);
                        const item = itemsById[entry.itemId];
                        const taskName =
                          TASK_LABELS[entry.taskType] ?? entry.taskType.replaceAll("_", " ");
                        const subtype = deriveReadingSubtype(
                          entry.module,
                          entry.isUnscored,
                          entry.details,
                        );
                        return (
                          <React.Fragment key={rowKey}>
                            <tr
                              className={[
                                "border-b border-[var(--border-subtle)]",
                                "hover:bg-[var(--bg-canvas)]",
                              ].join(" ")}
                            >
                              <td className="px-3 py-2.5 font-medium text-[var(--text-primary)]">
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setExpandedRows((prev) => ({
                                      ...prev,
                                      [rowKey]: !prev[rowKey],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1.5 text-left"
                                >
                                  {isExpanded ? (
                                    <ChevronDown
                                      className="h-3.5 w-3.5 shrink-0 print:hidden"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ChevronRight
                                      className="h-3.5 w-3.5 shrink-0 print:hidden"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>{taskName}</span>
                                </button>
                              </td>
                              <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                                {subtype}
                              </td>
                              <td className="px-3 py-2.5 font-semibold tabular-nums">
                                <span
                                  className={
                                    entry.correct === entry.total
                                      ? "text-[#1B5E20]"
                                      : "text-[var(--text-primary)]"
                                  }
                                >
                                  {entry.correct} / {entry.total}
                                </span>
                              </td>
                              <td
                                className={[
                                  "px-3 py-2.5 text-right tabular-nums",
                                  "text-[var(--text-secondary)]",
                                ].join(" ")}
                              >
                                {formatDuration(entry.timeSpentMs)}
                              </td>
                            </tr>

                            <tr
                              className={[
                                "print-expand border-b border-[var(--border-subtle)]",
                                "bg-[var(--bg-canvas)]",
                                isExpanded ? "" : "hidden print:table-row",
                              ].join(" ")}
                            >
                              <td colSpan={4} className="px-4 py-3">
                                {entry.taskType === "complete_the_words" &&
                                  item?.type === "complete_the_words" && (
                                    <div className="space-y-2.5">
                                      <p
                                        className={[
                                          "text-xs leading-relaxed",
                                          "text-[var(--text-secondary)]",
                                        ].join(" ")}
                                      >
                                        {item.text}
                                      </p>
                                      <div className="grid gap-2 sm:grid-cols-2">
                                        {entry.details.map((d, gIdx) => {
                                          const rawArr = ctwAnswers[entry.itemId];
                                          const given = Array.isArray(rawArr)
                                            ? String((rawArr as unknown[])[gIdx] ?? "")
                                            : "";
                                          return (
                                            <div
                                              key={d.id}
                                              className={[
                                                "rounded-[3px] border p-2",
                                                "border-[var(--border-subtle)]",
                                                "bg-[var(--bg-surface)]",
                                              ].join(" ")}
                                            >
                                              <span className="font-semibold">
                                                Gap {gIdx + 1}:{" "}
                                              </span>
                                              <span
                                                className={
                                                  d.isCorrect ? "text-[#1B5E20]" : "text-[#B3261E]"
                                                }
                                              >
                                                {given || "—"} (
                                                {d.isCorrect ? "Correct" : "Incorrect"})
                                              </span>
                                              {d.tags.length > 0 && (
                                                <span
                                                  title={d.tags
                                                    .map((t) => getSkillTagMeta(t).description)
                                                    .join(" ")}
                                                  className={[
                                                    "ml-2 text-[10px]",
                                                    "text-[var(--text-secondary)]",
                                                  ].join(" ")}
                                                >
                                                  [
                                                  {d.tags
                                                    .map((t) => getSkillTagMeta(t).label)
                                                    .join(", ")}
                                                  ]
                                                </span>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}

                                {entry.taskType !== "complete_the_words" &&
                                  (item?.type === "daily_life" ||
                                    item?.type === "academic_passage") && (
                                    <div className="space-y-2.5">
                                      {item.questions.map((q) => {
                                        const detail = entry.details.find((d) => d.id === q.id);
                                        return (
                                          <div
                                            key={q.id}
                                            className={[
                                              "space-y-1.5 rounded-[3px] border p-3",
                                              "border-[var(--border-subtle)]",
                                              "bg-[var(--bg-surface)]",
                                            ].join(" ")}
                                          >
                                            <div
                                              className={[
                                                "flex items-start justify-between gap-2",
                                              ].join(" ")}
                                            >
                                              <p
                                                className={[
                                                  "font-semibold text-[var(--text-primary)]",
                                                ].join(" ")}
                                              >
                                                {q.stem}
                                              </p>
                                              {detail?.isCorrect ? (
                                                <CheckCircle2
                                                  className="h-4 w-4 shrink-0 text-[#1B5E20]"
                                                  aria-label="Correct"
                                                />
                                              ) : (
                                                <XCircle
                                                  className="h-4 w-4 shrink-0 text-[#B3261E]"
                                                  aria-label="Incorrect"
                                                />
                                              )}
                                            </div>
                                            <p>
                                              Your answer:{" "}
                                              <strong>{detail?.chosen ?? "Unanswered"}</strong> ·
                                              Key: <strong>{q.answer}</strong>
                                            </p>
                                            <p className="text-[var(--text-secondary)]">
                                              {q.explanation}
                                            </p>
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
                                                        <strong>{optKey}:</strong>{" "}
                                                        {String(rationale)}
                                                      </li>
                                                    ) : null,
                                                )}
                                              </ul>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                              </td>
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Panel 2: Writing */}
        <section
          id="panel-writing"
          role="tabpanel"
          aria-labelledby="tab-writing"
          className={[
            panelCls,
            "print-expand space-y-6",
            activeTab === "writing" ? "block" : "hidden print:block",
          ].join(" ")}
        >
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Writing Section</h2>

          {!report.writing ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Writing section was not completed in this session.
            </p>
          ) : (
            <>
              {/* BaS item comparison list */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Build a Sentence ({report.writing.buildASentence.correct} /{" "}
                  {report.writing.buildASentence.total})
                </h3>
                <ul
                  className={[
                    "divide-y divide-[var(--border-subtle)] rounded-[3px] border",
                    "border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  ].join(" ")}
                >
                  {report.writing.buildASentence.perItem.map((entry, idx) => {
                    const item = itemsById[entry.itemId];
                    const rawPlaced = basAnswers[entry.itemId];
                    const placed = Array.isArray(rawPlaced)
                      ? (rawPlaced as unknown[])
                          .filter((x): x is string => typeof x === "string")
                          .join(" ")
                      : "";
                    const target = item?.type === "build_a_sentence" ? item.answer.join(" ") : "";
                    return (
                      <li key={entry.itemId} className="space-y-1 px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Item {idx + 1}
                          </span>
                          <span
                            className={
                              entry.isCorrect
                                ? "font-semibold text-[#1B5E20]"
                                : "font-semibold text-[#B3261E]"
                            }
                          >
                            {entry.isCorrect ? "Correct" : "Incorrect"}
                          </span>
                        </div>
                        <p className="text-[var(--text-secondary)]">
                          Yours:{" "}
                          <span className="text-[var(--text-primary)]">{placed || "—"}</span>
                        </p>
                        {target && (
                          <p className="text-[var(--text-secondary)]">
                            Key: <span className="text-[var(--text-primary)]">{target}</span>
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Email */}
              {report.writing.email && (
                <div className="space-y-2">
                  <p className="text-xs text-[var(--text-secondary)]">
                    Time spent: {formatDuration(report.writing.email.timeSpentMs)}
                  </p>
                  <AnnotatedResponseWidget
                    taskLabel="Write an Email"
                    responseText={emailResponse}
                    grade={report.writing.email.grade}
                    model={emailJob?.model}
                    status={
                      emailJob && (retryingGradeId === emailJob.id || regradingAll)
                        ? "pending"
                        : emailJob?.status
                    }
                    errorMessage={emailJob?.error}
                    onRetry={emailJob ? () => void handleRetryGrading(emailJob.id) : undefined}
                  />
                </div>
              )}

              {/* Academic Discussion */}
              {report.writing.academicDiscussion && (
                <div className="space-y-2">
                  <p className="text-xs text-[var(--text-secondary)]">
                    Time spent: {formatDuration(report.writing.academicDiscussion.timeSpentMs)}
                  </p>
                  <AnnotatedResponseWidget
                    taskLabel="Academic Discussion"
                    responseText={adResponse}
                    grade={report.writing.academicDiscussion.grade}
                    model={adJob?.model}
                    status={
                      adJob && (retryingGradeId === adJob.id || regradingAll)
                        ? "pending"
                        : adJob?.status
                    }
                    errorMessage={adJob?.error}
                    onRetry={adJob ? () => void handleRetryGrading(adJob.id) : undefined}
                  />
                </div>
              )}
            </>
          )}
        </section>

        {/* Panel 3: Speaking */}
        {(() => {
          const speakingWasSkipped = Boolean(
            report.speaking &&
            report.speaking.band === null &&
            report.speaking.interview.questionScores.every((q) => q.grade === null) &&
            Object.keys(audioByQuestion).length === 0 &&
            !Object.keys(gradeJobs).some((k) => k.startsWith("interview_") || k.startsWith("q")),
          );
          return (
            <section
              id="panel-speaking"
              role="tabpanel"
              aria-labelledby="tab-speaking"
              className={[
                panelCls,
                "print-expand space-y-5",
                activeTab === "speaking" ? "block" : "hidden print:block",
              ].join(" ")}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                    Speaking* (Interview only)
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Take an Interview only; Listen &amp; Repeat is not assessed.
                  </p>
                </div>
                {report.speaking && !speakingWasSkipped && (
                  <span
                    className={[
                      "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                      "px-3 py-1.5 text-xs font-semibold tabular-nums text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    Raw total: {report.speaking.interview.rawTotal} /{" "}
                    {report.speaking.interview.maxRawTotal}
                  </span>
                )}
              </div>

              {!report.speaking || speakingWasSkipped ? (
                <div className={subCardCls}>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Speaking section was skipped in this session. Your Reading and Writing scores
                    are included in your partial overall band estimate.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {report.speaking.interview.questionScores.map((qScore) => {
                    const interviewItem = itemsById[report.speaking?.interview.itemId ?? ""];
                    const qPrompt =
                      interviewItem?.type === "interview"
                        ? interviewItem.questions.find((q) => q.n === qScore.questionN)?.text
                        : undefined;
                    const audioId = audioByQuestion[String(qScore.questionN)];
                    const audioSrc = audioId ? `/api/audio/${audioId}` : undefined;
                    const job =
                      gradeJobs[`interview_q${qScore.questionN}`] ??
                      gradeJobs[`q${qScore.questionN}`] ??
                      gradeJobs[String(qScore.questionN)];
                    const gradeRec = qScore.grade as unknown as Record<string, unknown> | null;
                    const transcript =
                      qScore.grade?.delivery?.transcript ??
                      (typeof gradeRec?.transcript === "string" ? gradeRec.transcript : null) ??
                      (typeof speakingTranscripts[String(qScore.questionN)] === "string"
                        ? String(speakingTranscripts[String(qScore.questionN)])
                        : "");

                    const label = qPrompt
                      ? `Question ${qScore.questionN}: ${qPrompt}`
                      : `Question ${qScore.questionN}`;

                    return (
                      <AnnotatedResponseWidget
                        key={qScore.questionN}
                        taskLabel={label}
                        responseText={transcript}
                        grade={qScore.grade}
                        model={job?.model}
                        audioSrc={audioSrc}
                        status={
                          job && (retryingGradeId === job.id || regradingAll)
                            ? "pending"
                            : job?.status
                        }
                        errorMessage={job?.error}
                        onRetry={job ? () => void handleRetryGrading(job.id) : undefined}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()}

        {/* Panel 4: Next steps */}
        <section
          id="panel-next_steps"
          role="tabpanel"
          aria-labelledby="tab-next_steps"
          className={[
            panelCls,
            "print-expand space-y-4",
            activeTab === "next_steps" ? "block" : "hidden print:block",
          ].join(" ")}
        >
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Next steps</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Top 3 priority weaknesses identified from accuracy, pacing, and rubric feedback.
            </p>
          </div>

          {report.recommendations.length === 0 ? (
            <div className={subCardCls}>
              <p className="text-sm text-[var(--text-secondary)]">
                No critical weaknesses detected in this session.
              </p>
              <Link
                href="/practice"
                className={[
                  "mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1F3A5F]",
                  "hover:underline print:hidden",
                ].join(" ")}
              >
                <span>Open Practice</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {report.recommendations.slice(0, 3).map((rec, idx) => (
                <article
                  key={rec.id}
                  className={[subCardCls, "flex flex-col justify-between space-y-3"].join(" ")}
                >
                  <div className="space-y-1.5">
                    <span
                      className={[
                        "text-[11px] font-semibold uppercase tracking-wide text-[#1F3A5F]",
                      ].join(" ")}
                    >
                      Priority #{idx + 1}
                    </span>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {rec.title}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">{rec.rule}</p>
                  </div>
                  <Link
                    href={buildPracticeHref(rec)}
                    className={[
                      "inline-flex w-fit items-center gap-1.5 rounded-[3px] bg-[#1F3A5F]",
                      "px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172C49]",
                      "print:hidden",
                    ].join(" ")}
                  >
                    <span>Practise this</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

interface BandTileProps {
  id: string;
  label: string;
  subLabel?: string;
  band: number | null;
  detail: string;
  pending: boolean;
  emphasized?: boolean;
  tooltipOpen: boolean;
  onToggleTooltip: () => void;
}

function BandTile({
  id,
  label,
  subLabel,
  band,
  detail,
  pending,
  emphasized = false,
  tooltipOpen,
  onToggleTooltip,
}: BandTileProps) {
  return (
    <div
      className={[
        "rounded-[3px] bg-[var(--bg-surface)] p-4",
        emphasized ? "border-2 border-[#1F3A5F]" : "border border-[var(--border-subtle)]",
      ].join(" ")}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <span
            className={[
              "text-xs font-semibold uppercase tracking-wide",
              "text-[var(--text-primary)]",
            ].join(" ")}
          >
            {label}
          </span>
          {subLabel && (
            <span className="ml-1 text-[11px] text-[var(--text-secondary)]">{subLabel}</span>
          )}
        </div>
        <div className="relative flex items-center gap-1">
          <span
            className={[
              "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
              "px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]",
            ].join(" ")}
          >
            Estimated
          </span>
          <button
            type="button"
            aria-label={`About ${label} estimated band`}
            aria-expanded={tooltipOpen}
            aria-controls={`band-tip-${id}`}
            onClick={onToggleTooltip}
            className={[
              "rounded-[3px] p-0.5 text-[var(--text-secondary)]",
              "hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {pending && band === null ? (
        <div role="status" aria-label={`${label} grading pending`} className="mt-3 space-y-1.5">
          <div
            className={[
              "h-8 w-24 animate-pulse rounded-[3px] border border-[var(--border-subtle)]",
              "bg-[var(--bg-canvas)]",
            ].join(" ")}
          />
          <p className="text-xs text-[var(--text-secondary)]">Grading…</p>
        </div>
      ) : (
        <div className="mt-2">
          <p className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
            {formatHalfBand(band)}
            <span className="ml-1 text-xs font-medium text-[var(--text-secondary)]">/ 6.0</span>
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {pending ? `${detail} · Grading…` : detail}
          </p>
        </div>
      )}

      {tooltipOpen && (
        <p
          id={`band-tip-${id}`}
          role="note"
          className={[
            "mt-2.5 rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
            "p-2 text-[11px] leading-relaxed text-[var(--text-secondary)]",
          ].join(" ")}
        >
          {BAND_TOOLTIP_TEXT}
        </p>
      )}
    </div>
  );
}
