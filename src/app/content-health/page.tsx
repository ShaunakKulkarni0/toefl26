import { TASK_TYPES, type McqOptionKey, type TaskType } from "@/core/schemas";
import { loadServerContent } from "@/server/content/content_service";
import { DraftGeneratorView } from "@/ui/components/draft_generator_view";

export const dynamic = "force-dynamic";

const DIFFICULTIES = [1, 2, 3, 4, 5] as const;
const OPTION_KEYS: readonly McqOptionKey[] = ["A", "B", "C", "D"];

const TASK_LABELS: Record<TaskType, string> = {
  complete_the_words: "Complete the Words",
  daily_life: "Read in Daily Life",
  academic_passage: "Academic Passage",
  build_a_sentence: "Build a Sentence",
  write_email: "Write an Email",
  academic_discussion: "Academic Discussion",
  interview: "Take an Interview",
};

/**
 * Server Component rendering content bank coverage matrix (type x difficulty 1..5),
 * MCQ answer key balance, and line-level validation diagnostics.
 */
export default function ContentHealthPage() {
  const { index, report } = loadServerContent();

  return (
    <div className="space-y-8">
      <section className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Content Bank Health</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Live YAML schema and pedagogical validation across items, mocks, and configuration files.
        </p>
      </section>

      {/* Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs uppercase text-[var(--text-secondary)]">Validated Items</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{index.itemsById.size}</div>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs uppercase text-[var(--text-secondary)]">Validated Mocks</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{index.mocksById.size}</div>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs uppercase text-[var(--text-secondary)]">Errors</div>
          <div
            className={`mt-1 text-2xl font-bold tabular-nums ${
              report.errorCount > 0
                ? "text-rose-700 dark:text-rose-300"
                : "text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {report.errorCount}
          </div>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs uppercase text-[var(--text-secondary)]">Warnings</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {report.warningCount}
          </div>
        </div>
      </section>

      {/* Coverage Matrix */}
      <section aria-labelledby="coverage-heading" className="space-y-3">
        <h2 id="coverage-heading" className="text-lg font-semibold">
          Bank Coverage Matrix (Task Type &times; Difficulty 1&ndash;5)
        </h2>
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-secondary)]">
                <th className="px-4 py-3 font-medium">Task Type</th>
                {DIFFICULTIES.map((diff) => (
                  <th key={diff} className="px-4 py-3 text-center font-medium">
                    Diff {diff}
                  </th>
                ))}
                <th className="px-4 py-3 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {TASK_TYPES.map((taskType) => {
                const counts = report.coverage[taskType];
                const total = DIFFICULTIES.reduce((sum, d) => sum + (counts[d] ?? 0), 0);
                return (
                  <tr
                    key={taskType}
                    className="border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <td className="px-4 py-3 font-medium">{TASK_LABELS[taskType]}</td>
                    {DIFFICULTIES.map((diff) => {
                      const val = counts[diff] ?? 0;
                      const cellClass =
                        val === 0
                          ? "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                          : "text-[var(--text-primary)]";
                      return (
                        <td
                          key={diff}
                          className={`px-4 py-3 text-center tabular-nums ${cellClass}`}
                        >
                          {val}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{total}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {report.coverageGaps.length > 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Empty cells: {report.coverageGaps.join(", ")}
          </p>
        ) : null}
      </section>

      {/* MCQ Answer Balance */}
      <section aria-labelledby="balance-heading" className="space-y-3">
        <h2 id="balance-heading" className="text-lg font-semibold">
          MCQ Answer Key Distribution
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {(["daily_life", "academic_passage"] as const).map((taskType) => {
            const dist = report.answerBalance[taskType];
            const total = OPTION_KEYS.reduce((sum, key) => sum + (dist[key] ?? 0), 0);
            return (
              <div
                key={taskType}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{TASK_LABELS[taskType]}</h3>
                  <span className="text-xs text-[var(--text-secondary)]">{total} questions</span>
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                  {OPTION_KEYS.map((opt) => {
                    const count = dist[opt] ?? 0;
                    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                    return (
                      <div
                        key={opt}
                        className="rounded border border-[var(--border-subtle)] px-2 py-2"
                      >
                        <div className="font-semibold">Option {opt}</div>
                        <div className="mt-1 text-base font-bold tabular-nums">{count}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{pct}%</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Validation Issues */}
      <section aria-labelledby="issues-heading" className="space-y-3">
        <h2 id="issues-heading" className="text-lg font-semibold">
          Validation Issues ({report.issues.length})
        </h2>
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {report.issues.length === 0 ? (
            <div className="p-6 text-sm text-emerald-700 dark:text-emerald-300">
              All content YAML files passed validation with 0 issues.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] uppercase text-[var(--text-secondary)]">
                  <th className="px-4 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium">Location (file:line)</th>
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Message</th>
                </tr>
              </thead>
              <tbody>
                {report.issues.map((issue, idx) => (
                  <tr
                    key={`${issue.file}-${issue.line}-${issue.code}-${idx}`}
                    className="border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-medium uppercase ${
                          issue.severity === "error"
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                        }`}
                      >
                        {issue.severity}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {issue.file}:{issue.line}
                    </td>
                    <td className="px-4 py-3 font-mono">{issue.code}</td>
                    <td className="px-4 py-3">{issue.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <DraftGeneratorView />
    </div>
  );
}
