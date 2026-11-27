import Link from "next/link";
import { computeConstructedTrends, computeTaskTypeStandings } from "@/core";
import { buildObjectiveAttemptRecords, getAggregatedErrorRows } from "@/app/api/_shared";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import { TaskFocusSummaryWidget } from "@/ui/components/widget_task_focus_summary";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

interface PrimaryCard {
  title: string;
  href: string;
  actionLabel: string;
  description: string;
}

const PRIMARY_CARDS: readonly PrimaryCard[] = [
  {
    title: "Mock test",
    href: "/mock",
    actionLabel: "Open mock hub",
    description:
      "Full timed 2026 iBT simulation in Exam Mode: adaptive Reading, linear Writing, " +
      "auto-paced Speaking Interview, and rubric score report.",
  },
  {
    title: "Practice",
    href: "/practice",
    actionLabel: "Start practice",
    description:
      "Targeted drills across all 7 task types with difficulty 1–5, Mixed, or Adaptive " +
      "selection, Strategy Tips, Tutor Chat, and AI grading.",
  },
  {
    title: "Dashboard",
    href: "/dashboard",
    actionLabel: "View diagnostics",
    description:
      "Estimated 1–6 band history, strengths and speed diagnostics, difficulty heatmap, " +
      "error log, and 28-day study activity.",
  },
];

function computeDaysToTestDay(testDate: string | null): number | null {
  if (!testDate) {
    return null;
  }
  const trimmed = testDate.trim();
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);

  let targetUtcMs: number;
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]) - 1;
    const day = Number(dateOnly[3]);
    targetUtcMs = Date.UTC(year, month, day);
  } else {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    targetUtcMs = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  }

  return Math.ceil((targetUtcMs - todayUtcMs) / DAY_MS);
}

function formatStartedAt(startedAt: number): string {
  return new Date(startedAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Landing workspace matching UI-UX.md §7.1 with countdown, resume banner, and 3 primary cards. */
export default function HomePage() {
  const { index, report } = loadServerContent();
  const repo = getRepository();
  const settings = repo.getSettings();
  const mockSessions = repo.listSessions("mock");
  const activeMock = mockSessions.find((session) => session.status === "in_progress") ?? null;
  const daysToTest = computeDaysToTestDay(settings.testDate);
  const allResponses = repo.listAllResponses();
  const hasAttemptData = allResponses.length > 0;
  const taskStandings = hasAttemptData
    ? computeTaskTypeStandings(
        buildObjectiveAttemptRecords(allResponses, index),
        computeConstructedTrends(
          getAggregatedErrorRows(allResponses, repo.listAllGrades()).constructedRecords,
        ),
      )
    : null;

  const secondaryLinks = [
    {
      title: "Review queue",
      href: "/review",
      meta: "Spaced repetition",
    },
    {
      title: "Task sandbox",
      href: "/sandbox",
      meta: "All 7 renderers",
    },
    {
      title: "Settings",
      href: "/settings",
      meta: "Preferences & data",
    },
    {
      title: "Content health",
      href: "/content-health",
      meta:
        `${index.itemsById.size} validated items · ` +
        `${index.mocksById.size} mocks` +
        (report.errorCount > 0 ? ` · ${report.errorCount} errors` : ""),
    },
  ] as const;

  return (
    <div className="space-y-8">
      <header
        className={
          "flex flex-wrap items-end justify-between gap-4 " +
          "border-b border-[var(--border-subtle)] pb-6"
        }
      >
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            TOEFL26 Trainer
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
            Local-first 2026 TOEFL iBT preparation across Reading, Writing, and Speaking.
          </p>
        </div>

        <div
          className={
            "rounded-[3px] border border-[var(--border-subtle)] " +
            "bg-[var(--bg-surface)] px-4 py-2.5 text-sm"
          }
        >
          {daysToTest !== null && daysToTest >= 0 ? (
            <div className="flex items-center gap-3">
              <span className="font-semibold text-[var(--text-primary)]">
                {daysToTest} {daysToTest === 1 ? "day" : "days"} to test day
              </span>
              {settings.testDate ? (
                <span className="text-xs text-[var(--text-secondary)]">({settings.testDate})</span>
              ) : null}
            </div>
          ) : daysToTest !== null ? (
            <div className="flex items-center gap-3">
              <span className="text-[var(--text-secondary)]">
                Test date passed ({settings.testDate})
              </span>
              <Link href="/settings" className="font-medium text-[var(--accent)] hover:underline">
                Update in Settings
              </Link>
            </div>
          ) : (
            <Link href="/settings" className="font-medium text-[var(--accent)] hover:underline">
              Set test date in Settings
            </Link>
          )}
        </div>
      </header>

      {activeMock ? (
        <section aria-label="Resume in-progress mock test">
          <Link
            href={`/mock/${activeMock.id}`}
            className={
              "flex flex-wrap items-center justify-between gap-4 rounded-[3px] " +
              "border border-[var(--accent)] bg-[var(--exam-selected-bg)] " +
              "px-5 py-4 transition-colors hover:bg-[var(--bg-surface)]"
            }
          >
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
                In-progress mock test
              </p>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Continue where you left off
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Started {formatStartedAt(activeMock.startedAt)}
                {activeMock.mockId ? ` · Blueprint ${activeMock.mockId}` : ""}
              </p>
            </div>
            <span
              className={
                "rounded-[3px] bg-[var(--accent)] px-4 py-2 text-sm " + "font-medium text-white"
              }
            >
              Resume mock
            </span>
          </Link>
        </section>
      ) : null}

      <section aria-label="Primary workspaces" className="grid gap-4 md:grid-cols-3">
        {PRIMARY_CARDS.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className={
              "flex flex-col justify-between rounded-[3px] border " +
              "border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 " +
              "transition-colors hover:border-[var(--accent)]"
            }
          >
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">{card.title}</h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {card.description}
              </p>
            </div>
            <span className="mt-5 text-sm font-medium text-[var(--accent)]">
              {card.actionLabel} →
            </span>
          </Link>
        ))}
      </section>

      {taskStandings ? <TaskFocusSummaryWidget standings={taskStandings} /> : null}

      <section aria-label="Secondary utilities" className="space-y-2">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {secondaryLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={
                "flex items-center justify-between gap-2 rounded-[3px] border " +
                "border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 " +
                "text-sm transition-colors hover:border-[var(--accent)]"
              }
            >
              <span className="font-medium text-[var(--text-primary)]">{item.title}</span>
              <span className="text-xs text-[var(--text-secondary)]">{item.meta}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
