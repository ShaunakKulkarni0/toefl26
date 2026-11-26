"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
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
import type {
  ConstructedTrendSummary,
  DailyActivityDay,
  DifficultyHeatmapCell,
  ErrorLogRow,
  PracticeRecommendation,
  TagStat,
} from "@/core/analytics";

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
  dueReviewCount?: number;
}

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

function formatTaskLabel(taskType: string): string {
  return TASK_TYPE_LABELS[taskType] ?? taskType.replace(/_/g, " ");
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m 0s";
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${secs}s`;
}

function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function computeDaysUntil(testDate: string | null | undefined): number | null {
  if (!testDate) return null;
  const parsed = new Date(`${testDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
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
  if (params.taskType) qs.set("taskType", params.taskType);
  if (params.tag) qs.set("tag", params.tag);
  if (params.difficulty) qs.set("difficulty", String(params.difficulty));
  const query = qs.toString();
  return query ? `/practice?${query}` : "/practice";
}

function heatmapCellColor(accuracy: number, attempts: number): string {
  if (attempts === 0) {
    return "bg-slate-50 text-[var(--text-secondary)] dark:bg-slate-900/40";
  }
  if (accuracy >= 0.85) {
    return "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200";
  }
  if (accuracy >= 0.65) {
    return "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200";
  }
  return "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200";
}

function trendBadgeClass(trend: ErrorLogRow["trend"]): string {
  switch (trend) {
    case "rising":
      return "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200";
    case "falling":
      return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200";
    default:
      return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
  }
}

function severityBadgeClass(severity: "minor" | "moderate" | "major"): string {
  switch (severity) {
    case "major":
      return "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200";
    case "moderate":
      return "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200";
    default:
      return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
  }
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
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]">
          {label}
        </span>
        <span
          className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
          title="Estimated from local 2026 TOEFL iBT band mapping tables. Not an official ETS score."
        >
          Estimated
          <Info className="h-3 w-3" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-2 text-2xl font-bold tabular-nums">
        {typeof value === "number" ? value.toFixed(1) : "—"}
      </div>
      {sublabel ? <p className="mt-1 text-xs text-[var(--text-secondary)]">{sublabel}</p> : null}
    </div>
  );
}

/**
 * Diagnostics Dashboard view displaying estimated bands, mock history, skill classifications,
 * difficulty heatmap, filterable error log, time management, 28d activity, and recommendations.
 */
