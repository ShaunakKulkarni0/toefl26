"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Maximize2,
  Mic,
  Minimize2,
  Play,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { MicCheckWidget } from "./widget_mic_check";

/** Normalized last-attempt metadata for a mock catalog card. */
interface MockAttemptSummary {
  sessionId: string;
  status: string;
  dateMs: number | null;
  estimatedBands: {
    overall: number | null;
    reading: number | null;
    writing: number | null;
    speaking: number | null;
  };
}

/** Normalized mock catalog entry returned by `GET /api/mocks`. */
export interface MockCatalogEntry {
  id: string;
  title: string;
  kind: "fixed" | "auto";
  description: string;
  lastAttempt: MockAttemptSummary | null;
}

/** Props for the Mock Test Picker client component. */
export interface MockPickerProps {
  initialMocks?: MockCatalogEntry[];
}

interface BrowserCapabilities {
  checked: boolean;
  mediaRecorder: boolean;
  getUserMedia: boolean;
  audioContext: boolean;
  fullscreen: boolean;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asNumberOrNull(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function normalizeAttempt(raw: Record<string, unknown>): MockAttemptSummary | null {
  const attemptObj = asRecord(raw.lastAttempt) ?? asRecord(raw.latestAttempt);
  const sessionId =
    (attemptObj?.sessionId as string | undefined) ??
    (attemptObj?.id as string | undefined) ??
    (raw.lastSessionId as string | undefined);

  if (!sessionId || typeof sessionId !== "string") {
    return null;
  }

  const status =
    (attemptObj?.status as string | undefined) ??
    (raw.lastStatus as string | undefined) ??
    "completed";

  const dateMs =
    asNumberOrNull(attemptObj?.completedAtMs) ??
    asNumberOrNull(attemptObj?.startedAtMs) ??
    asNumberOrNull(attemptObj?.updatedAtMs) ??
    asNumberOrNull(raw.lastAttemptAtMs) ??
    null;

  const bands =
    asRecord(attemptObj?.estimatedBands) ??
    asRecord(attemptObj?.bands) ??
    asRecord(raw.estimatedBands) ??
    asRecord(raw.lastBands);

  return {
    sessionId,
    status,
    dateMs,
    estimatedBands: {
      overall: asNumberOrNull(bands?.overall),
      reading: asNumberOrNull(bands?.reading),
      writing: asNumberOrNull(bands?.writing),
      speaking: asNumberOrNull(bands?.speaking),
    },
  };
}

function normalizeMocksPayload(payload: unknown): MockCatalogEntry[] {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(asRecord(payload)?.mocks)
      ? (asRecord(payload)?.mocks as unknown[])
      : [];

  const entries: MockCatalogEntry[] = [];
  for (const item of list) {
    const rec = asRecord(item);
    if (!rec || typeof rec.id !== "string") {
      continue;
    }
    const kind = rec.kind === "auto" ? "auto" : "fixed";
    const title = typeof rec.title === "string" ? rec.title : rec.id;
    const description = typeof rec.description === "string" ? rec.description : "";
    entries.push({
      id: rec.id,
      title,
      kind,
      description,
      lastAttempt: normalizeAttempt(rec),
    });
  }
  return entries;
}

function formatAttemptDate(ms: number | null): string {
  if (ms === null) {
    return "Not attempted yet";
  }
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

function formatBand(val: number | null): string {
  return val === null ? "—" : val.toFixed(1);
}

/**
 * Mock Test Picker displaying fixed and auto-assembled mocks, ~61 min breakdown,
 * browser capability checks, collapsible Mic Check, fullscreen suggestion, and launch controls.
 */
export function MockPicker({ initialMocks }: MockPickerProps) {
  const router = useRouter();
  const [mocks, setMocks] = useState<MockCatalogEntry[]>(initialMocks ?? []);
  const [loading, setLoading] = useState(!initialMocks);
  const [error, setError] = useState<string | null>(null);
  const [startingMockId, setStartingMockId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [showMicCheck, setShowMicCheck] = useState(false);
  const [micStatus, setMicStatus] = useState<boolean | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [capabilities, setCapabilities] = useState<BrowserCapabilities>({
    checked: false,
    mediaRecorder: false,
    getUserMedia: false,
    audioContext: false,
    fullscreen: false,
  });

  const loadMocks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/mocks", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to load mocks (${res.status}).`);
      }
      const data: unknown = await res.json();
      setMocks(normalizeMocksPayload(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load mock tests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialMocks) {
      void loadMocks();
    }
  }, [initialMocks, loadMocks]);

  useEffect(() => {
    const win = window as Window & { webkitAudioContext?: typeof AudioContext };
    setCapabilities({
      checked: true,
      mediaRecorder: typeof MediaRecorder !== "undefined",
      getUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
      audioContext: Boolean(window.AudioContext ?? win.webkitAudioContext),
      fullscreen: Boolean(document.documentElement.requestFullscreen),
    });
    setIsFullscreen(Boolean(document.fullscreenElement));

    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  async function handleToggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes or browsers.
    }
  }

  async function handleStartMock(mockId: string) {
    setStartingMockId(mockId);
    setStartError(null);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "mock", mockId }),
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => "");
        throw new Error(msg || `Unable to create session (${res.status}).`);
      }
      const data = asRecord(await res.json());
      const sessionObj = asRecord(data?.session);
      const sessionId =
        (data?.sessionId as string | undefined) ??
        (sessionObj?.id as string | undefined) ??
        (data?.id as string | undefined);
      if (!sessionId) {
        throw new Error("Server did not return a valid sessionId.");
      }
      router.push(`/mock/${sessionId}`);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Failed to start mock test.");
      setStartingMockId(null);
    }
  }

  const fixedMocks = mocks.filter((m) => m.kind === "fixed");
  const autoMocks = mocks.filter((m) => m.kind === "auto");
  const audioSupported = capabilities.mediaRecorder && capabilities.getUserMedia;

  const breakdownCardCls = [
    "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5",
  ].join(" ");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Full Mock Tests (2026 Format)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Simulate the adaptive TOEFL iBT exam in distraction-free Exam Light Mode with
            wall-clock timing and AI grading.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/practice"
            className={[
              "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "px-3 py-1.5 text-sm font-medium text-[var(--text-primary)]",
              "hover:border-[var(--accent)]",
            ].join(" ")}
          >
            Targeted Practice
          </Link>
          <Link
            href="/"
            className={[
              "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "px-3 py-1.5 text-sm font-medium text-[var(--text-primary)]",
              "hover:border-[var(--accent)]",
            ].join(" ")}
          >
            Home
          </Link>
        </div>
      </div>

      {/* ~61 Minute Breakdown */}
      <section
        aria-label="Mock test timing breakdown"
        className={[
          "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm",
        ].join(" ")}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Exam Structure (~61 Minutes Total)
            </h2>
          </div>
          <span
            className={[
              "rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
              "px-3 py-0.5 text-xs font-semibold text-[var(--text-secondary)]",
            ].join(" ")}
          >
            No Listening Section in this simulator
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className={breakdownCardCls}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
              1. Reading · ~30 min
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">
              Adaptive 2-Module Flow
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Module 1 Router + Module 2 (adaptive). Free navigation & Review within each module.
            </p>
          </div>
          <div className={breakdownCardCls}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
              2. Writing · ~23 min
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">
              3 Sequential Tasks
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Build a Sentence (10 items), Write an Email (7 min), Academic Discussion (10 min).
            </p>
          </div>
          <div className={breakdownCardCls}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
              3. Speaking · ~8 min
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">
              Take an Interview (Partial)
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              4 auto-paced interview questions (45s response each) with microphone audio capture.
            </p>
          </div>
        </div>
      </section>

      {/* Advisories, Browser Check, Fullscreen, and Collapsible Mic Check */}
      <section
        aria-label="Pre-exam checks and advisories"
        className={[
          "space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5",
        ].join(" ")}
      >
        <div
          role="note"
          className={[
            "flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3.5",
            "text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40",
            "dark:text-amber-100",
          ].join(" ")}
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">Do not refresh during the exam</p>
            <p className="mt-0.5 text-xs opacity-90">
              Timers run on wall-clock time and do not pause. Answers autosave continuously; if
              your tab reloads unexpectedly, your current step and remaining time will restore.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">Browser Support:</span>
            {capabilities.checked ? (
              <>
                <span
                  className={[
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium",
                    audioSupported
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                      : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
                  ].join(" ")}
                >
                  {audioSupported ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {audioSupported ? "Mic & MediaRecorder Ready" : "Mic Unavailable (Fallback OK)"}
                </span>
                <span
                  className={[
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium",
                    capabilities.audioContext
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                      : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
                  ].join(" ")}
                >
                  {capabilities.audioContext ? "Web Audio Ready" : "Basic Audio"}
                </span>
              </>
            ) : (
              <span className="text-[var(--text-secondary)]">Checking...</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {capabilities.fullscreen && (
              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                className={[
                  "inline-flex items-center gap-1.5 rounded-lg border",
                  "border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5",
                  "text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]",
                ].join(" ")}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isFullscreen ? "Exit Full-Screen" : "Suggest Full-Screen"}</span>
              </button>
            )}

            <button
              type="button"
              aria-expanded={showMicCheck}
              onClick={() => setShowMicCheck((prev) => !prev)}
              className={[
                "inline-flex items-center gap-1.5 rounded-lg border",
                "border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5",
                "text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]",
              ].join(" ")}
            >
              <Mic className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Microphone Check</span>
              {micStatus === true && (
                <span
                  className={[
                    "rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-900",
                  ].join(" ")}
                >
                  Passed
                </span>
              )}
              {showMicCheck ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {showMicCheck && (
          <div className="pt-2">
            <MicCheckWidget onComplete={(ok) => setMicStatus(ok)} />
          </div>
        )}
      </section>

      {startError && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          {startError}
        </div>
      )}

      {/* Mock Catalog */}
      {loading ? (
        <div aria-busy="true" className="grid gap-4 sm:grid-cols-2">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className={[
                "h-44 animate-pulse rounded-xl border border-[var(--border-subtle)]",
                "bg-[var(--bg-surface)] p-5",
              ].join(" ")}
            />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className={[
            "flex flex-wrap items-center justify-between gap-3 rounded-xl border",
            "border-red-300 bg-red-50 p-5 text-sm text-red-900",
          ].join(" ")}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadMocks()}
            className={[
              "inline-flex items-center gap-1.5 rounded-lg border border-red-400 bg-white",
              "px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100",
            ].join(" ")}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : mocks.length === 0 ? (
        <p
          className={[
            "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
            "p-6 text-sm text-[var(--text-secondary)]",
          ].join(" ")}
        >
          No mock definitions found.
        </p>
      ) : (
        <div className="space-y-8">
          <MockGroupSection
            title="Curated Fixed Mocks"
            subtitle={
              "Hand-curated full mock exams with fixed passages, writing tasks, " +
              "and pretest slots."
            }
            mocks={fixedMocks}
            startingMockId={startingMockId}
            onStart={handleStartMock}
          />
          <MockGroupSection
            title="Auto-Assembled Mocks"
            subtitle={
              "Seeded deterministic exams assembled from the reviewed item bank with " +
              "topic diversity."
            }
            mocks={autoMocks}
            startingMockId={startingMockId}
            onStart={handleStartMock}
          />
        </div>
      )}
    </div>
  );
}

