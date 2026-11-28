"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Minus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getSkillTagMeta } from "@/core";
import type {
  ConstructedTrendSummary,
  DailyActivityDay,
  DifficultyHeatmapCell,
  ErrorLogRow,
  PracticeRecommendation,
  TagStat,
  TaskProgressSeries,
  TaskTypeStandingsResult,
} from "@/core/analytics";
import { TaskFocusSummaryWidget } from "./widget_task_focus_summary";
import { TaskProgressChartWidget } from "./widget_task_progress_chart";

interface MockHistoryEntry {
  sessionId?: string;
  mockId?: string | null;
  label?: string;
  timestampMs?: number;
  completedAt?: number;
  date?: string;
  reading?: number | null;
  writing?: number | null;
  speaking?: number | null;
  overall?: number | null;
}

interface ModuleTimeSummary {
  label: string;
  usedMs: number;
  availableMs: number;
  unansweredCount?: number;
}

interface TimeManagementSummary {
  mockCount?: number;
  totalUsedMs?: number;
  totalAvailableMs?: number;
  unansweredCount?: number;
  modules?: ModuleTimeSummary[];
}

interface LatestBandsSummary {
  overall?: number | null;
  overallLabel?: string;
  isPartial?: boolean;
  reading?: number | null;
  writing?: number | null;
  speaking?: number | null;
  listening?: number | null;
  completedAt?: number | null;
}

interface AnalyticsPayload {
  testDate?: string | null;
  dailyCapMin?: number;
  settings?: {
    testDate?: string | null;
    dailyCapMin?: number;
  };
  latestBands?: LatestBandsSummary | null;
  mockHistory?: MockHistoryEntry[];
  tagStats?: TagStat[];
  difficultyHeatmap?: DifficultyHeatmapCell[];
  heatmap?: DifficultyHeatmapCell[];
  errorLog?: ErrorLogRow[];
  constructedTrends?: ConstructedTrendSummary[];
  activity28d?: DailyActivityDay[];
  dailyActivity?: DailyActivityDay[];
  timeManagement?: TimeManagementSummary | null;
  recommendations?: PracticeRecommendation[];
  taskStandings?: TaskTypeStandingsResult;
  taskProgress?: TaskProgressSeries[];
  dueReviewCount?: number;
}

type ErrorSortKey = "category" | "latestExample" | "count" | "rate" | "lastSeen" | "trend";
type SortDir = "asc" | "desc";

const BAND_Y_TICKS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];

const TASK_TYPE_LABELS: Readonly<Record<string, string>> = {
  complete_the_words: "Complete the Words",
  daily_life: "Read in Daily Life",
  academic_passage: "Academic Passage",
  build_a_sentence: "Build a Sentence",
  write_email: "Write an Email",
  academic_discussion: "Academic Discussion",
  interview: "Take an Interview",
};

const OBJECTIVE_TASK_TYPES = [
  "complete_the_words",
  "daily_life",
  "academic_passage",
  "build_a_sentence",
] as const;

const ERROR_TASK_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "all", label: "All tasks" },
  { value: "write_email", label: "Write an Email" },
  { value: "academic_discussion", label: "Academic Discussion" },
  { value: "interview", label: "Take an Interview" },
];

const ERROR_SEVERITY_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "all", label: "All severities" },
  { value: "major", label: "Major" },
  { value: "moderate", label: "Moderate" },
  { value: "minor", label: "Minor" },
];

function formatTaskLabel(taskType: string): string {
  return TASK_TYPE_LABELS[taskType] ?? taskType.replace(/_/g, " ");
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "0m 0s";
  }
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${secs}s`;
}

function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "—";
  }
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatHalfBand(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val)) {
    return "—";
  }
  return (Math.round(val * 2) / 2).toFixed(1);
}

function formatTagStatMeta(stat: TagStat): string {
  const pct = Math.round(stat.accuracy * 100);
  const medSec = Math.round(stat.medianTimeMs / 1000);
  const tgtSec = Math.round(stat.targetTimeMs / 1000);
  return `${stat.correct}/${stat.attempts} · ${pct}% · median ${medSec} s vs ${tgtSec} s target`;
}

function computeDaysUntil(testDate: string | null | undefined): number | null {
  if (!testDate) {
    return null;
  }
  const parsed = new Date(`${testDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((parsed.getTime() - today.getTime()) / 86_400_000);
}

