const MS_PER_DAY = 86_400_000;
const Z_90 = 1.6448536269514722;

/** Skill mastery classification for a tag or task dimension. */
export type SkillStatus =
  "strength" | "weakness" | "speed_issue" | "insufficient_data" | "developing";

/** Minimal objective attempt record used for tag, heatmap, and activity analytics. */
export interface ObjectiveAttemptRecord {
  itemId: string;
  taskType: string;
  tags: readonly string[];
  difficulty: number;
  isCorrect: boolean;
  timeSpentMs: number;
  timestampMs: number;
  correctCount?: number;
  totalCount?: number;
  sessionId?: string;
  sessionLabel?: string;
}

/** Input shape required by `classifySkillStat`. */
export interface SkillStatClassificationInput {
  attempts: number;
  accuracy: number;
  smoothedAccuracy: number;
  wilsonLB: number;
  medianTimeMs: number;
  targetTimeMs: number;
}

/** Aggregated performance and timing statistics for a single tag. */
export interface TagStat {
  tag: string;
  taskTypes: string[];
  attempts: number;
  correct: number;
  accuracy: number;
  smoothedAccuracy: number;
  wilsonLB: number;
  medianTimeMs: number;
  targetTimeMs: number;
  status: SkillStatus;
  lastAttemptMs: number;
}

/** Single cell in the taskType x difficulty accuracy heatmap. */
export interface DifficultyHeatmapCell {
  taskType: string;
  difficulty: number;
  attempts: number;
  correct: number;
  accuracy: number;
  smoothedAccuracy: number;
}

/** Constructed-response grade observation used to compute score trends. */
export interface ConstructedGradeRecord {
  attemptId: string;
  itemId: string;
  taskType: "write_email" | "academic_discussion" | "interview";
  timestampMs: number;
  rubricScore: number;
  estimatedTaskBand: number;
  dimensionScores?: Readonly<Record<string, number | null | undefined>>;
  wordCount?: number;
  sessionId?: string;
  sessionLabel?: string;
}

/** Single chronological point in a constructed-response trend series. */
export interface ConstructedTrendPoint {
  attemptId: string;
  itemId: string;
  timestampMs: number;
  rubricScore: number;
  estimatedTaskBand: number;
  wordCount?: number;
}

/** Trend summary for one constructed-response task type. */
export interface ConstructedTrendSummary {
  taskType: "write_email" | "academic_discussion" | "interview";
  count: number;
  latestScore: number;
  averageScore: number;
  latestBand: number;
  averageBand: number;
  deltaLast3VsPrev3: number;
  trend: "improving" | "stable" | "declining";
  points: ConstructedTrendPoint[];
  dimensionAverages: Record<string, number>;
}

/** Daily activity bucket across the trailing 28-day window. */
export interface DailyActivityDay {
  dateKey: string;
  dayStartMs: number;
  attempts: number;
  activeMinutes: number;
  cappedMinutes: number;
  goalMet: boolean;
}

/** Compute Laplace-smoothed accuracy `(correct + 1) / (attempts + 2)`. */
export function computeSmoothedAccuracy(correct: number, attempts: number): number {
  const safeAttempts = Math.max(0, attempts);
  const safeCorrect = Math.min(safeAttempts, Math.max(0, correct));
  return (safeCorrect + 1) / (safeAttempts + 2);
}

/** Compute the 90% Wilson score lower bound using `z = 1.6448536269514722`. */
export function computeWilsonLowerBound90(correct: number, attempts: number): number {
  if (attempts <= 0) {
    return 0;
  }
  const safeCorrect = Math.min(attempts, Math.max(0, correct));
  const p = safeCorrect / attempts;
  const z2 = Z_90 * Z_90;
  const denom = 1 + z2 / attempts;
  const center = p + z2 / (2 * attempts);
  const variance = (p * (1 - p) + z2 / (4 * attempts)) / attempts;
  const margin = Z_90 * Math.sqrt(Math.max(0, variance));
  return Math.max(0, (center - margin) / denom);
}