interface MockGroupSectionProps {
  title: string;
  subtitle: string;
  mocks: MockCatalogEntry[];
  startingMockId: string | null;
  onStart: (mockId: string) => Promise<void>;
}

function MockGroupSection({
  title,
  subtitle,
  mocks,
  startingMockId,
  onStart,
}: MockGroupSectionProps) {
  if (mocks.length === 0) {
    return null;
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">{title}</h2>
        <p className="text-xs text-[var(--text-secondary)]">{subtitle}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {mocks.map((mock) => {
          const isStarting = startingMockId === mock.id;
          const attempt = mock.lastAttempt;
          return (
            <article
              key={mock.id}
              className={[
                "flex flex-col justify-between rounded-xl border border-[var(--border-subtle)]",
                "bg-[var(--bg-surface)] p-5 shadow-sm",
              ].join(" ")}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={[
                        "inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        "uppercase tracking-wide",
                        mock.kind === "fixed"
                          ? "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200"
                          : "bg-purple-100 text-purple-900 dark:bg-purple-950 " +
                            "dark:text-purple-200",
                      ].join(" ")}
                    >
                      {mock.kind === "fixed" ? "Fixed Mock" : "Auto Mock"}
                    </span>
                    <h3 className="mt-1.5 text-base font-semibold text-[var(--text-primary)]">
                      {mock.title}
                    </h3>
                  </div>
                </div>

                {mock.description && (
                  <p className="text-xs text-[var(--text-secondary)]">{mock.description}</p>
                )}

                <div
                  className={[
                    "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                    "p-3 text-xs",
                  ].join(" ")}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-medium text-[var(--text-secondary)]">Last attempt:</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {formatAttemptDate(attempt?.dateMs ?? null)}
                    </span>
                  </div>

                  {attempt && (
                    <div
                      className={[
                        "mt-2 grid grid-cols-4 gap-2 border-t border-[var(--border-subtle)] pt-2",
                      ].join(" ")}
                    >
                      <div>
                        <span className="block text-[10px] text-[var(--text-secondary)]">
                          Overall
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatBand(attempt.estimatedBands.overall)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-secondary)]">
                          Reading
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatBand(attempt.estimatedBands.reading)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-secondary)]">
                          Writing
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatBand(attempt.estimatedBands.writing)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-secondary)]">
                          Speaking
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatBand(attempt.estimatedBands.speaking)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2">
                {attempt ? (
                  <Link
                    href={
                      attempt.status === "completed"
                        ? `/mock/${attempt.sessionId}/report`
                        : `/mock/${attempt.sessionId}`
                    }
                    className={[
                      "inline-flex items-center gap-1 text-xs font-semibold",
                      "text-[var(--accent)] hover:underline",
                    ].join(" ")}
                  >
                    <span>
                      {attempt.status === "completed" ? "View last report" : "Resume session"}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="text-xs text-[var(--text-secondary)]">~61 min</span>
                )}

                <button
                  type="button"
                  disabled={startingMockId !== null}
                  onClick={() => void onStart(mock.id)}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2",
                    "text-xs font-semibold text-white shadow-sm transition-opacity",
                    "hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50",
                  ].join(" ")}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isStarting ? "Starting..." : "Start Mock Test"}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
