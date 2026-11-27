import Link from "next/link";
import { ArrowRight, CheckCircle2, Target } from "lucide-react";
import type { TaskTypeStanding, TaskTypeStandingsResult } from "@/core/analytics";

const TASK_LABELS: Readonly<Record<TaskTypeStanding["taskType"], string>> = {
  complete_the_words: "Complete the Words",
  daily_life: "Read in Daily Life",
  academic_passage: "Academic Passage",
  build_a_sentence: "Build a Sentence",
  write_email: "Write an Email",
  academic_discussion: "Academic Discussion",
  interview: "Take an Interview",
};

const SECTION_LABELS: Readonly<Record<TaskTypeStanding["section"], string>> = {
  reading: "Reading",
  writing: "Writing",
  speaking: "Speaking",
};

function StandingRow({
  rank,
  item,
  tone,
}: {
  rank: number;
  item: TaskTypeStanding;
  tone: "focus" | "safe";
}) {
  const rankCls =
    tone === "focus"
      ? "border-[#B3261E]/35 bg-[#B3261E]/10 text-[#B3261E]"
      : "border-[#1B5E20]/35 bg-[#1B5E20]/10 text-[#1B5E20]";

  return (
    <li className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={[
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] border",
            "text-xs font-bold tabular-nums",
            rankCls,
          ].join(" ")}
        >
          {rank}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {TASK_LABELS[item.taskType]}
            </span>
            <span
              className={[
                "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                "px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide",
                "text-[var(--text-secondary)]",
              ].join(" ")}
            >
              {SECTION_LABELS[item.section]}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">{item.metricLabel}</span> ·{" "}
            {item.detailLabel}
          </p>
        </div>
      </div>

      <Link
        href={`/practice?taskType=${item.taskType}`}
        className={[
          "inline-flex shrink-0 items-center gap-1 rounded-[3px] border",
          "border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs",
          "font-medium text-[#1F3A5F] hover:border-[#1F3A5F]",
        ].join(" ")}
      >
        <span>Practice</span>
        <ArrowRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    </li>
  );
}

/**
 * Compact 2-column summary highlighting the Top 3 question types needing focus
 * and the Top 3 safest question types right now.
 */
export function TaskFocusSummaryWidget({
  standings,
  title = "Question-Type Priorities",
}: {
  standings: TaskTypeStandingsResult;
  title?: string;
}) {
  const cardCls = "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5";

  return (
    <section aria-labelledby="task-focus-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="task-focus-heading" className="text-base font-semibold text-[var(--text-primary)]">
          {title}
        </h2>
        <span className="text-xs text-[var(--text-secondary)]">
          Ranked across all 7 task types by current accuracy and graded rubric averages
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={cardCls}>
          <div className="mb-3 flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <Target className="h-4 w-4 text-[#B3261E]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Work on Most (Top 3)
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Untested or lowest-scoring question types right now
              </p>
            </div>
          </div>
          <ol className="divide-y divide-[var(--border-subtle)]">
            {standings.needsWork.map((item, idx) => (
              <StandingRow key={item.taskType} rank={idx + 1} item={item} tone="focus" />
            ))}
          </ol>
        </div>

        <div className={cardCls}>
          <div className="mb-3 flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <CheckCircle2 className="h-4 w-4 text-[#1B5E20]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Safest Right Now (Top 3)
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Highest accuracy and rubric stability across practiced tasks
              </p>
            </div>
          </div>
          {standings.safest.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-secondary)]">
              Complete a practice set or mock test to see your strongest question types.
            </p>
          ) : (
            <ol className="divide-y divide-[var(--border-subtle)]">
              {standings.safest.map((item, idx) => (
                <StandingRow key={item.taskType} rank={idx + 1} item={item} tone="safe" />
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