/** Classify a skill stat into strength, weakness, speed_issue, insufficient, or developing. */
export function classifySkillStat(stat: SkillStatClassificationInput): SkillStatus {
  if (stat.attempts < 5) {
    return "insufficient_data";
  }
  if (stat.wilsonLB >= 0.8 && stat.attempts >= 8) {
    return "strength";
  }
  if (stat.smoothedAccuracy <= 0.65 && stat.attempts >= 5) {
    return "weakness";
  }
  if (
    stat.accuracy >= 0.8 &&
    stat.attempts >= 5 &&
    stat.targetTimeMs > 0 &&
    stat.medianTimeMs > 1.25 * stat.targetTimeMs
  ) {
    return "speed_issue";
  }
  return "developing";
}

function computeMedian(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  const left = sorted[mid - 1] ?? 0;
  const right = sorted[mid] ?? 0;
  return (left + right) / 2;
}

function resolveRecordCounts(record: ObjectiveAttemptRecord): { correct: number; total: number } {
  if (typeof record.totalCount === "number" && record.totalCount > 0) {
    const total = record.totalCount;
    const rawCorrect = record.correctCount ?? (record.isCorrect ? total : 0);
    return { correct: Math.min(total, Math.max(0, rawCorrect)), total };
  }
  return { correct: record.isCorrect ? 1 : 0, total: 1 };
}

/** Aggregate per-tag accuracy, smoothed accuracy, 90% Wilson LB, median pace, and status. */
export function computeTagStats(
  records: readonly ObjectiveAttemptRecord[],
  targetPaceByType: Readonly<Record<string, number>>,
): TagStat[] {
  const buckets = new Map<
    string,
    {
      taskTypes: Set<string>;
      attempts: number;
      correct: number;
      timesMs: number[];
      targetTimesMs: number[];
      lastAttemptMs: number;
    }
  >();

  for (const record of records) {
    const { correct, total } = resolveRecordCounts(record);
    const targetPace = targetPaceByType[record.taskType] ?? 0;
    for (const tag of record.tags) {
      let bucket = buckets.get(tag);
      if (!bucket) {
        bucket = {
          taskTypes: new Set<string>(),
          attempts: 0,
          correct: 0,
          timesMs: [],
          targetTimesMs: [],
          lastAttemptMs: 0,
        };
        buckets.set(tag, bucket);
      }
      bucket.taskTypes.add(record.taskType);
      bucket.attempts += total;
      bucket.correct += correct;
      if (record.timeSpentMs >= 0) {
        bucket.timesMs.push(record.timeSpentMs);
      }
      if (targetPace > 0) {
        bucket.targetTimesMs.push(targetPace);
      }
      if (record.timestampMs > bucket.lastAttemptMs) {
        bucket.lastAttemptMs = record.timestampMs;
      }
    }
  }

  const stats: TagStat[] = [];
  for (const [tag, bucket] of buckets.entries()) {
    const accuracy = bucket.attempts > 0 ? bucket.correct / bucket.attempts : 0;
    const smoothedAccuracy = computeSmoothedAccuracy(bucket.correct, bucket.attempts);
    const wilsonLB = computeWilsonLowerBound90(bucket.correct, bucket.attempts);
    const medianTimeMs = computeMedian(bucket.timesMs);
    const targetTimeMs =
      bucket.targetTimesMs.length > 0
        ? bucket.targetTimesMs.reduce((sum, v) => sum + v, 0) / bucket.targetTimesMs.length
        : 0;
    const status = classifySkillStat({
      attempts: bucket.attempts,
      accuracy,
      smoothedAccuracy,
      wilsonLB,
      medianTimeMs,
      targetTimeMs,
    });

    stats.push({
      tag,
      taskTypes: [...bucket.taskTypes].sort(),
      attempts: bucket.attempts,
      correct: bucket.correct,
      accuracy,
      smoothedAccuracy,
      wilsonLB,
      medianTimeMs,
      targetTimeMs,
      status,
      lastAttemptMs: bucket.lastAttemptMs,
    });
  }

  return stats.sort((a, b) => a.tag.localeCompare(b.tag));
}

