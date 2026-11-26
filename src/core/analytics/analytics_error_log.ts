import type { GradeResult } from "../schemas/schema_grader";
import type { TagStat } from "./analytics_stats";

const MS_PER_DAY = 86_400_000;

/** Single grader error entry inferred from `GradeResult`. */
export type GraderErrorEntry = GradeResult["errors"][number];

/** Severity level for a constructed-response error. */
export type ErrorSeverity = GraderErrorEntry["severity"];

/** Constructed-response attempt input for error-log aggregation. */
export interface ErrorLogAttemptInput {
  attemptId: string;
  itemId: string;
  taskType: "write_email" | "academic_discussion" | "interview";
  timestampMs: number;
  wordCount: number;
  errors: readonly GraderErrorEntry[];
}

/** Single recorded error occurrence tied back to its source attempt. */
export interface ErrorInstance {
  attemptId: string;
  itemId: string;
  taskType: "write_email" | "academic_discussion" | "interview";
  timestampMs: number;
  quote: string;
  problem: string;
  correction: string;
  severity: ErrorSeverity;
}

/** Aggregated error-category row returned by `aggregateErrorLog`. */
export interface ErrorLogRow {
  category: GraderErrorEntry["category"];
  latestExample: ErrorInstance;
  count: number;
  ratePer100Words: number;
  lastSeenMs: number;
  trend: "rising" | "stable" | "falling";
  instances: ErrorInstance[];
}

/** Ranked learner weakness combining constructed-response error rows and objective tag stats. */
export interface RankedWeakness {
  id: string;
  source: "error" | "tag";
  label: string;
  score: number;
  rate: number;
  severityWeight: number;
  recencyWeight: number;
  category?: GraderErrorEntry["category"];
  tag?: string;
  taskTypes: string[];
  detail: string;
}

const SEVERITY_WEIGHT: Record<ErrorSeverity, number> = {
  minor: 1,
  moderate: 2,
  major: 3,
};

function computeCategoryRate(
  attempts: readonly ErrorLogAttemptInput[],
  category: GraderErrorEntry["category"],
): number {
  if (attempts.length === 0) {
    return 0;
  }
  let count = 0;
  let totalWords = 0;
  for (const attempt of attempts) {
    totalWords += Math.max(0, attempt.wordCount);
    for (const err of attempt.errors) {
      if (err.category === category) {
        count += 1;
      }
    }
  }
  if (totalWords > 0) {
    return (count / totalWords) * 100;
  }
  return count / attempts.length;
}

function computeCategoryTrend(
  sortedAttempts: readonly ErrorLogAttemptInput[],
  category: GraderErrorEntry["category"],
): "rising" | "stable" | "falling" {
  if (sortedAttempts.length < 4) {
    return "stable";
  }
  const last3 = sortedAttempts.slice(-3);
  const prev3 = sortedAttempts.slice(-6, -3);
  if (prev3.length === 0) {
    return "stable";
  }

  const lastRate = computeCategoryRate(last3, category);
  const prevRate = computeCategoryRate(prev3, category);
  const delta = lastRate - prevRate;
  const threshold = Math.max(0.2, prevRate * 0.15);

  if (delta > threshold) {
    return "rising";
  }
  if (delta < -threshold) {
    return "falling";
  }
  return "stable";
}

