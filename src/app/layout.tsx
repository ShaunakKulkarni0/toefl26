import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "TOEFL26 Trainer",
  description: "Local-first 2026 TOEFL iBT preparation tool",
};

/** Root application shell with shared header navigation and ETS non-affiliation footer. */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col antialiased">
        <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
            <div className="flex items-center gap-6">
              <Link href="/" className="text-lg font-semibold tracking-tight">
                TOEFL26 Trainer
              </Link>
              <nav aria-label="Primary" className="flex items-center gap-4 text-sm">
                <Link
                  href="/"
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Home
                </Link>
                <Link
                  href="/sandbox"
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Task Sandbox
                </Link>
              </nav>
            </div>
            <span className="text-xs text-[var(--text-secondary)]">
              2026 iBT Format • Local-First
            </span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
        <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="mx-auto max-w-6xl px-6 py-4 text-xs text-[var(--text-secondary)]">
            Not affiliated with or endorsed by ETS. TOEFL and TOEFL iBT are registered trademarks
            of ETS. Scores are estimates.
          </div>
        </footer>
      </body>
    </html>
  );
}