/** Build a taskType x difficulty accuracy matrix sorted by taskType then difficulty. */
export function computeDifficultyHeatmap(
  records: readonly ObjectiveAttemptRecord[],
): DifficultyHeatmapCell[] {
  const cells = new Map<
    string,
    { taskType: string; difficulty: number; attempts: number; correct: number }
  >();

  for (const record of records) {
    const key = `${record.taskType}::${record.difficulty}`;
    const { correct, total } = resolveRecordCounts(record);
    let cell = cells.get(key);
    if (!cell) {
      cell = { taskType: record.taskType, difficulty: record.difficulty, attempts: 0, correct: 0 };
      cells.set(key, cell);
    }
    cell.attempts += total;
    cell.correct += correct;
  }

  return [...cells.values()]
    .map((cell) => ({
      taskType: cell.taskType,
      difficulty: cell.difficulty,
      attempts: cell.attempts,
      correct: cell.correct,
      accuracy: cell.attempts > 0 ? cell.correct / cell.attempts : 0,
      smoothedAccuracy: computeSmoothedAccuracy(cell.correct, cell.attempts),
    }))
    .sort((a, b) => a.taskType.localeCompare(b.taskType) || a.difficulty - b.difficulty);
}

/** Compute chronological rubric/band trends and dimension averages per constructed task type. */
export function computeConstructedTrends(
  gradeRecords: readonly ConstructedGradeRecord[],
): ConstructedTrendSummary[] {
  const grouped = new Map<ConstructedTrendSummary["taskType"], ConstructedGradeRecord[]>();

  for (const record of gradeRecords) {
    const list = grouped.get(record.taskType);
    if (list) {
      list.push(record);
    } else {
      grouped.set(record.taskType, [record]);
    }
  }

  const summaries: ConstructedTrendSummary[] = [];
  for (const [taskType, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => a.timestampMs - b.timestampMs);
    const count = sorted.length;
    const latest = sorted[count - 1];
    if (!latest) {
      continue;
    }

    const averageScore = sorted.reduce((sum, r) => sum + r.rubricScore, 0) / count;
    const averageBand = sorted.reduce((sum, r) => sum + r.estimatedTaskBand, 0) / count;

    let deltaLast3VsPrev3 = 0;
    let trend: ConstructedTrendSummary["trend"] = "stable";
    if (count >= 4) {
      const last3 = sorted.slice(-3);
      const prev3 = sorted.slice(-6, -3);
      const lastAvg = last3.reduce((sum, r) => sum + r.rubricScore, 0) / last3.length;
      const prevAvg = prev3.reduce((sum, r) => sum + r.rubricScore, 0) / prev3.length;
      deltaLast3VsPrev3 = lastAvg - prevAvg;
      if (deltaLast3VsPrev3 >= 0.35) {
        trend = "improving";
      } else if (deltaLast3VsPrev3 <= -0.35) {
        trend = "declining";
      }
    }

    const dimTotals = new Map<string, { sum: number; count: number }>();
    for (const record of sorted) {
      if (!record.dimensionScores) {
        continue;
      }
      for (const [dim, val] of Object.entries(record.dimensionScores)) {
        if (typeof val !== "number") {
          continue;
        }
        const entry = dimTotals.get(dim);
        if (entry) {
          entry.sum += val;
          entry.count += 1;
        } else {
          dimTotals.set(dim, { sum: val, count: 1 });
        }
      }
    }

    const dimensionAverages: Record<string, number> = {};
    for (const [dim, entry] of dimTotals.entries()) {
      dimensionAverages[dim] = entry.sum / entry.count;
    }

    summaries.push({
      taskType,
      count,
      latestScore: latest.rubricScore,
      averageScore,
      latestBand: latest.estimatedTaskBand,
      averageBand,
      deltaLast3VsPrev3,
      trend,
      points: sorted.map((r) => ({
        attemptId: r.attemptId,
        itemId: r.itemId,
        timestampMs: r.timestampMs,
        rubricScore: r.rubricScore,
        estimatedTaskBand: r.estimatedTaskBand,
        wordCount: r.wordCount,
      })),
      dimensionAverages,
    });
  }

  return summaries.sort((a, b) => a.taskType.localeCompare(b.taskType));
}

function formatUtcDateKey(dayStartMs: number): string {
  return new Date(dayStartMs).toISOString().slice(0, 10);
}