function buildPracticeHref(params: {
  taskType?: string;
  tag?: string;
  difficulty?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.taskType) {
    qs.set("taskType", params.taskType);
  }
  if (params.tag) {
    qs.set("tag", params.tag);
  }
  if (params.difficulty) {
    qs.set("difficulty", String(params.difficulty));
  }
  const query = qs.toString();
  return query ? `/practice?${query}` : "/practice";
}

/** Sequential single-hue blue ramp (#F5F7FA -> #2F6FB2) with AA contrast text. */
function getHeatmapCellStyle(accuracy: number, attempts: number): React.CSSProperties {
  if (attempts === 0) {
    return { backgroundColor: "#F5F7FA", color: "#475569" };
  }
  const t = Math.min(1, Math.max(0, accuracy));
  const r = Math.round(245 + (47 - 245) * t);
  const g = Math.round(247 + (111 - 247) * t);
  const b = Math.round(250 + (178 - 250) * t);
  return {
    backgroundColor: `rgb(${r}, ${g}, ${b})`,
    color: t >= 0.88 ? "#FFFFFF" : "#0F172A",
  };
}

function trendBadgeClass(trend: ErrorLogRow["trend"]): string {
  switch (trend) {
    case "rising":
      return "border-[#B3261E] text-[#B3261E]";
    case "falling":
      return "border-[#1B5E20] text-[#1B5E20]";
    default:
      return "border-[var(--border-subtle)] text-[var(--text-secondary)]";
  }
}

function severityBadgeClass(severity: "minor" | "moderate" | "major"): string {
  switch (severity) {
    case "major":
      return "border-[#B3261E] text-[#B3261E]";
    case "moderate":
      return "border-[#D97706] text-[#B45309]";
    default:
      return "border-[var(--border-subtle)] text-[var(--text-secondary)]";
  }
}

function trendRank(trend: ErrorLogRow["trend"]): number {
  if (trend === "rising") {
    return 2;
  }
  if (trend === "stable") {
    return 1;
  }
  return 0;
}

function BandCard({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: number | null | undefined;
  sublabel?: string;
}) {
  return (
    <div className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span
          className={[
            "text-xs font-semibold uppercase tracking-wide",
            "text-[var(--text-secondary)]",
          ].join(" ")}
        >
          {label}
        </span>
        <span
          className={[
            "inline-flex items-center gap-1 rounded-[3px] border border-[var(--border-subtle)]",
            "bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-medium",
            "text-[var(--text-secondary)]",
          ].join(" ")}
          title={
            "Estimated from local 2026 TOEFL iBT band mapping tables. " +
            "Not an official ETS score."
          }
        >
          Estimated
          <Info className="h-3 w-3" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
        {formatHalfBand(value)}
      </div>
      {sublabel ? <p className="mt-1 text-xs text-[var(--text-secondary)]">{sublabel}</p> : null}
    </div>
  );
}

/**
 * Diagnostics Dashboard (`UI-UX.md` §7.6): countdown + latest bands + mock history,
 * Strengths/Weaknesses/Speed columns, single-hue blue heatmap, sortable error log
 * with filter chips, time management, 28-day activity, and top 3 recommendations.
 */