export function DashboardView() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [taskFilter, setTaskFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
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

  const filteredErrorRows = useMemo(() => {
    const rows = data?.errorLog ?? [];
    return rows
      .map((row) => {
        const matchingInstances = row.instances.filter((inst) => {
          if (taskFilter !== "all" && inst.taskType !== taskFilter) return false;
          if (severityFilter !== "all" && inst.severity !== severityFilter) return false;
          return true;
        });
        if (matchingInstances.length === 0) return null;
        return {
          ...row,
          filteredInstances: matchingInstances,
          filteredCount: matchingInstances.length,
          latestFiltered: matchingInstances[0] ?? row.latestExample,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [data, taskFilter, severityFilter]);

  const recommendations = data?.recommendations ?? [];
  const timeMgmt = data?.timeManagement ?? null;

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Diagnostics Dashboard</h1>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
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
          className="rounded-lg border border-rose-300 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
        >
          Unable to load diagnostics: {errorMsg}
        </div>
      </div>
    );
  }

  const latest = data?.latestBands ?? null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Diagnostics Dashboard</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Estimated 2026 TOEFL iBT section bands, skill mastery, recurring errors, and targeted
            practice recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/settings"
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium hover:border-[var(--accent)]"
          >
            <Calendar className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            {daysUntil === null ? (
              <span>Set test date in Settings</span>
            ) : daysUntil > 0 ? (
              <span>
                <strong>{daysUntil}</strong> day{daysUntil === 1 ? "" : "s"} until test ({testDate}
                )
              </span>
            ) : daysUntil === 0 ? (
              <span>Test day is today ({testDate})</span>
            ) : (
              <span>Test date passed ({testDate}) — update in Settings</span>
            )}
          </Link>

          {typeof data?.dueReviewCount === "number" && data.dueReviewCount > 0 ? (
            <Link
              href="/review"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-sm font-medium text-white hover:opacity-90"
            >
              Review Due ({data.dueReviewCount})
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </section>

      {/* Latest Estimated Bands */}
      <section aria-labelledby="bands-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="bands-heading" className="text-lg font-semibold">
            Latest Estimated Bands
          </h2>
          {latest?.overallLabel ? (
            <span className="text-xs text-[var(--text-secondary)]">{latest.overallLabel}</span>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <BandCard
            label="Overall (Estimated)"
            value={latest?.overall}
            sublabel={
              latest?.isPartial
                ? "Partial: mean of available sections (Listening not assessed)"
                : "Mean of assessed sections rounded to 0.5"
            }
          />
          <BandCard label="Reading" value={latest?.reading} sublabel="1.0 – 6.0 band scale" />
          <BandCard label="Writing" value={latest?.writing} sublabel="BaS + Email + Discussion" />
          <BandCard
            label="Speaking (Partial)"
            value={latest?.speaking}
            sublabel="Interview tasks only (Listen & Repeat excluded)"
          />
        </div>
      </section>

      {/* Top 3 Recommendations */}
      <section aria-labelledby="recs-heading" className="space-y-3">
        <h2 id="recs-heading" className="text-lg font-semibold">
          Top Practice Recommendations
        </h2>
        {recommendations.length === 0 ? (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-sm text-[var(--text-secondary)]">
            Complete a practice set or mock test to unlock transparent, rule-backed
            recommendations.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {recommendations.slice(0, 3).map((rec) => (
              <article
                key={rec.id}
                className="flex flex-col justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                      Rule: {rec.rule}
                    </span>
                    {rec.difficulty ? (
                      <span className="text-xs text-[var(--text-secondary)]">
                        Diff {rec.difficulty}
                      </span>
                    ) : null}
                  </div>
                  <h3 className="text-sm font-semibold">{rec.title}</h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Task: {formatTaskLabel(rec.taskType)}
                    {rec.tag ? ` • Tag: ${rec.tag}` : ""}
                  </p>
                </div>
                <div className="mt-4">
                  <Link
                    href={buildPracticeHref({
                      taskType: rec.taskType,
                      tag: rec.tag,
                      difficulty: rec.difficulty,
                    })}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline"
                  >
                    Practise this
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Mock History Chart & Time Management */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-2">
          <h2 className="text-base font-semibold">Mock Band History</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Estimated section and overall bands across completed mocks over time.
          </p>
          {mockChartData.length === 0 ? (
            <div className="mt-6 flex h-56 items-center justify-center rounded border border-dashed border-[var(--border-subtle)] text-sm text-[var(--text-secondary)]">
              Not enough data — complete a mock test to plot score trends.
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={mockChartData}
                  margin={{ top: 8, right: 16, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis domain={[1, 6]} ticks={[1, 2, 3, 4, 5, 6]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="overall"
                    name="Overall (Est.)"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="reading"
                    name="Reading"
                    stroke="#059669"
                    strokeWidth={2}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="writing"
                    name="Writing"
                    stroke="#d97706"
                    strokeWidth={2}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="speaking"
                    name="Speaking"
                    stroke="#7c3aed"
                    strokeWidth={2}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold">Time Management</h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Mock module time used vs available and unanswered items.
          </p>
          {!timeMgmt || (!timeMgmt.modules?.length && !timeMgmt.totalAvailableMs) ? (
            <p className="mt-6 text-sm text-[var(--text-secondary)]">Not enough data</p>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded border border-[var(--border-subtle)] p-3">
                  <div className="text-xs text-[var(--text-secondary)]">Used / Available</div>
                  <div className="mt-1 font-semibold tabular-nums">
                    {formatDuration(timeMgmt.totalUsedMs ?? 0)} /{" "}
                    {formatDuration(timeMgmt.totalAvailableMs ?? 0)}
                  </div>
                </div>
                <div className="rounded border border-[var(--border-subtle)] p-3">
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
                              ? ` • ${mod.unansweredCount} blank`
                              : ""}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full rounded bg-[var(--accent)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          )}
        </div>
      </section>

      {/* Strengths / Weaknesses / Speed issues */}
      <section aria-labelledby="skills-heading" className="space-y-3">
        <h2 id="skills-heading" className="text-lg font-semibold">
          Skill Tag Classification
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Strengths */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              Strengths ({strengths.length})
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Wilson 90% lower bound &ge; 0.80 across &ge; 8 attempts.
            </p>
            {strengths.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-secondary)]">Not enough data</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {strengths.map((stat) => (
                  <li
                    key={stat.tag}
                    className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium">{stat.tag}</div>
                      <div className="text-[var(--text-secondary)]">
                        {Math.round(stat.accuracy * 100)}% ({stat.correct}/{stat.attempts}) • LB{" "}
                        {stat.wilsonLB.toFixed(2)}
                      </div>
                    </div>
                    <Link
                      href={buildPracticeHref({ taskType: stat.taskTypes[0], tag: stat.tag })}
                      className="shrink-0 font-medium text-[var(--accent)] hover:underline"
                    >
                      Practise this
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Weaknesses */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
              Weaknesses ({weaknesses.length})
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Smoothed accuracy &le; 65% across &ge; 5 attempts.
            </p>
            {weaknesses.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-secondary)]">Not enough data</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {weaknesses.map((stat) => (
                  <li
                    key={stat.tag}
                    className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium">{stat.tag}</div>
                      <div className="text-[var(--text-secondary)]">
                        Smoothed {Math.round(stat.smoothedAccuracy * 100)}% ({stat.correct}/
                        {stat.attempts})
                      </div>
                    </div>
                    <Link
                      href={buildPracticeHref({
                        taskType: stat.taskTypes[0],
                        tag: stat.tag,
                        difficulty: stat.smoothedAccuracy < 0.45 ? 2 : 3,
                      })}
                      className="shrink-0 font-medium text-[var(--accent)] hover:underline"
                    >
                      Practise this
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Speed issues */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-300">
              Speed Issues ({speedIssues.length})
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Accuracy &ge; 80% but median time &gt; 1.25&times; target pace.
            </p>
            {speedIssues.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-secondary)]">Not enough data</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {speedIssues.map((stat) => (
                  <li
                    key={stat.tag}
                    className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium">{stat.tag}</div>
                      <div className="text-[var(--text-secondary)]">
                        Median {(stat.medianTimeMs / 1000).toFixed(0)}s vs{" "}
                        {(stat.targetTimeMs / 1000).toFixed(0)}s target
                      </div>
                    </div>
                    <Link
                      href={buildPracticeHref({ taskType: stat.taskTypes[0], tag: stat.tag })}
                      className="shrink-0 font-medium text-[var(--accent)] hover:underline"
                    >
                      Practise this
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Task-type x Difficulty Heatmap */}
      <section aria-labelledby="heatmap-heading" className="space-y-3">
        <h2 id="heatmap-heading" className="text-lg font-semibold">
          Task-Type &times; Difficulty Accuracy Heatmap
        </h2>
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-secondary)]">
                <th className="px-4 py-3 font-medium">Task Type</th>
                {[1, 2, 3, 4, 5].map((diff) => (
                  <th key={diff} className="px-4 py-3 text-center font-medium">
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
                  <td className="px-4 py-3 font-medium">{formatTaskLabel(taskType)}</td>
                  {[1, 2, 3, 4, 5].map((diff) => {
                    const cell = heatmapLookup.get(`${taskType}::${diff}`);
                    const attempts = cell?.attempts ?? 0;
                    const accuracy = cell?.accuracy ?? 0;
                    return (
                      <td
                        key={diff}
                        className={`px-3 py-2.5 text-center text-xs tabular-nums ${heatmapCellColor(accuracy, attempts)}`}
                      >
                        {attempts > 0 ? (
                          <div>
                            <div className="font-semibold">{Math.round(accuracy * 100)}%</div>
                            <div className="text-[11px] opacity-80">
                              {cell?.correct ?? 0}/{attempts}
                            </div>
                          </div>
                        ) : (
                          <span>—</span>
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

      {/* Filterable Error Log */}
      <section aria-labelledby="error-log-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="error-log-heading" className="text-lg font-semibold">
              Constructed-Response Error Log
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Verified quotes from your Email, Discussion, and Interview responses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-[var(--text-secondary)]">Task:</span>
              <select
                value={taskFilter}
                onChange={(e) => setTaskFilter(e.target.value)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5"
              >
                <option value="all">All tasks</option>
                <option value="write_email">Write an Email</option>
                <option value="academic_discussion">Academic Discussion</option>
                <option value="interview">Take an Interview</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-[var(--text-secondary)]">Severity:</span>
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5"
              >
                <option value="all">All severities</option>
                <option value="major">Major</option>
                <option value="moderate">Moderate</option>
                <option value="minor">Minor</option>
              </select>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {filteredErrorRows.length === 0 ? (
            <div className="p-6 text-sm text-[var(--text-secondary)]">
              No recorded errors match the current filter.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] uppercase text-[var(--text-secondary)]">
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Latest Example (Quote &rarr; Fix)</th>
                  <th className="px-4 py-3 text-right font-medium">Count</th>
                  <th className="px-4 py-3 text-right font-medium">Rate / 100w</th>
                  <th className="px-4 py-3 font-medium">Last Seen</th>
                  <th className="px-4 py-3 font-medium">Trend</th>
                  <th className="px-4 py-3 text-right font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredErrorRows.map((row) => {
                  const isExpanded = Boolean(expandedCategories[row.category]);
                  const ex = row.latestFiltered;
                  return (
                    <React.Fragment key={row.category}>
                      <tr className="border-b border-[var(--border-subtle)]">
                        <td className="px-4 py-3 font-semibold capitalize">
                          {row.category.replace(/_/g, " ")}
                        </td>
                        <td className="max-w-md px-4 py-3">
                          <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                            &ldquo;{ex.quote}&rdquo;
                          </span>{" "}
                          <span className="text-[var(--text-secondary)]">&rarr;</span>{" "}
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
                            {ex.correction}
                          </span>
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
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium capitalize ${trendBadgeClass(row.trend)}`}
                          >
                            {row.trend === "rising" ? (
                              <TrendingUp className="h-3 w-3" aria-hidden="true" />
                            ) : row.trend === "falling" ? (
                              <TrendingDown className="h-3 w-3" aria-hidden="true" />
                            ) : null}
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
                            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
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
                        <tr className="border-b border-[var(--border-subtle)] bg-slate-50/70 dark:bg-slate-900/30">
                          <td colSpan={7} className="px-6 py-3">
                            <ul className="space-y-2">
                              {row.filteredInstances.map((inst, idx) => (
                                <li
                                  key={`${inst.attemptId}-${idx}`}
                                  className="flex flex-wrap items-start justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                                >
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium capitalize ${severityBadgeClass(inst.severity)}`}
                                      >
                                        {inst.severity}
                                      </span>
                                      <span className="font-medium">
                                        {formatTaskLabel(inst.taskType)}
                                      </span>
                                      <span className="text-[var(--text-secondary)]">
                                        ({inst.itemId} • {formatShortDate(inst.timestampMs)})
                                      </span>
                                    </div>
                                    <p className="text-[var(--text-secondary)]">{inst.problem}</p>
                                    <div>
                                      <span className="line-through opacity-75">
                                        &ldquo;{inst.quote}&rdquo;
                                      </span>{" "}
                                      &rarr;{" "}
                                      <span className="font-medium text-emerald-700 dark:text-emerald-300">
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

      {/* 28-day Activity Chart */}
      <section
        aria-labelledby="activity-heading"
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="activity-heading" className="text-base font-semibold">
              28-Day Study Activity (Minutes / Day)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Daily cap setting: {dailyCapMin} min/day.
            </p>
          </div>
          {todayOverCap || anyOverCap ? (
            <div className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {todayOverCap
                  ? `Today's study time exceeded your ${dailyCapMin}m daily cap. Consider taking a break.`
                  : `One or more recent days exceeded your ${dailyCapMin}m daily cap. Pace yourself steadily.`}
              </span>
            </div>
          ) : null}
        </div>

        {activityDays.length === 0 ? (
          <div className="mt-4 flex h-56 items-center justify-center rounded border border-dashed border-[var(--border-subtle)] text-sm text-[var(--text-secondary)]">
            No study activity recorded yet.
          </div>
        ) : (
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activityDays} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="shortDate" tick={{ fontSize: 11 }} interval={3} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                {dailyCapMin > 0 ? (
                  <ReferenceLine
                    y={dailyCapMin}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                    label={{ value: `Cap ${dailyCapMin}m`, position: "right", fontSize: 11 }}
                  />
                ) : null}
                <Bar dataKey="roundedMinutes" name="Active Minutes" radius={[3, 3, 0, 0]}>
                  {activityDays.map((entry) => (
                    <Cell key={entry.dateKey} fill={entry.overCap ? "#d97706" : "#1d4ed8"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
