"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ThemeToggleWidget } from "./widget_theme_toggle";

interface NavItem {
  href: string;
  label: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/mock", label: "Mock Test" },
  { href: "/practice", label: "Practice" },
  { href: "/review", label: "Review" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/sandbox", label: "Sandbox" },
  { href: "/settings", label: "Settings" },
];

const ACTIVE_MOCK_ROUTE_RE = /^\/mock\/[^/]+$/;

function isNavItemActive(pathname: string | null, href: string): boolean {
  if (!pathname) {
    return false;
  }
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function ShellAppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (pathname !== null && ACTIVE_MOCK_ROUTE_RE.test(pathname)) {
    return <>{children}</>;
  }

  return (
    <div className={"min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"}>
      <header
        data-print-hide="true"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      >
        <div
          className={
            "mx-auto flex w-full max-w-6xl flex-wrap items-center " +
            "justify-between gap-4 px-6 py-3"
          }
        >
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/"
              className={
                "text-base font-semibold tracking-tight " +
                "text-[var(--text-primary)] no-underline"
              }
            >
              TOEFL26 Trainer
            </Link>
            <nav aria-label="Primary" className="flex flex-wrap items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const active = isNavItemActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={
                      "rounded-[4px] px-2.5 py-1.5 text-sm font-medium no-underline " +
                      (active
                        ? "bg-[var(--exam-selected-bg)] text-[var(--accent)]"
                        : "text-[var(--text-secondary)] " +
                          "hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]")
                    }
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center">
            <ThemeToggleWidget />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>

      <footer
        data-print-hide="true"
        className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      >
        <div className={"mx-auto w-full max-w-6xl px-6 py-4 text-xs text-[var(--text-secondary)]"}>
          Not affiliated with or endorsed by ETS. TOEFL and TOEFL iBT are registered trademarks of
          ETS. Scores are estimates.
        </div>
      </footer>
    </div>
  );
}
