import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggleWidget } from "@/ui/components/widget_theme_toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "TOEFL26 Trainer",
  description: "Local-first 2026 TOEFL iBT preparation tool",
};

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/mock", label: "Mock Test" },
  { href: "/practice", label: "Practice" },
  { href: "/review", label: "Review" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/sandbox", label: "Sandbox" },
  { href: "/settings", label: "Settings" },
] as const;

/** Root application shell with shared navigation, theme toggle, and ETS disclaimer footer. */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col antialiased">
        <header
          data-print-hide="true"
          className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5">
            <div className="flex flex-wrap items-center gap-6">
              <Link href="/" className="text-lg font-semibold tracking-tight">
                TOEFL26 Trainer
              </Link>
              <nav aria-label="Primary" className="flex flex-wrap items-center gap-4 text-sm">
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-[var(--text-secondary)] sm:inline">
                2026 iBT • Local-First
              </span>
              <ThemeToggleWidget />
            </div>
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