/** Aggregate attempts and active minutes across the 28 UTC days ending at `nowMs`. */
export function computeDailyActivity28d(
  records: readonly { timestampMs: number; timeSpentMs?: number }[],
  nowMs: number,
  dailyCapMin: number,
): DailyActivityDay[] {
  const endDayIndex = Math.floor(nowMs / MS_PER_DAY);
  const startDayIndex = endDayIndex - 27;
  const buckets = new Map<number, { attempts: number; activeMs: number }>();

  for (const record of records) {
    const dayIndex = Math.floor(record.timestampMs / MS_PER_DAY);
    if (dayIndex < startDayIndex || dayIndex > endDayIndex) {
      continue;
    }
    const current = buckets.get(dayIndex) ?? { attempts: 0, activeMs: 0 };
    current.attempts += 1;
    current.activeMs += Math.max(0, record.timeSpentMs ?? 0);
    buckets.set(dayIndex, current);
  }

  const safeCap = Math.max(0, dailyCapMin);
  const days: DailyActivityDay[] = [];
  for (let dayIndex = startDayIndex; dayIndex <= endDayIndex; dayIndex += 1) {
    const dayStartMs = dayIndex * MS_PER_DAY;
    const bucket = buckets.get(dayIndex);
    const activeMinutes = bucket ? bucket.activeMs / 60_000 : 0;
    const cappedMinutes = safeCap > 0 ? Math.min(safeCap, activeMinutes) : activeMinutes;
    days.push({
      dateKey: formatUtcDateKey(dayStartMs),
      dayStartMs,
      attempts: bucket?.attempts ?? 0,
      activeMinutes,
      cappedMinutes,
      goalMet: safeCap > 0 && activeMinutes >= safeCap,
    });
  }

  return days;
}

/** Canonical TOEFL 2026 task type identifiers ordered across Reading, Writing, and Speaking. */
export type CoreTaskType =
  | "complete_the_words"
  | "daily_life"
  | "academic_passage"
  | "build_a_sentence"
  | "write_email"
  | "academic_discussion"
  | "interview";

/** Readiness and volume standing for a single TOEFL 2026 task type. */
export interface TaskTypeStanding {
  taskType: CoreTaskType;
  section: "reading" | "writing" | "speaking";
  kind: "objective" | "constructed";
  attempts: number;
  readinessPct: number | null;
  metricLabel: string;
  detailLabel: string;
}

/** Top 3 focus and Top 3 safest task-type standings across all 7 question types. */
export interface TaskTypeStandingsResult {
  all: TaskTypeStanding[];
  needsWork: TaskTypeStanding[];
  safest: TaskTypeStanding[];
}

const CANONICAL_TASK_META: ReadonlyArray<{
  taskType: CoreTaskType;
  section: "reading" | "writing" | "speaking";
  kind: "objective" | "constructed";
}> = [
  { taskType: "complete_the_words", section: "reading", kind: "objective" },
  { taskType: "daily_life", section: "reading", kind: "objective" },
  { taskType: "academic_passage", section: "reading", kind: "objective" },
  { taskType: "build_a_sentence", section: "writing", kind: "objective" },
  { taskType: "write_email", section: "writing", kind: "constructed" },
  { taskType: "academic_discussion", section: "writing", kind: "constructed" },
  { taskType: "interview", section: "speaking", kind: "constructed" },
];

/**
 * Rank all 7 TOEFL 2026 task types into Top 3 needing focus (`needsWork`) and Top 3 safest
 * right now (`safest`), with zero overlap and never marking untested tasks as safe.
 */
