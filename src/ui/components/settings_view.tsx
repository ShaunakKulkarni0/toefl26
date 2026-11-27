"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Cpu, Download, Trash2, Upload } from "lucide-react";
import type { AppSettings, TokenUsageTotals } from "@/server/db/db_repository";
import type { GraderModeStatus } from "@/server/grader/grader_factory";

interface SettingsApiResponse {
  settings: AppSettings;
  grader?: GraderModeStatus;
  graderStatus?: GraderModeStatus;
  tokenUsage?: TokenUsageTotals;
}

const THEME_STORAGE_KEY = "toefl26_theme";

const DEFAULT_FORM_SETTINGS: AppSettings = {
  testDate: null,
  dailyCapMin: 180,
  theme: "light",
  interviewReadingWindow: {
    min_s: 4,
    max_s: 10,
    words_per_second: 3,
  },
  graderDoubleCheck: false,
};

function applyThemePreference(theme: "light" | "dark"): void {
  document.documentElement.dataset.theme = theme;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage restrictions.
  }
}

/**
 * Settings and local data management view covering exam preferences, theme, grader status,
 * token usage, JSON/CSV exports, JSON import, and two-step full data deletion.
 */
export function SettingsView() {
  const [form, setForm] = useState<AppSettings>(DEFAULT_FORM_SETTINGS);
  const [graderStatus, setGraderStatus] = useState<GraderModeStatus>({
    mode: "fake",
    model: "fake-grader-v1",
    hasApiKey: false,
  });
  const [tokenUsage, setTokenUsage] = useState<TokenUsageTotals>({
    tokensIn: 0,
    tokensOut: 0,
    totalTokens: 0,
    count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  const [resetStepConfirm, setResetStepConfirm] = useState(false);
  const [resetAck, setResetAck] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function loadSettings(): Promise<void> {
    setLoading(true);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to fetch settings (${res.status})`);
      }
      const json = (await res.json()) as SettingsApiResponse;
      if (json.settings) {
        setForm(json.settings);
        applyThemePreference(json.settings.theme);
      }
      const resolvedGrader = json.grader ?? json.graderStatus;
      if (resolvedGrader) {
        setGraderStatus(resolvedGrader);
      }
      if (json.tokenUsage) {
        setTokenUsage(json.tokenUsage);
      }
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load settings");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSettings();
  }, []);

  async function handleSave(e: React.FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const payload: Partial<AppSettings> = {
        testDate: form.testDate && form.testDate.trim() ? form.testDate.trim() : null,
        dailyCapMin: Math.max(15, Math.min(720, Math.round(form.dailyCapMin))),
        theme: form.theme,
        interviewReadingWindow: {
          min_s: Math.max(1, form.interviewReadingWindow.min_s),
          max_s: Math.max(form.interviewReadingWindow.min_s, form.interviewReadingWindow.max_s),
          words_per_second: Math.max(0.5, form.interviewReadingWindow.words_per_second),
        },
        graderDoubleCheck: form.graderDoubleCheck,
      };

      let res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 405) {
        res = await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Save failed (${res.status})`);
      }

      const json = (await res.json()) as SettingsApiResponse;
      if (json.settings) {
        setForm(json.settings);
        applyThemePreference(json.settings.theme);
      } else {
        applyThemePreference(form.theme);
      }
      setStatusMessage("Settings saved.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleImportJson(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const rawText = await file.text();
      const parsed: unknown = JSON.parse(rawText);
      const res = await fetch("/api/data/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Import failed (${res.status})`);
      }
      await loadSettings();
      setStatusMessage(`Imported backup "${file.name}" successfully.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to import JSON backup");
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  }

  async function handleConfirmReset(): Promise<void> {
    if (!resetAck) return;
    setResetting(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/data/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Reset failed (${res.status})`);
      }
      setResetStepConfirm(false);
      setResetAck(false);
      applyThemePreference("light");
      await loadSettings();
      setStatusMessage("All local sessions, responses, grades, and settings were deleted.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to delete local data");
    } finally {
      setResetting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Settings &amp; Data Management</h1>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
          Loading preferences...
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Settings &amp; Data Management</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Configure study targets, exam theme, AI grader options, and local SQLite backups.
        </p>
      </section>

      {statusMessage ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {/* Preferences Form */}
      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <h2 className="text-base font-semibold">Study &amp; Exam Preferences</h2>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="testDate" className="block text-sm font-medium">
              Target Test Date
            </label>
            <div className="flex items-center gap-2">
              <input
                id="testDate"
                type="date"
                value={form.testDate ?? ""}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    testDate: e.target.value || null,
                  }))
                }
                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
              {form.testDate ? (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, testDate: null }))}
                  className="rounded border border-[var(--border-subtle)] px-2.5 py-2 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dailyCapMin" className="block text-sm font-medium">
              Daily Study Cap (minutes)
            </label>
            <input
              id="dailyCapMin"
              type="number"
              min={15}
              max={720}
              step={5}
              value={form.dailyCapMin}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  dailyCapMin: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="themeSelect" className="block text-sm font-medium">
              UI Theme
            </label>
            <select
              id="themeSelect"
              value={form.theme}
              onChange={(e) => {
                const nextTheme = e.target.value === "dark" ? "dark" : "light";
                setForm((prev) => ({ ...prev, theme: nextTheme }));
                applyThemePreference(nextTheme);
              }}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="light">Light (Exam Default)</option>
              <option value="dark">Dark (Non-exam screens only)</option>
            </select>
          </div>

          <div className="flex items-start gap-3 pt-6">
            <input
              id="graderDoubleCheck"
              type="checkbox"
              checked={form.graderDoubleCheck}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, graderDoubleCheck: e.target.checked }))
              }
              className="mt-1 h-4 w-4 rounded border-[var(--border-subtle)]"
            />
            <div>
              <label htmlFor="graderDoubleCheck" className="block text-sm font-medium">
                Double-Check Constructed Grades
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Run a second rater pass (and tie-breaker if &ge; 2 points apart) on writing and
                speaking scores.
              </p>
            </div>
          </div>
        </div>

        <fieldset className="space-y-3 rounded border border-[var(--border-subtle)] p-4">
          <legend className="px-1 text-sm font-medium">Interview Reading Window</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="rwMinS" className="block text-xs text-[var(--text-secondary)]">
                Min Seconds
              </label>
              <input
                id="rwMinS"
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={form.interviewReadingWindow.min_s}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    interviewReadingWindow: {
                      ...prev.interviewReadingWindow,
                      min_s: Number(e.target.value) || 4,
                    },
                  }))
                }
                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rwMaxS" className="block text-xs text-[var(--text-secondary)]">
                Max Seconds
              </label>
              <input
                id="rwMaxS"
                type="number"
                min={2}
                max={60}
                step={0.5}
                value={form.interviewReadingWindow.max_s}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    interviewReadingWindow: {
                      ...prev.interviewReadingWindow,
                      max_s: Number(e.target.value) || 10,
                    },
                  }))
                }
                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rwWps" className="block text-xs text-[var(--text-secondary)]">
                Words / Second
              </label>
              <input
                id="rwWps"
                type="number"
                min={0.5}
                max={10}
                step={0.5}
                value={form.interviewReadingWindow.words_per_second}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    interviewReadingWindow: {
                      ...prev.interviewReadingWindow,
                      words_per_second: Number(e.target.value) || 3,
                    },
                  }))
                }
                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
            </div>
          </div>
        </fieldset>

        <div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>

      {/* Grader Status & Token Usage */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">AI Grader &amp; Token Usage</h2>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Active Mode</div>
            <div className="mt-1 text-sm font-semibold uppercase">{graderStatus.mode}</div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Model: {graderStatus.model || "—"}
            </div>
          </div>

          <div className="rounded border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Gemini API Key</div>
            <div className="mt-1 text-sm font-semibold">
              {graderStatus.hasApiKey ? "Configured" : "Not configured"}
            </div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Read from server environment only
            </div>
          </div>

          <div className="rounded border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Total Tokens (In / Out)</div>
            <div className="mt-1 text-sm font-semibold tabular-nums">
              {tokenUsage.totalTokens.toLocaleString()}
            </div>
            <div className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
              {tokenUsage.tokensIn.toLocaleString()} in • {tokenUsage.tokensOut.toLocaleString()}{" "}
              out
            </div>
          </div>

          <div className="rounded border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Graded Calls</div>
            <div className="mt-1 text-sm font-semibold tabular-nums">
              {tokenUsage.count.toLocaleString()}
            </div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Cached grades reuse stored output
            </div>
          </div>
        </div>

        {graderStatus.mode === "fake" && (
          <div className="mt-4 space-y-2 rounded border border-amber-400/60 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
            <p className="font-semibold">How to enable Gemini grading</p>
            <ol className="list-inside list-decimal space-y-1">
              <li>
                Open <code className="font-mono font-semibold">.env</code> in the project root, set{" "}
                <code className="font-mono font-semibold">GEMINI_API_KEY=&lt;your-key&gt;</code>,
                and ensure <code className="font-mono font-semibold">GRADER_MODE=gemini</code> and{" "}
                <code className="font-mono font-semibold">GEMINI_MODEL=gemini-4-hydrogen</code>.
              </li>
              <li>
                Restart the dev server (<code className="font-mono">npm run dev</code>) so the
                server reads the updated <code className="font-mono">.env</code>.
              </li>
              <li>
                Refresh this page to confirm <strong>Active Mode: GEMINI</strong>, then open any
                past mock report and select <strong>Re-grade all with Gemini</strong>.
              </li>
            </ol>
          </div>
        )}
      </section>

      {/* Export / Import / Reset */}
      <section className="space-y-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-semibold">Data Backup &amp; Reset</h2>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">Export Local Data</h3>
          <div className="flex flex-wrap gap-2.5">
            <a
              href="/api/data/export?format=json"
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:border-[var(--accent)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export Full JSON
            </a>
            <a
              href="/api/data/export?format=csv&table=responses"
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:border-[var(--accent)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Responses CSV
            </a>
            <a
              href="/api/data/export?format=csv&table=grades"
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:border-[var(--accent)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Grades CSV
            </a>
            <a
              href="/api/data/export?format=csv&table=errors"
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:border-[var(--accent)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Errors CSV
            </a>
          </div>
        </div>

        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
          <h3 className="text-sm font-medium">Import JSON Backup</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Restores sessions, responses, grades, review queue, and settings from an exported JSON
            file.
          </p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium hover:border-[var(--accent)]">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{importing ? "Importing..." : "Choose JSON Backup File"}</span>
            <input
              type="file"
              accept="application/json,.json"
              disabled={importing}
              onChange={handleImportJson}
              className="sr-only"
            />
          </label>
        </div>

        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <h3 className="text-sm font-medium text-rose-700 dark:text-rose-300">Danger Zone</h3>
          {!resetStepConfirm ? (
            <button
              type="button"
              onClick={() => {
                setResetStepConfirm(true);
                setResetAck(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete all my data
            </button>
          ) : (
            <div className="space-y-3 rounded-lg border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              <p className="font-semibold">
                Confirm permanent deletion of all local sessions, responses, grades, audio files,
                and settings?
              </p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={resetAck}
                  onChange={(e) => setResetAck(e.target.checked)}
                />
                <span>I understand this cannot be undone without a JSON backup.</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!resetAck || resetting}
                  onClick={handleConfirmReset}
                  className="rounded bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  {resetting ? "Deleting..." : "Confirm delete all data"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetStepConfirm(false);
                    setResetAck(false);
                  }}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
