"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, TrendingDown, TrendingUp } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CoreTaskType, TaskProgressSeries } from "@/core/analytics";

const TASK_LABELS: Readonly<Record<CoreTaskType, string>> = {
  complete_the_words: "Complete the Words",
  daily_life: "Read in Daily Life",
  academic_passage: "Academic Passage",
  build_a_sentence: "Build a Sentence",
  write_email: "Write an Email",
  academic_discussion: "Academic Discussion",
  interview: "Take an Interview",
};

const SECTION_LABELS: Readonly<Record<TaskProgressSeries["section"], string>> = {
  reading: "Reading",
  writing: "Writing",
  speaking: "Speaking",
};

const SERIES_COLORS: Readonly<Record<CoreTaskType, string>> = {
  complete_the_words: "#1F3A5F",
  daily_life: "#2F6FB2",
  academic_passage: "#0F766E",
  build_a_sentence: "#B45309",
  write_email: "#6D28D9",
  academic_discussion: "#0369A1",
  interview: "#B3261E",
};

const PERCENT_TICKS = [0, 20, 40, 60, 80, 100];
const RUBRIC_TICKS = [0, 1, 2, 3, 4, 5];

function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "";
  }
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatLatestBadge(entry: TaskProgressSeries): string {
  const last = entry.points[entry.points.length - 1];
  if (!last) {
    return "No data";
  }
  if (entry.kind === "constructed") {
    return `${last.rawScore.toFixed(1)} / 5`;
  }
  return `${last.scorePct}%`;
}

function DeltaPill({ deltaPct }: { deltaPct: number | null }) {
  if (deltaPct === null) {
    return null;
  }
  if (deltaPct > 0) {
    return (
      <span
        className={[
          "inline-flex items-center gap-0.5 rounded-[3px] border border-[#1B5E20]/30",
          "bg-[#1B5E20]/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#1B5E20]",
        ].join(" ")}
      >
        <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />+{deltaPct}%
      </span>
    );
  }
  if (deltaPct < 0) {
    return (
      <span
        className={[
          "inline-flex items-center gap-0.5 rounded-[3px] border border-[#B3261E]/30",
          "bg-[#B3261E]/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#B3261E]",
        ].join(" ")}
      >
        <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" />
        {deltaPct}%
      </span>
    );
  }
  return (
    <span
      className={[
        "inline-flex items-center rounded-[3px] border border-[var(--border-subtle)]",
        "bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
        "text-[var(--text-secondary)]",
      ].join(" ")}
    >
      0%
    </span>
  );
}

/**
 * Interactive per-question-type progress line chart with synchronized dropdown and tile
 * selectors across all 7 TOEFL 2026 task types plus an "All (Compare)" multi-line view.
 */