export function computeTaskTypeStandings(
  objectiveRecords: readonly ObjectiveAttemptRecord[],
  constructedTrends: readonly ConstructedTrendSummary[],
): TaskTypeStandingsResult {
  const objectiveBuckets = new Map<string, { items: number; correct: number; total: number }>();
  for (const record of objectiveRecords) {
    const { correct, total } = resolveRecordCounts(record);
    const prev = objectiveBuckets.get(record.taskType) ?? { items: 0, correct: 0, total: 0 };
    objectiveBuckets.set(record.taskType, {
      items: prev.items + 1,
      correct: prev.correct + correct,
      total: prev.total + total,
    });
  }

  const trendByType = new Map<string, ConstructedTrendSummary>();
  for (const trend of constructedTrends) {
    trendByType.set(trend.taskType, trend);
  }

  const scored = CANONICAL_TASK_META.map((meta, orderIdx) => {
    if (meta.kind === "objective") {
      const bucket = objectiveBuckets.get(meta.taskType);
      const total = bucket?.total ?? 0;
      const correct = bucket?.correct ?? 0;
      const itemAttempts = bucket?.items ?? 0;

      if (total === 0) {
        return {
          standing: {
            taskType: meta.taskType,
            section: meta.section,
            kind: meta.kind,
            attempts: 0,
            readinessPct: null,
            metricLabel: "Not practiced",
            detailLabel: "0 attempts",
          } satisfies TaskTypeStanding,
          sortScore: -1,
          orderIdx,
        };
      }

      const rawPct = Math.round((correct / total) * 100);
      const sortScore = computeSmoothedAccuracy(correct, total) * 100;
      return {
        standing: {
          taskType: meta.taskType,
          section: meta.section,
          kind: meta.kind,
          attempts: total,
          readinessPct: rawPct,
          metricLabel: `${rawPct}%`,
          detailLabel: `${correct}/${total} correct (${itemAttempts} ${
            itemAttempts === 1 ? "item" : "items"
          })`,
        } satisfies TaskTypeStanding,
        sortScore,
        orderIdx,
      };
    }

    const trend = trendByType.get(meta.taskType);
    if (!trend || trend.count === 0) {
      return {
        standing: {
          taskType: meta.taskType,
          section: meta.section,
          kind: meta.kind,
          attempts: 0,
          readinessPct: null,
          metricLabel: "Not practiced",
          detailLabel: "0 graded",
        } satisfies TaskTypeStanding,
        sortScore: -1,
        orderIdx,
      };
    }

    const sortScore = (trend.averageScore / 5) * 100;
    const readinessPct = Math.round(sortScore);
    return {
      standing: {
        taskType: meta.taskType,
        section: meta.section,
        kind: meta.kind,
        attempts: trend.count,
        readinessPct,
        metricLabel: `${trend.averageScore.toFixed(1)} / 5`,
        detailLabel: `Est. band ${trend.averageBand.toFixed(1)} · ${trend.count} graded`,
      } satisfies TaskTypeStanding,
      sortScore,
      orderIdx,
    };
  });

  const needsWorkSorted = [...scored].sort((a, b) => {
    const aUntested = a.standing.attempts === 0 ? 0 : 1;
    const bUntested = b.standing.attempts === 0 ? 0 : 1;
    if (aUntested !== bUntested) return aUntested - bUntested;
    if (a.sortScore !== b.sortScore) return a.sortScore - b.sortScore;
    if (a.standing.attempts !== b.standing.attempts)
      return a.standing.attempts - b.standing.attempts;
    return a.orderIdx - b.orderIdx;
  });
  const needsWork = needsWorkSorted.slice(0, 3).map((entry) => entry.standing);
  const needsWorkSet = new Set(needsWork.map((item) => item.taskType));

  const safestSorted = scored
    .filter((entry) => entry.standing.attempts > 0 && !needsWorkSet.has(entry.standing.taskType))
    .sort((a, b) => {
      if (b.sortScore !== a.sortScore) return b.sortScore - a.sortScore;
      if (b.standing.attempts !== a.standing.attempts) {
        return b.standing.attempts - a.standing.attempts;
      }
      return a.orderIdx - b.orderIdx;
    });
  const safest = safestSorted.slice(0, 3).map((entry) => entry.standing);

  return {
    all: scored.map((entry) => entry.standing),
    needsWork,
    safest,
  };
}

/** Single chronological data point for the per-task progress line chart. */
export interface TaskProgressPoint {
  index: number;
  timestampMs: number;
  label: string;
  scorePct: number;
  rawScore: number;
  maxScore: number;
  estimatedBand?: number;
  itemCount: number;
  detailLabel: string;
}

/** Chronological progress time series for one canonical 2026 TOEFL iBT task type. */
export interface TaskProgressSeries {
  taskType: CoreTaskType;
  section: "reading" | "writing" | "speaking";
  kind: "objective" | "constructed";
  points: TaskProgressPoint[];
  latestPct: number | null;
  deltaPct: number | null;
}

/**
 * Build chronological per-task progress series across all 7 TOEFL 2026 task types.
 * Objective attempts sharing a `(taskType, sessionId)` are aggregated into a single session
 * point; interview question grades sharing a `sessionId` are averaged into one session point.
 */
