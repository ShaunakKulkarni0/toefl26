"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const THEME_STORAGE_KEY = "toefl26_theme";

/** Supported application color themes. */
export type ThemeMode = "light" | "dark";

/** Props for the ThemeToggleWidget control. */
export interface ThemeToggleWidgetProps {
  className?: string;
}

function readStoredTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyDocumentTheme(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme;
}

/**
 * Accessible theme toggle switching between high-contrast Exam Light Mode and Dark Mode.
 * Persists preference under `localStorage["toefl26_theme"]`, defaulting to `"light"`.
 */
export function ThemeToggleWidget({ className = "" }: ThemeToggleWidgetProps) {
  const [theme, setTheme] = useState<ThemeMode>("light");

  useEffect(() => {
    const initialTheme = readStoredTheme();
    applyDocumentTheme(initialTheme);
    setTheme(initialTheme);
  }, []);

  function handleToggle() {
    const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";
    applyDocumentTheme(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage failures in restricted browsing contexts.
    }
    setTheme(nextTheme);
  }

  const isDark = theme === "dark";
  const btnCls = [
    "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]",
    "bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]",
    "shadow-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
    "focus-visible:ring-offset-1",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      onClick={handleToggle}
      data-print-hide="true"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={btnCls}
    >
      {isDark ? (
        <Sun className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Moon className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{isDark ? "Light Mode" : "Dark Mode"}</span>
    </button>
  );
}
