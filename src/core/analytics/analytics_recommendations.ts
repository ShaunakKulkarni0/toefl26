import type { ErrorLogRow } from "./analytics_error_log";
import type { ConstructedTrendSummary, TagStat } from "./analytics_stats";

/** Single actionable practice recommendation capped at 3 items for UI display. */
export interface PracticeRecommendation {
  id: string;
  title: string;
  rule: string;
  taskType: string;
  difficulty?: number;
  tag?: string;
}

const DEFAULT_TASK_BY_ERROR_CATEGORY: Readonly<Record<string, string>> = {
  register: "write_email",
  social_convention: "write_email",
  task_goal: "write_email",
  discussion_novelty: "academic_discussion",
  cohesion: "academic_discussion",
  organisation: "academic_discussion",
  fluency: "interview",
  pronunciation: "interview",
  delivery: "interview",
};

function inferTaskTypeForError(row: ErrorLogRow): string {
  const latest = row.latestExample;
  if (latest) {
    return latest.taskType;
  }
  return DEFAULT_TASK_BY_ERROR_CATEGORY[row.category] ?? "write_email";
}

function formatLabel(slug: string): string {
  return slug.replace(/_/g, " ");
}

/** Build up to 3 deduplicated practice recommendations from tag stats, error rows, and trends. */
export function buildRecommendations(
  tagStats: readonly TagStat[],
  errorRows: readonly ErrorLogRow[],
  constructedTrends: readonly ConstructedTrendSummary[],
): PracticeRecommendation[] {
  const recommendations: PracticeRecommendation[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (rec: PracticeRecommendation): void => {
    if (recommendations.length >= 3) {
      return;
    }
    const dedupKey = `${rec.taskType}::${rec.tag ?? rec.rule}`;
    if (seenKeys.has(rec.id) || seenKeys.has(dedupKey)) {
      return;
    }
    seenKeys.add(rec.id);
    seenKeys.add(dedupKey);
    recommendations.push(rec);
  };

  const weakTags = tagStats
    .filter((stat) => stat.status === "weakness")
    .sort((a, b) => a.wilsonLB - b.wilsonLB || a.smoothedAccuracy - b.smoothedAccuracy);

  for (const stat of weakTags) {
    const taskType = stat.taskTypes[0] ?? "complete_the_words";
    const difficulty = stat.smoothedAccuracy < 0.45 ? 2 : 3;
    pushUnique({
      id: `rec-weak-${stat.tag}`,
      title: `Drill ${formatLabel(stat.tag)} (${Math.round(stat.smoothedAccuracy * 100)}%)`,
      rule: "weakness_tag",
      taskType,
      difficulty,
      tag: stat.tag,
    });
  }

  const speedTags = tagStats
    .filter((stat) => stat.status === "speed_issue")
    .sort((a, b) => {
      const ratioA = a.targetTimeMs > 0 ? a.medianTimeMs / a.targetTimeMs : 1;
      const ratioB = b.targetTimeMs > 0 ? b.medianTimeMs / b.targetTimeMs : 1;
      return ratioB - ratioA;
    });

  for (const stat of speedTags) {
    const taskType = stat.taskTypes[0] ?? "daily_life";
    pushUnique({
      id: `rec-speed-${stat.tag}`,
      title: `Timed pace drill: ${formatLabel(stat.tag)}`,
      rule: "speed_issue_tag",
      taskType,
      difficulty: 3,
      tag: stat.tag,
    });
  }

  const sortedErrors = [...errorRows].sort((a, b) => {
    const risingA = a.trend === "rising" ? 1 : 0;
    const risingB = b.trend === "rising" ? 1 : 0;
    if (risingA !== risingB) {
      return risingB - risingA;
    }
    return b.ratePer100Words - a.ratePer100Words || b.count - a.count;
  });

  for (const row of sortedErrors) {
    const taskType = inferTaskTypeForError(row);
    pushUnique({
      id: `rec-err-${row.category}`,
      title: `Fix ${formatLabel(row.category)} errors in ${formatLabel(taskType)}`,
      rule: "recurring_error",
      taskType,
    });
  }

  const weakTrends = [...constructedTrends]
    .filter((t) => t.trend === "declining" || t.averageScore < 3.5)
    .sort((a, b) => a.averageScore - b.averageScore);

  for (const trend of weakTrends) {
    pushUnique({
      id: `rec-trend-${trend.taskType}`,
      title: `Focused ${formatLabel(trend.taskType)} rubric practice`,
      rule: "constructed_trend",
      taskType: trend.taskType,
      difficulty: trend.averageScore < 2.5 ? 2 : 3,
    });
  }

  const developingTags = tagStats
    .filter((stat) => stat.status === "developing")
    .sort((a, b) => a.wilsonLB - b.wilsonLB);

  for (const stat of developingTags) {
    const taskType = stat.taskTypes[0] ?? "academic_passage";
    pushUnique({
      id: `rec-dev-${stat.tag}`,
      title: `Consolidate ${formatLabel(stat.tag)}`,
      rule: "developing_tag",
      taskType,
      difficulty: 3,
      tag: stat.tag,
    });
  }

  return recommendations.slice(0, 3);
}