export function computeTaskTypeProgressSeries(
  objectiveRecords: readonly ObjectiveAttemptRecord[],
  constructedRecords: readonly ConstructedGradeRecord[],
): TaskProgressSeries[] {
  return CANONICAL_TASK_META.map((meta) => {
    if (meta.kind === "objective") {
      const grouped = new Map<
        string,
        {
          correct: number;
          total: number;
          itemCount: number;
          timestampMs: number;
          label: string;
        }
      >();

      objectiveRecords.forEach((rec, idx) => {
        if (rec.taskType !== meta.taskType) {
          return;
        }
        const { correct, total } = resolveRecordCounts(rec);
        const key = rec.sessionId ? `sess:${rec.sessionId}` : `solo:${idx}:${rec.itemId}`;
        const existing = grouped.get(key);
        if (existing) {
          existing.correct += correct;
          existing.total += total;
          existing.itemCount += 1;
          if (rec.timestampMs > existing.timestampMs) {
            existing.timestampMs = rec.timestampMs;
          }
          if (!existing.label && rec.sessionLabel) {
            existing.label = rec.sessionLabel;
          }
        } else {
          grouped.set(key, {
            correct,
            total,
            itemCount: 1,
            timestampMs: rec.timestampMs,
            label: rec.sessionLabel || "Practice",
          });
        }
      });

      const sorted = [...grouped.values()].sort((a, b) => a.timestampMs - b.timestampMs);
      const points: TaskProgressPoint[] = sorted.map((group, idx) => {
        const scorePct = group.total > 0 ? Math.round((group.correct / group.total) * 100) : 0;
        return {
          index: idx + 1,
          timestampMs: group.timestampMs,
          label: group.label,
          scorePct,
          rawScore: group.correct,
          maxScore: group.total,
          itemCount: group.itemCount,
          detailLabel: `${group.correct}/${group.total} (${scorePct}%)`,
        };
      });

      const first = points[0];
      const last = points[points.length - 1];
      return {
        taskType: meta.taskType,
        section: meta.section,
        kind: meta.kind,
        points,
        latestPct: last ? last.scorePct : null,
        deltaPct: points.length >= 2 && first && last ? last.scorePct - first.scorePct : null,
      };
    }

    const filtered = constructedRecords.filter((rec) => rec.taskType === meta.taskType);
    const grouped = new Map<
      string,
      {
        sumScore: number;
        sumBand: number;
        count: number;
        timestampMs: number;
        label: string;
      }
    >();

    filtered.forEach((rec, idx) => {
      const groupBySession = meta.taskType === "interview" && Boolean(rec.sessionId);
      const key = groupBySession ? `sess:${rec.sessionId}` : `attempt:${rec.attemptId || idx}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.sumScore += rec.rubricScore;
        existing.sumBand += rec.estimatedTaskBand;
        existing.count += 1;
        if (rec.timestampMs > existing.timestampMs) {
          existing.timestampMs = rec.timestampMs;
        }
        if (!existing.label && rec.sessionLabel) {
          existing.label = rec.sessionLabel;
        }
      } else {
        grouped.set(key, {
          sumScore: rec.rubricScore,
          sumBand: rec.estimatedTaskBand,
          count: 1,
          timestampMs: rec.timestampMs,
          label: rec.sessionLabel || "Practice",
        });
      }
    });

    const sorted = [...grouped.values()].sort((a, b) => a.timestampMs - b.timestampMs);
    const points: TaskProgressPoint[] = sorted.map((group, idx) => {
      const avgScore = group.sumScore / Math.max(1, group.count);
      const avgBand = group.sumBand / Math.max(1, group.count);
      const roundedScore = Number(avgScore.toFixed(1));
      const roundedBand = Number(avgBand.toFixed(1));
      const scorePct = Math.round((avgScore / 5) * 100);
      return {
        index: idx + 1,
        timestampMs: group.timestampMs,
        label: group.label,
        scorePct,
        rawScore: roundedScore,
        maxScore: 5,
        estimatedBand: roundedBand,
        itemCount: group.count,
        detailLabel: `${roundedScore.toFixed(1)}/5 · Band ${roundedBand.toFixed(1)}`,
      };
    });

    const first = points[0];
    const last = points[points.length - 1];
    return {
      taskType: meta.taskType,
      section: meta.section,
      kind: meta.kind,
      points,
      latestPct: last ? last.scorePct : null,
      deltaPct: points.length >= 2 && first && last ? last.scorePct - first.scorePct : null,
    };
  });
}
