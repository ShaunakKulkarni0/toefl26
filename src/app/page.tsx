import Link from "next/link";
import { loadServerContent } from "@/server/content/content_service";

export const dynamic = "force-dynamic";

/** Landing page summarizing all training modes, bank health, and quick links. */
export default function HomePage() {
  const { index, report } = loadServerContent();

  const sections = [
    {
      title: "Mock Test Mode",
      status: "Ready (M3+M4)",
      href: "/mock",
      description:
        "Full timed Exam Light Mode simulation: adaptive Reading, linear Writing, auto-paced Speaking Interview, and AI score report.",
    },
    {
      title: "Practice Mode",
      status: "Ready (M5)",
      href: "/practice",
      description:
        "Targeted drills across all 7 task types with difficulty 1–5/Mixed/Adaptive, Strategy Tips, Tutor Chat, and external grading.",
    },
    {
      title: "Spaced Review",
      status: "Ready (M5)",
      href: "/review",
      description:
        "Resurfaces objective mistakes on a 1/3/7-day schedule until answered correctly twice in a row.",
    },
    {
      title: "Diagnostics Dashboard",
      status: "Ready (M6)",
      href: "/dashboard",
      description:
        "Estimated band history, strengths/weaknesses/speed issues, difficulty heatmap, error log, 28-day activity, and recommendations.",
    },
    {
      title: "Task Sandbox",
      status: "Ready (M2)",
      href: "/sandbox",
      description:
        "Interactive keyboard-accessible preview of all 7 task renderers and microphone check.",
    },
    {
      title: "Settings & Data",
      status: "Ready (M6)",
      href: "/settings",
      description:
        "Test date countdown, daily cap, Exam Light/Dark theme, AI grader token usage, JSON/CSV export, import, and wipe.",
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
          {report.errorCount} validation errors •{" "}
          <Link href="/content-health" className="underline hover:text-[var(--text-primary)]">
            View Content Health
          </Link>
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((section) => (
          <Link
            key={section.title}
            href={section.href}
            className="block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--accent)]"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{section.title}</h2>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                {section.status}
              </span>
            </div>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">{section.description}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