export function TaskProgressChartWidget({ series }: { series: readonly TaskProgressSeries[] }) {
  const defaultSelection = useMemo<CoreTaskType | "all">(() => {
    const firstActive = series.find((s) => s.points.length > 0);
    return firstActive?.taskType ?? "complete_the_words";
  }, [series]);

  const [selectedType, setSelectedType] = useState<CoreTaskType | "all" | null>(null);
  const activeType = selectedType ?? defaultSelection;

  const activeSeries = useMemo(
    () => (activeType === "all" ? null : (series.find((s) => s.taskType === activeType) ?? null)),
    [activeType, series],
  );

  const singleChartData = useMemo(() => {
    if (!activeSeries) {
      return [];
    }
    return activeSeries.points.map((pt) => {
      const dateStr = formatShortDate(pt.timestampMs);
      return {
        name: dateStr ? `${pt.label} · ${dateStr}` : `#${pt.index}`,
        value: activeSeries.kind === "constructed" ? pt.rawScore : pt.scorePct,
        scorePct: pt.scorePct,
        detailLabel: pt.detailLabel,
        itemCount: pt.itemCount,
      };
    });
  }, [activeSeries]);

  const compareSeriesList = useMemo(() => series.filter((s) => s.points.length > 0), [series]);

  const compareChartData = useMemo(() => {
    if (activeType !== "all" || compareSeriesList.length === 0) {
      return [];
    }
    const maxLen = Math.max(...compareSeriesList.map((s) => s.points.length));
    const rows: Array<Record<string, number | string | undefined>> = [];
    for (let i = 0; i < maxLen; i += 1) {
      const row: Record<string, number | string | undefined> = { name: `#${i + 1}` };
      for (const s of compareSeriesList) {
        const pt = s.points[i];
        if (pt) {
          row[s.taskType] = pt.scorePct;
        }
      }
      rows.push(row);
    }
    return rows;
  }, [activeType, compareSeriesList]);

  const totalComparePoints = useMemo(
    () => compareSeriesList.reduce((sum, s) => sum + s.points.length, 0),
    [compareSeriesList],
  );

  return (
    <section
      aria-labelledby="task-progress-heading"
      className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="task-progress-heading"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            Progress by Question Type
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Track session-by-session accuracy (%) or 0–5 rubric scores across all 7 TOEFL 2026
            tasks.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span className="font-medium">Task:</span>
          <select
            aria-label="Select question type for progress chart"
            value={activeType}
            onChange={(e) => setSelectedType(e.target.value as CoreTaskType | "all")}
            className={[
              "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
              "px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A5F]",
            ].join(" ")}
          >
            <option value="all">All Question Types ({totalComparePoints} points)</option>
            {series.map((entry) => (
              <option key={entry.taskType} value={entry.taskType}>
                {TASK_LABELS[entry.taskType]} ({entry.points.length})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Synchronized clickable tile selector strip */}
      <div
        role="group"
        aria-label="Question type tiles"
        className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
      >
        <button
          type="button"
          aria-pressed={activeType === "all"}
          onClick={() => setSelectedType("all")}
          className={[
            "flex flex-col justify-between rounded-[3px] border p-2.5 text-left transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A5F]",
            activeType === "all"
              ? "border-[#1F3A5F] bg-[#1F3A5F]/10"
              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[#1F3A5F]",
          ].join(" ")}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              All Tasks (Compare)
            </span>
            <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)]">
              Normalized
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-semibold tabular-nums text-[var(--text-primary)]">
              {compareSeriesList.length} / 7 active
            </span>
            <span className="tabular-nums">{totalComparePoints} pts</span>
          </div>
        </button>

        {series.map((entry) => {
          const isSelected = activeType === entry.taskType;
          return (
            <button
              key={entry.taskType}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedType(entry.taskType)}
              className={[
                "flex flex-col justify-between rounded-[3px] border p-2.5 text-left",
                "transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A5F]",
                isSelected
                  ? "border-[#1F3A5F] bg-[#1F3A5F]/10"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[#1F3A5F]",
              ].join(" ")}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {TASK_LABELS[entry.taskType]}
                </span>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: SERIES_COLORS[entry.taskType] }}
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatLatestBadge(entry)}
                </span>
                <div className="flex items-center gap-1.5">
                  <DeltaPill deltaPct={entry.deltaPct} />
                  <span className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">
                    {SECTION_LABELS[entry.section]}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* LineChart body or targeted empty state */}
      {activeType === "all" ? (
        compareSeriesList.length === 0 ? (
          <div
            className={[
              "mt-5 flex h-56 flex-col items-center justify-center gap-2 rounded-[3px]",
              "border border-dashed border-[var(--border-subtle)] p-4 text-center",
            ].join(" ")}
          >
            <p className="text-sm text-[var(--text-secondary)]">
              No graded sessions recorded yet — complete a mock or practice drill to plot progress.
            </p>
            <Link
              href="/practice"
              className={[
                "inline-flex items-center gap-1.5 rounded-[3px] bg-[#1F3A5F] px-3 py-1.5",
                "text-xs font-semibold text-white hover:bg-[#172C49]",
              ].join(" ")}
            >
              Start Practice
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={compareChartData}
                margin={{ top: 8, right: 16, left: -4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis
                  domain={[0, 100]}
                  ticks={PERCENT_TICKS}
                  width={42}
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip formatter={(val: unknown) => [`${val}%`, undefined]} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {compareSeriesList.map((s) => (
                  <Line
                    key={s.taskType}
                    type="monotone"
                    dataKey={s.taskType}
                    name={TASK_LABELS[s.taskType]}
                    stroke={SERIES_COLORS[s.taskType]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )
      ) : activeSeries && singleChartData.length > 0 ? (
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={singleChartData} margin={{ top: 8, right: 16, left: -4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis
                domain={activeSeries.kind === "constructed" ? [0, 5] : [0, 100]}
                ticks={activeSeries.kind === "constructed" ? RUBRIC_TICKS : PERCENT_TICKS}
                width={42}
                tick={{ fontSize: 11 }}
                tickFormatter={(v: number) =>
                  activeSeries.kind === "constructed" ? v.toFixed(1) : `${v}%`
                }
              />
              <Tooltip
                formatter={(
                  _val: unknown,
                  _name: unknown,
                  props: { payload?: { detailLabel?: string } },
                ) => [
                  props.payload?.detailLabel ?? String(_val),
                  TASK_LABELS[activeSeries.taskType],
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                type="monotone"
                dataKey="value"
                name={
                  activeSeries.kind === "constructed"
                    ? `${TASK_LABELS[activeSeries.taskType]} (Rubric 0–5)`
                    : `${TASK_LABELS[activeSeries.taskType]} (Accuracy %)`
                }
                stroke={SERIES_COLORS[activeSeries.taskType]}
                strokeWidth={2.5}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div
          className={[
            "mt-5 flex h-56 flex-col items-center justify-center gap-2 rounded-[3px]",
            "border border-dashed border-[var(--border-subtle)] p-4 text-center",
          ].join(" ")}
        >
          <p className="text-sm text-[var(--text-secondary)]">
            No {TASK_LABELS[activeType]} attempts yet.
          </p>
          <Link
            href={`/practice?taskType=${activeType}`}
            className={[
              "inline-flex items-center gap-1.5 rounded-[3px] bg-[#1F3A5F] px-3 py-1.5",
              "text-xs font-semibold text-white hover:bg-[#172C49]",
            ].join(" ")}
          >
            Practice {TASK_LABELS[activeType]}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}