/** Aggregate constructed-response errors by category with rate/100w and last-3-vs-prev-3 trend. */
export function aggregateErrorLog(attempts: readonly ErrorLogAttemptInput[]): ErrorLogRow[] {
  const sortedAttempts = [...attempts].sort((a, b) => a.timestampMs - b.timestampMs);
  const totalWords = sortedAttempts.reduce((sum, a) => sum + Math.max(0, a.wordCount), 0);
  const grouped = new Map<GraderErrorEntry["category"], ErrorInstance[]>();

  for (const attempt of sortedAttempts) {
    for (const error of attempt.errors) {
      const instance: ErrorInstance = {
        attemptId: attempt.attemptId,
        itemId: attempt.itemId,
        taskType: attempt.taskType,
        timestampMs: attempt.timestampMs,
        quote: error.quote,
        problem: error.problem,
        correction: error.correction,
        severity: error.severity,
      };
      const existing = grouped.get(error.category);
      if (existing) {
        existing.push(instance);
      } else {
        grouped.set(error.category, [instance]);
      }
    }
  }

  const rows: ErrorLogRow[] = [];
  for (const [category, instances] of grouped.entries()) {
    const orderedInstances = [...instances].sort((a, b) => b.timestampMs - a.timestampMs);
    const latestExample = orderedInstances[0];
    if (!latestExample) {
      continue;
    }
    const count = orderedInstances.length;
    const ratePer100Words = totalWords > 0 ? (count / totalWords) * 100 : 0;

    rows.push({
      category,
      latestExample,
      count,
      ratePer100Words,
      lastSeenMs: latestExample.timestampMs,
      trend: computeCategoryTrend(sortedAttempts, category),
      instances: orderedInstances,
    });
  }

  return rows.sort(
    (a, b) =>
      b.ratePer100Words - a.ratePer100Words || b.count - a.count || b.lastSeenMs - a.lastSeenMs,
  );
}

function computeRecencyWeight(timestampMs: number, nowMs: number): number {
  const ageDays = Math.max(0, (nowMs - timestampMs) / MS_PER_DAY);
  return 1 / (1 + ageDays / 14);
}

/** Rank top learner weaknesses by `rate * severityWeight * recencyWeight`. */
export function computeTopWeaknesses(
  errorRows: readonly ErrorLogRow[],
  tagStats: readonly TagStat[],
  nowMs: number,
): RankedWeakness[] {
  const ranked: RankedWeakness[] = [];

  for (const row of errorRows) {
    const avgSeverity =
      row.instances.reduce((sum, inst) => sum + SEVERITY_WEIGHT[inst.severity], 0) /
      Math.max(1, row.instances.length);
    const recencyWeight = computeRecencyWeight(row.lastSeenMs, nowMs);
    const rate = row.ratePer100Words > 0 ? row.ratePer100Words : row.count;
    const score = rate * avgSeverity * recencyWeight;
    const taskTypes = [...new Set(row.instances.map((i) => i.taskType))].sort();

    ranked.push({
      id: `error:${row.category}`,
      source: "error",
      label: row.category.replace(/_/g, " "),
      score,
      rate,
      severityWeight: avgSeverity,
      recencyWeight,
      category: row.category,
      taskTypes,
      detail: row.latestExample.problem,
    });
  }

  for (const stat of tagStats) {
    if (stat.status !== "weakness" && stat.status !== "speed_issue") {
      continue;
    }
    const recencyWeight = computeRecencyWeight(stat.lastAttemptMs, nowMs);
    const rate =
      stat.status === "weakness"
        ? (1 - stat.smoothedAccuracy) * 10
        : Math.max(0.1, stat.targetTimeMs > 0 ? stat.medianTimeMs / stat.targetTimeMs - 1 : 0.25) *
          5;
    const severityWeight = stat.status === "weakness" ? 2.5 : 1.5;
    const score = rate * severityWeight * recencyWeight;

    ranked.push({
      id: `tag:${stat.tag}`,
      source: "tag",
      label: stat.tag.replace(/_/g, " "),
      score,
      rate,
      severityWeight,
      recencyWeight,
      tag: stat.tag,
      taskTypes: stat.taskTypes,
      detail:
        stat.status === "weakness"
          ? `Smoothed ${(stat.smoothedAccuracy * 100).toFixed(0)}% across ${stat.attempts} tries.`
          : `Median ${(stat.medianTimeMs / 1000).toFixed(0)}s > target ${(
              stat.targetTimeMs / 1000
            ).toFixed(0)}s.`,
    });
  }

  return ranked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
