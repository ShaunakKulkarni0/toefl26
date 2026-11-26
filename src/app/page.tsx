import Link from "next/link";
import { loadServerContent } from "@/server/content/content_service";

export const dynamic = "force-dynamic";

/** Landing page summarizing available training modes, bank health, and milestone status. */
export default function HomePage() {
  const { index, report } = loadServerContent();

  const sections = [
    {
      title: "Task Sandbox",
      status: "Ready (M2)",
      href: "/sandbox",
      description:
        "Interactive task renderers for all 7 TOEFL26 task types, Mic Check, Strategy Tips, and keyboard navigation.",
    },
    {
      title: "Mock Test Mode",
      status: "Planned (M3)",
      href: null,
      description:
        "Full adaptive Reading (router + lower/upper stage 2), linear Writing, and Interview Speaking simulation.",
    },
    {
      title: "Practice Mode",
      status: "Planned (M5)",
      href: null,
      description:
        "Targeted drills across all 7 task types with difficulty 1–5, adaptive mode, and strategy tips.",
    },
    {
      title: "Diagnostics & Content Health",
      status: "Planned (M6)",
      href: null,
      description:
        "Skill-tag statistics, recurring error log, band history, and YAML content validation report.",
    },
  ];

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">2026 TOEFL iBT Preparation Workspace</h1>
        <p className="max-w-3xl text-base text-[var(--text-secondary)]">
          Local-first trainer covering Reading (Complete the Words, Read in Daily Life, Academic
          Passage), Writing (Build a Sentence, Write an Email, Academic Discussion), and Speaking
          (Take an Interview).
        </p>
        <p className="text-xs text-[var(--text-secondary)]">
          Content Bank: {index.itemsById.size} validated items • {index.mocksById.size} mocks •{" "}
          {report.errorCount} validation errors
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {sections.map((section) => {
          const cardContent = (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">{section.title}</h2>
                <span
                  className={`rounded px-2 py-0.5 text-xs font-medium ${
                    section.href
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                      : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {section.status}
                </span>
              </div>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">{section.description}</p>
            </>
          );

          if (section.href) {
            return (
              <Link
                key={section.title}
                href={section.href}
                className="block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--accent)]"
              >
                {cardContent}
              </Link>
            );
          }

          return (
            <article
              key={section.title}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              {cardContent}
            </article>
          );
        })}
      </section>
    </div>
  );
}