export function DashboardView() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [taskFilter, setTaskFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [sortKey, setSortKey] = useState<ErrorSortKey>("count");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/analytics", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Analytics request failed (${res.status})`);
        }
        const json = (await res.json()) as AnalyticsPayload;
        if (active) {
          setData(json);
          setErrorMsg(null);
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load diagnostics");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const testDate = data?.settings?.testDate ?? data?.testDate ?? null;
  const dailyCapMin = data?.settings?.dailyCapMin ?? data?.dailyCapMin ?? 180;
  const daysUntil = computeDaysUntil(testDate);

  const tagStats = useMemo(() => data?.tagStats ?? [], [data]);
  const strengths = useMemo(() => tagStats.filter((s) => s.status === "strength"), [tagStats]);
  const weaknesses = useMemo(() => tagStats.filter((s) => s.status === "weakness"), [tagStats]);
  const speedIssues = useMemo(
    () => tagStats.filter((s) => s.status === "speed_issue"),
    [tagStats],
  );

  const heatmapCells = useMemo(() => data?.difficultyHeatmap ?? data?.heatmap ?? [], [data]);
  const heatmapLookup = useMemo(() => {
    const map = new Map<string, DifficultyHeatmapCell>();
    for (const cell of heatmapCells) {
      map.set(`${cell.taskType}::${cell.difficulty}`, cell);
    }
    return map;
  }, [heatmapCells]);

  const heatmapTaskTypes = useMemo(() => {
    const present = new Set<string>(OBJECTIVE_TASK_TYPES);
    for (const cell of heatmapCells) {
      present.add(cell.taskType);
    }
    return [...present];
  }, [heatmapCells]);

  const mockChartData = useMemo(() => {
    const history = data?.mockHistory ?? [];
    return [...history]
      .sort(
        (a, b) => (a.timestampMs ?? a.completedAt ?? 0) - (b.timestampMs ?? b.completedAt ?? 0),
      )
      .map((entry, idx) => {
        const ts = entry.timestampMs ?? entry.completedAt ?? 0;
        return {
          name: entry.label ?? entry.date ?? (ts > 0 ? formatShortDate(ts) : `Mock ${idx + 1}`),
          reading: entry.reading ?? null,
          writing: entry.writing ?? null,
          speaking: entry.speaking ?? null,
          overall: entry.overall ?? null,
        };
      });
  }, [data]);

  const activityDays = useMemo(() => {
    const raw = data?.activity28d ?? data?.dailyActivity ?? [];
    return raw.map((day) => ({
      ...day,
      shortDate: day.dateKey.slice(5),
      roundedMinutes: Math.round(day.activeMinutes * 10) / 10,
      overCap: dailyCapMin > 0 && day.activeMinutes > dailyCapMin,
    }));
  }, [data, dailyCapMin]);

  const latestActivity = activityDays[activityDays.length - 1];
  const anyOverCap = activityDays.some((d) => d.overCap);
  const todayOverCap = Boolean(latestActivity?.overCap);

  const filteredAndSortedErrorRows = useMemo(() => {
    const rows = data?.errorLog ?? [];
    const mapped = rows
      .map((row) => {
        const matchingInstances = row.instances.filter((inst) => {
          if (taskFilter !== "all" && inst.taskType !== taskFilter) {
            return false;
          }
          if (severityFilter !== "all" && inst.severity !== severityFilter) {
            return false;
          }
          return true;
        });
        if (matchingInstances.length === 0) {
          return null;
        }
        return {
          ...row,
          filteredInstances: matchingInstances,
          filteredCount: matchingInstances.length,
          latestFiltered: matchingInstances[0] ?? row.latestExample,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const mul = sortDir === "asc" ? 1 : -1;
    mapped.sort((a, b) => {
      switch (sortKey) {
        case "category":
          return a.category.localeCompare(b.category) * mul;
        case "latestExample":
          return a.latestFiltered.quote.localeCompare(b.latestFiltered.quote) * mul;
        case "count":
          return (a.filteredCount - b.filteredCount) * mul;
        case "rate":
          return (a.ratePer100Words - b.ratePer100Words) * mul;
        case "lastSeen":
          return (a.latestFiltered.timestampMs - b.latestFiltered.timestampMs) * mul;
        case "trend":
          return (trendRank(a.trend) - trendRank(b.trend)) * mul;
      }
    });
    return mapped;
  }, [data, taskFilter, severityFilter, sortKey, sortDir]);

  function handleSort(col: ErrorSortKey) {
    if (sortKey === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(col);
    setSortDir(col === "category" || col === "latestExample" ? "asc" : "desc");
  }

  function renderSortIcon(col: ErrorSortKey) {
    if (sortKey !== col) {
      return <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-[#1F3A5F]" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#1F3A5F]" aria-hidden="true" />
    );
  }

  function getAriaSort(col: ErrorSortKey): "ascending" | "descending" | "none" {
    if (sortKey !== col) {
      return "none";
    }
    return sortDir === "asc" ? "ascending" : "descending";
  }

  const recommendations = data?.recommendations ?? [];
  const timeMgmt = data?.timeManagement ?? null;
  const panelCls = "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5";

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Diagnostics Dashboard</h1>
        <div className={[panelCls, "text-sm text-[var(--text-secondary)]"].join(" ")}>
          Loading analytics and score history...
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Diagnostics Dashboard</h1>
        <div
          role="alert"
          className={[
            "rounded-[3px] border border-[#B3261E] bg-[var(--bg-surface)] p-5 text-sm",
            "text-[#B3261E]",
          ].join(" ")}
        >
          Unable to load diagnostics: {errorMsg}
        </div>
      </div>
    );
  }

  const latest = data?.latestBands ?? null;

  return (
    <div className="space-y-8">
      {/* Header + Test-date countdown */}
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Diagnostics Dashboard
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Estimated 2026 TOEFL iBT section bands, skill mastery, recurring errors, and targeted
            practice recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/settings"
            className={[
              "inline-flex items-center gap-2 rounded-[3px] border border-[var(--border-subtle)]",
              "bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold hover:border-[#1F3A5F]",
            ].join(" ")}
          >
            <Calendar className="h-4 w-4 text-[#1F3A5F]" aria-hidden="true" />
            {daysUntil === null ? (
              <span>Set test date in Settings</span>
            ) : daysUntil > 0 ? (
              <span>
                {daysUntil} {daysUntil === 1 ? "day" : "days"} to test day
              </span>
            ) : daysUntil === 0 ? (
              <span>0 days to test day</span>
            ) : (
              <span>Test date passed ({testDate}) — update in Settings</span>
            )}
          </Link>

          {typeof data?.dueReviewCount === "number" && data.dueReviewCount > 0 ? (
            <Link
              href="/review"
              className={[
                "inline-flex items-center gap-1.5 rounded-[3px] bg-[#1F3A5F] px-3.5 py-2",
                "text-xs font-semibold text-white hover:bg-[#172C49]",
              ].join(" ")}
            >
              Review Due ({data.dueReviewCount})
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </section>

      {/* Top Row: Latest Estimated Bands + Mock History LineChart */}
      <section aria-labelledby="bands-heading" className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="bands-heading" className="text-base font-semibold text-[var(--text-primary)]">
              Latest Estimated Bands
            </h2>
            {latest?.overallLabel ? (
              <span className="text-xs text-[var(--text-secondary)]">{latest.overallLabel}</span>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <BandCard label="Reading" value={latest?.reading} sublabel="1.0 – 6.0 band scale" />
            <BandCard
              label="Writing"
              value={latest?.writing}
              sublabel="BaS + Email + Discussion"
            />
            <BandCard
              label="Speaking* [interview only]"
              value={latest?.speaking}
              sublabel="Listen & Repeat excluded"
            />
            <BandCard
              label="Overall"
              value={latest?.overall}
              sublabel={
                latest?.isPartial ? "Partial: mean of available sections" : "Mean rounded to 0.5"
              }
            />
          </div>
        </div>

        <div className={[panelCls, "lg:col-span-7"].join(" ")}>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Mock Band History</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Estimated section and overall bands across completed mocks (0.5-step scale).
          </p>
          {mockChartData.length === 0 ? (
            <div
              className={[
                "mt-5 flex h-56 items-center justify-center rounded-[3px] border border-dashed",
                "border-[var(--border-subtle)] text-sm text-[var(--text-secondary)]",
              ].join(" ")}
            >
              Not enough data — complete a mock test to plot score trends.
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={mockChartData}
                  margin={{ top: 8, right: 16, left: -4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis
                    domain={[1, 6]}
                    ticks={BAND_Y_TICKS}
                    width={36}
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: number) => v.toFixed(1)}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="overall"
                    name="Overall"
                    stroke="#1F3A5F"
                    strokeWidth={2.5}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="reading"
                    name="Reading"
                    stroke="#2F6FB2"
                    strokeWidth={2}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="writing"
                    name="Writing"
                    stroke="#0F766E"
                    strokeWidth={2}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="speaking"
                    name="Speaking"
                    stroke="#6D28D9"
                    strokeWidth={2}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Top 3 Work On Most & Top 3 Safest Question Types */}
      {data?.taskStandings ? <TaskFocusSummaryWidget standings={data.taskStandings} /> : null}

      {/* Progress by Question Type LineChart */}
      {data?.taskProgress ? <TaskProgressChartWidget series={data.taskProgress} /> : null}

      {/* Strengths / Weaknesses / Speed issues */}
      <section aria-labelledby="skills-heading" className="space-y-3">
        <h2 id="skills-heading" className="text-base font-semibold text-[var(--text-primary)]">
          Skill Tag Classification
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <SkillColumn
            title={`Strengths (${strengths.length})`}
            subtitle="Wilson 90% lower bound ≥ 0.80 across ≥ 8 attempts."
            toneClass="text-[#1B5E20]"
            stats={strengths}
          />
          <SkillColumn
            title={`Weaknesses (${weaknesses.length})`}
            subtitle="Smoothed accuracy ≤ 65% across ≥ 5 attempts."
            toneClass="text-[#B3261E]"
            stats={weaknesses}
            isWeakness
          />
          <SkillColumn
            title={`Speed issues (${speedIssues.length})`}
            subtitle="Accuracy ≥ 80% with median time > 1.25× target pace."
            toneClass="text-[#B45309]"
            stats={speedIssues}
          />
        </div>
      </section>

      {/* Task-type x Difficulty Heatmap */}
      <section aria-labelledby="heatmap-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="heatmap-heading" className="text-base font-semibold text-[var(--text-primary)]">
            Task-Type &times; Difficulty Accuracy Heatmap
          </h2>
          <span className="text-xs text-[var(--text-secondary)]">
            0% (#F5F7FA) &rarr; 100% (#2F6FB2) · &ldquo;—&rdquo; = 0 attempts
          </span>
        </div>
        <div
          className={[
            "overflow-x-auto rounded-[3px] border border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)]",
          ].join(" ")}
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr
                className={[
                  "border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] uppercase",
                  "text-[var(--text-secondary)]",
                ].join(" ")}
              >
                <th className="px-4 py-3 font-semibold">Task Type</th>
                {[1, 2, 3, 4, 5].map((diff) => (
                  <th key={diff} className="px-4 py-3 text-center font-semibold">
                    Diff {diff}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heatmapTaskTypes.map((taskType) => (
                <tr
                  key={taskType}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                    {formatTaskLabel(taskType)}
                  </td>
                  {[1, 2, 3, 4, 5].map((diff) => {
                    const cell = heatmapLookup.get(`${taskType}::${diff}`);
                    const attempts = cell?.attempts ?? 0;
                    const accuracy = cell?.accuracy ?? 0;
                    const cellStyle = getHeatmapCellStyle(accuracy, attempts);
                    return (
                      <td
                        key={diff}
                        style={cellStyle}
                        className={[
                          "border-l border-[var(--border-subtle)] px-3 py-2.5 text-center",
                          "tabular-nums",
                        ].join(" ")}
                      >
                        {attempts > 0 ? (
                          <div>
                            <div className="font-semibold">{Math.round(accuracy * 100)}%</div>
                            <div className="text-[11px] opacity-85">
                              {cell?.correct ?? 0}/{attempts}
                            </div>
                          </div>
                        ) : (
                          <span className="font-medium">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sortable Error Log Table */}
      <section aria-labelledby="error-log-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="error-log-heading"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Constructed-Response Error Log
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Verified quotes from your Email, Discussion, and Interview responses.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div role="group" aria-label="Filter by task type" className="flex flex-wrap gap-1.5">
              {ERROR_TASK_OPTIONS.map((opt) => {
                const active = taskFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTaskFilter(opt.value)}
                    className={[
                      "rounded-[3px] border px-2.5 py-1 font-medium transition-colors",
                      active
                        ? "border-[#1F3A5F] bg-[#1F3A5F] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] " +
                          "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div role="group" aria-label="Filter by severity" className="flex flex-wrap gap-1.5">
              {ERROR_SEVERITY_OPTIONS.map((opt) => {
                const active = severityFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSeverityFilter(opt.value)}
                    className={[
                      "rounded-[3px] border px-2.5 py-1 font-medium transition-colors",
                      active
                        ? "border-[#1F3A5F] bg-[#1F3A5F] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] " +
                          "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div
          className={[
            "overflow-x-auto rounded-[3px] border border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)]",
          ].join(" ")}
        >
          {filteredAndSortedErrorRows.length === 0 ? (
            <div className="p-6 text-sm text-[var(--text-secondary)]">
              No recorded errors match the current filter.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr
                  className={[
                    "border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] uppercase",
                    "text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  <th aria-sort={getAriaSort("category")} className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("category")}
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      <span>Category</span>
                      {renderSortIcon("category")}
                    </button>
                  </th>
                  <th aria-sort={getAriaSort("latestExample")} className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("latestExample")}
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      <span>Latest Example</span>
                      {renderSortIcon("latestExample")}
                    </button>
                  </th>
                  <th
                    aria-sort={getAriaSort("count")}
                    className="px-4 py-3 text-right font-semibold"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort("count")}
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      <span>Count</span>
                      {renderSortIcon("count")}
                    </button>
                  </th>
                  <th
                    aria-sort={getAriaSort("rate")}
                    className="px-4 py-3 text-right font-semibold"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort("rate")}
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      <span>Rate / 100w</span>
                      {renderSortIcon("rate")}
                    </button>
                  </th>
                  <th aria-sort={getAriaSort("lastSeen")} className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("lastSeen")}
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      <span>Last Seen</span>
                      {renderSortIcon("lastSeen")}
                    </button>
                  </th>
                  <th aria-sort={getAriaSort("trend")} className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("trend")}
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      <span>Trend</span>
                      {renderSortIcon("trend")}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedErrorRows.map((row) => {
                  const isExpanded = Boolean(expandedCategories[row.category]);
                  const ex = row.latestFiltered;
                  return (
                    <React.Fragment key={row.category}>
                      <tr className="border-b border-[var(--border-subtle)]">
                        <td
                          className="px-4 py-3 font-semibold"
                          title={getSkillTagMeta(row.category).description}
                        >
                          {getSkillTagMeta(row.category).label}
                        </td>
                        <td className="max-w-md px-4 py-3">
                          <span className="text-[#B3261E]">&ldquo;{ex.quote}&rdquo;</span>{" "}
                          <span className="text-[var(--text-secondary)]">&rarr;</span>{" "}
                          <span className="font-medium text-[#1B5E20]">{ex.correction}</span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{row.filteredCount}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {row.ratePer100Words.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">
                          {formatShortDate(ex.timestampMs)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={[
                              "inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5",
                              "font-medium capitalize",
                              trendBadgeClass(row.trend),
                            ].join(" ")}
                          >
                            {row.trend === "rising" ? (
                              <TrendingUp className="h-3 w-3" aria-hidden="true" />
                            ) : row.trend === "falling" ? (
                              <TrendingDown className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Minus className="h-3 w-3" aria-hidden="true" />
                            )}
                            {row.trend}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCategories((prev) => ({
                                ...prev,
                                [row.category]: !prev[row.category],
                              }))
                            }
                            aria-expanded={isExpanded}
                            className={[
                              "inline-flex items-center gap-1 font-semibold text-[#1F3A5F]",
                              "hover:underline",
                            ].join(" ")}
                          >
                            {isExpanded ? "Hide" : `View (${row.filteredCount})`}
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                      </tr>
                      {isExpanded ? (
                        <tr
                          className={[
                            "border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                          ].join(" ")}
                        >
                          <td colSpan={7} className="px-6 py-3">
                            <ul className="space-y-2">
                              {row.filteredInstances.map((inst, idx) => (
                                <li
                                  key={`${inst.attemptId}-${idx}`}
                                  className={[
                                    "rounded-[3px] border border-[var(--border-subtle)]",
                                    "bg-[var(--bg-surface)] p-2.5",
                                  ].join(" ")}
                                >
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={[
                                          "rounded-[3px] border px-1.5 py-0.5 text-[11px]",
                                          "font-medium capitalize",
                                          severityBadgeClass(inst.severity),
                                        ].join(" ")}
                                      >
                                        {inst.severity}
                                      </span>
                                      <span className="font-medium text-[var(--text-primary)]">
                                        {formatTaskLabel(inst.taskType)}
                                      </span>
                                      <span className="text-[var(--text-secondary)]">
                                        ({inst.itemId} &bull; {formatShortDate(inst.timestampMs)})
                                      </span>
                                    </div>
                                    <p className="text-[var(--text-secondary)]">{inst.problem}</p>
                                    <div>
                                      <span className="line-through opacity-80">
                                        &ldquo;{inst.quote}&rdquo;
                                      </span>{" "}
                                      &rarr;{" "}
                                      <span className="font-medium text-[#1B5E20]">
                                        {inst.correction}
                                      </span>
                                    </div>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Time Management + 28-day Activity */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className={panelCls}>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#1F3A5F]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Time Management</h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Mock module time used vs available and unanswered items.
          </p>
          {!timeMgmt || (!timeMgmt.modules?.length && !timeMgmt.totalAvailableMs) ? (
            <p className="mt-6 text-sm text-[var(--text-secondary)]">Not enough data</p>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-[3px] border border-[var(--border-subtle)] p-3">
                  <div className="text-xs text-[var(--text-secondary)]">Used / Available</div>
                  <div className="mt-1 font-semibold tabular-nums">
                    {formatDuration(timeMgmt.totalUsedMs ?? 0)} /{" "}
                    {formatDuration(timeMgmt.totalAvailableMs ?? 0)}
                  </div>
                </div>
                <div className="rounded-[3px] border border-[var(--border-subtle)] p-3">
                  <div className="text-xs text-[var(--text-secondary)]">Unanswered</div>
                  <div className="mt-1 font-semibold tabular-nums">
                    {timeMgmt.unansweredCount ?? 0}
                  </div>
                </div>
              </div>
              {timeMgmt.modules && timeMgmt.modules.length > 0 ? (
                <ul className="space-y-2.5 text-xs">
                  {timeMgmt.modules.map((mod) => {
                    const pct =
                      mod.availableMs > 0
                        ? Math.min(100, Math.round((mod.usedMs / mod.availableMs) * 100))
                        : 0;
                    return (
                      <li key={mod.label} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{mod.label}</span>
                          <span className="tabular-nums text-[var(--text-secondary)]">
                            {formatDuration(mod.usedMs)} / {formatDuration(mod.availableMs)}
                            {typeof mod.unansweredCount === "number" && mod.unansweredCount > 0
                              ? ` · ${mod.unansweredCount} blank`
                              : ""}
                          </span>
                        </div>
                        <div
                          className={[
                            "h-2 w-full overflow-hidden rounded-[3px] border",
                            "border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                          ].join(" ")}
                        >
                          <div className="h-full bg-[#1F3A5F]" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          )}
        </div>

        <section
          aria-labelledby="activity-heading"
          className={[panelCls, "lg:col-span-2"].join(" ")}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="activity-heading"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                28-Day Study Activity (Minutes / Day)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Daily cap setting: {dailyCapMin} min/day.
              </p>
            </div>
            {todayOverCap || anyOverCap ? (
              <div
                className={[
                  "inline-flex items-center gap-2 rounded-[3px] border border-[#D97706]",
                  "bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[#B45309]",
                ].join(" ")}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {todayOverCap
                    ? `Today's study time exceeded your ${dailyCapMin}m daily cap.`
                    : `Recent study days exceeded your ${dailyCapMin}m daily cap.`}
                </span>
              </div>
            ) : null}
          </div>

          {activityDays.length === 0 ? (
            <div
              className={[
                "mt-4 flex h-56 items-center justify-center rounded-[3px] border border-dashed",
                "border-[var(--border-subtle)] text-sm text-[var(--text-secondary)]",
              ].join(" ")}
            >
              No study activity recorded yet.
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityDays} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 11 }} interval={3} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  {dailyCapMin > 0 ? (
                    <ReferenceLine
                      y={dailyCapMin}
                      stroke="#D97706"
                      strokeDasharray="4 4"
                      label={{ value: `Cap ${dailyCapMin}m`, position: "right", fontSize: 11 }}
                    />
                  ) : null}
                  <Bar dataKey="roundedMinutes" name="Active Minutes" radius={[2, 2, 0, 0]}>
                    {activityDays.map((entry) => (
                      <Cell key={entry.dateKey} fill={entry.overCap ? "#D97706" : "#2F6FB2"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </section>

      {/* Top 3 Rule-Backed Recommendations */}
      <section aria-labelledby="recs-heading" className="space-y-3">
        <h2 id="recs-heading" className="text-base font-semibold text-[var(--text-primary)]">
          Top Practice Recommendations
        </h2>
        {recommendations.length === 0 ? (
          <div className={[panelCls, "text-sm text-[var(--text-secondary)]"].join(" ")}>
            Complete a practice set or mock test to unlock transparent, rule-backed
            recommendations.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {recommendations.slice(0, 3).map((rec) => (
              <article
                key={rec.id}
                className={[
                  "flex flex-col justify-between rounded-[3px] border",
                  "border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4",
                ].join(" ")}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={[
                        "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                        "px-2 py-0.5 text-[11px] font-medium text-[#1F3A5F]",
                      ].join(" ")}
                    >
                      Rule: {rec.rule}
                    </span>
                    {rec.difficulty ? (
                      <span className="text-xs text-[var(--text-secondary)]">
                        Diff {rec.difficulty}
                      </span>
                    ) : null}
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{rec.title}</h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Task: {formatTaskLabel(rec.taskType)}
                    {rec.tag ? ` · Skill: ${getSkillTagMeta(rec.tag).label}` : ""}
                  </p>
                </div>
                <div className="mt-4">
                  <Link
                    href={buildPracticeHref({
                      taskType: rec.taskType,
                      tag: rec.tag,
                      difficulty: rec.difficulty,
                    })}
                    className={[
                      "inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F3A5F]",
                      "hover:underline",
                    ].join(" ")}
                  >
                    <span>Practise this</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface SkillColumnProps {
  title: string;
  subtitle: string;
  toneClass: string;
  stats: TagStat[];
  isWeakness?: boolean;
}

function SkillColumn({ title, subtitle, toneClass, stats, isWeakness = false }: SkillColumnProps) {
  return (
    <div className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <h3 className={["text-sm font-semibold", toneClass].join(" ")}>{title}</h3>
      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
      {stats.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--text-secondary)]">Not enough data</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {stats.map((stat) => (
            <li
              key={stat.tag}
              className={[
                "flex items-center justify-between gap-2 rounded-[3px] border",
                "border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs",
              ].join(" ")}
            >
              <div className="min-w-0">
                <div
                  className="font-semibold text-[var(--text-primary)]"
                  title={getSkillTagMeta(stat.tag).description}
                >
                  {getSkillTagMeta(stat.tag).label}
                </div>
                <div className="text-[var(--text-secondary)]">{formatTagStatMeta(stat)}</div>
              </div>
              <Link
                href={buildPracticeHref({
                  taskType: stat.taskTypes[0],
                  tag: stat.tag,
                  difficulty: isWeakness ? (stat.smoothedAccuracy < 0.45 ? 2 : 3) : undefined,
                })}
                className="shrink-0 font-semibold text-[#1F3A5F] hover:underline"
              >
                Practise
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
