"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Mic,
  RefreshCw,
  X,
} from "lucide-react";
import { MicCheckWidget } from "./widget_mic_check";

/** Normalized last-attempt metadata for a mock catalog row. */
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

interface EnvironmentStatus {
  checked: boolean;
  mediaRecorder: boolean;
  getUserMedia: boolean;
  audioContext: boolean;
  viewportWidth: number;
  viewportHeight: number;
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
    return "Not attempted";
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
 * Institutional Mock Test catalog table (`UI-UX.md` §3, §4.4) with pre-test readiness sheet.
 */
export function MockPicker({ initialMocks }: MockPickerProps) {
  const router = useRouter();
  const sheetTitleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const [mocks, setMocks] = useState<MockCatalogEntry[]>(initialMocks ?? []);
  const [loading, setLoading] = useState(!initialMocks);
  const [error, setError] = useState<string | null>(null);

  const [selectedMock, setSelectedMock] = useState<MockCatalogEntry | null>(null);
  const [showMicCheck, setShowMicCheck] = useState(false);
  const [micTestedOk, setMicTestedOk] = useState<boolean | null>(null);
  const [confirmMicReady, setConfirmMicReady] = useState(false);
  const [confirmNoRefresh, setConfirmNoRefresh] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [envStatus, setEnvStatus] = useState<EnvironmentStatus>({
    checked: false,
    mediaRecorder: false,
    getUserMedia: false,
    audioContext: false,
    viewportWidth: 0,
    viewportHeight: 0,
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
    const updateEnv = () => {
      const win = window as Window & { webkitAudioContext?: typeof AudioContext };
      setEnvStatus({
        checked: true,
        mediaRecorder: typeof MediaRecorder !== "undefined",
        getUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
        audioContext: Boolean(window.AudioContext ?? win.webkitAudioContext),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      });
    };
    updateEnv();
    window.addEventListener("resize", updateEnv);
    return () => window.removeEventListener("resize", updateEnv);
  }, []);

  useEffect(() => {
    if (!selectedMock) {
      return;
    }
    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !starting) {
        event.preventDefault();
        setSelectedMock(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedMock, starting]);

  function openPreTestSheet(mock: MockCatalogEntry) {
    setSelectedMock(mock);
    setShowMicCheck(false);
    setConfirmMicReady(false);
    setConfirmNoRefresh(false);
    setStartError(null);
  }

  async function handleConfirmStart() {
    if (!selectedMock || !confirmMicReady || !confirmNoRefresh || starting) {
      return;
    }
    setStarting(true);
    setStartError(null);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "mock", mockId: selectedMock.id }),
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
      setStarting(false);
    }
  }

  const audioSupported = envStatus.mediaRecorder && envStatus.getUserMedia;
  const screenMeetsTarget = envStatus.viewportWidth >= 1280 && envStatus.viewportHeight >= 720;
  const canLaunch = confirmMicReady && confirmNoRefresh && !starting;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Full Mock Tests (2026 Format)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Timed simulation covering Reading, Writing, and Speaking (~61 minutes). Select Start to
            review pre-test requirements.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/practice"
            className={[
              "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "px-3 py-1.5 text-sm font-medium text-[var(--text-primary)]",
              "hover:border-[var(--accent)]",
            ].join(" ")}
          >
            Practice Mode
          </Link>
          <Link
            href="/"
            className={[
              "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "px-3 py-1.5 text-sm font-medium text-[var(--text-primary)]",
              "hover:border-[var(--accent)]",
            ].join(" ")}
          >
            Home
          </Link>
        </div>
      </div>

      {loading ? (
        <div
          aria-busy="true"
          className={[
            "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
            "p-6 text-sm text-[var(--text-secondary)]",
          ].join(" ")}
        >
          Loading available mock tests…
        </div>
      ) : error ? (
        <div
          role="alert"
          className={[
            "flex flex-wrap items-center justify-between gap-3 rounded-[3px] border",
            "border-red-300 bg-red-50 p-4 text-sm text-red-900",
          ].join(" ")}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadMocks()}
            className={[
              "inline-flex items-center gap-1.5 rounded-[3px] border border-red-400 bg-white",
              "px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100",
            ].join(" ")}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : mocks.length === 0 ? (
        <div
          className={[
            "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
            "p-6 text-sm text-[var(--text-secondary)]",
          ].join(" ")}
        >
          No mock tests found.
        </div>
      ) : (
        <div
          className={[
            "overflow-x-auto rounded-[3px] border border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)]",
          ].join(" ")}
        >
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr
                className={[
                  "border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  "text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]",
                ].join(" ")}
              >
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Total Time</th>
                <th className="px-4 py-3">Last Attempt</th>
                <th className="px-4 py-3">Last Estimated Bands (R / W / S / Overall)</th>
                <th className="px-4 py-3 text-right">Start</th>
              </tr>
            </thead>
            <tbody>
              {mocks.map((mock) => {
                const attempt = mock.lastAttempt;
                const bands = attempt?.estimatedBands;
                return (
                  <tr
                    key={mock.id}
                    className={[
                      "border-b border-[var(--border-subtle)] last:border-b-0",
                      "hover:bg-[var(--bg-canvas)]/50",
                    ].join(" ")}
                  >
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-medium text-[var(--text-primary)]">{mock.title}</div>
                      {mock.description ? (
                        <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {mock.description}
                        </div>
                      ) : null}
                    </td>

                    <td className="px-4 py-3.5 align-top whitespace-nowrap">
                      <span
                        className={[
                          "inline-block rounded-[3px] border border-[var(--border-subtle)]",
                          "bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-medium",
                          "text-[var(--text-primary)]",
                        ].join(" ")}
                      >
                        {mock.kind === "fixed" ? "Fixed" : "Auto-Assembled"}
                      </span>
                    </td>

                    <td
                      className={[
                        "px-4 py-3.5 align-top whitespace-nowrap tabular-nums",
                        "text-[var(--text-secondary)]",
                      ].join(" ")}
                    >
                      ~61 min
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="text-[var(--text-primary)]">
                        {formatAttemptDate(attempt?.dateMs ?? null)}
                      </div>
                      {attempt ? (
                        <Link
                          href={
                            attempt.status === "completed"
                              ? `/mock/${attempt.sessionId}/report`
                              : `/mock/${attempt.sessionId}`
                          }
                          className={[
                            "mt-0.5 inline-block text-xs font-medium text-[var(--accent)]",
                            "hover:underline",
                          ].join(" ")}
                        >
                          {attempt.status === "completed" ? "View score report" : "Resume attempt"}
                        </Link>
                      ) : null}
                    </td>

                    <td className="px-4 py-3.5 align-top whitespace-nowrap tabular-nums">
                      {bands ? (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-[var(--text-secondary)]">
                            R{" "}
                            <strong className="font-semibold text-[var(--text-primary)]">
                              {formatBand(bands.reading)}
                            </strong>
                          </span>
                          <span className="text-[var(--border-subtle)]">/</span>
                          <span className="text-[var(--text-secondary)]">
                            W{" "}
                            <strong className="font-semibold text-[var(--text-primary)]">
                              {formatBand(bands.writing)}
                            </strong>
                          </span>
                          <span className="text-[var(--border-subtle)]">/</span>
                          <span className="text-[var(--text-secondary)]">
                            S{" "}
                            <strong className="font-semibold text-[var(--text-primary)]">
                              {formatBand(bands.speaking)}
                            </strong>
                          </span>
                          <span className="text-[var(--border-subtle)]">/</span>
                          <span className="text-[var(--text-secondary)]">
                            Overall{" "}
                            <strong className="font-semibold text-[var(--text-primary)]">
                              {formatBand(bands.overall)}
                            </strong>
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-secondary)]">— / — / — / —</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openPreTestSheet(mock)}
                        className={[
                          "rounded-[3px] bg-[var(--accent)] px-3.5 py-1.5 text-xs",
                          "font-semibold text-white hover:opacity-95",
                        ].join(" ")}
                      >
                        Start
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedMock ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={sheetTitleId}
            className={[
              "max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[3px] border",
              "border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6",
              "text-[var(--text-primary)]",
            ].join(" ")}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
                  Pre-Test Check
                </p>
                <h2 id={sheetTitleId} className="mt-0.5 text-lg font-semibold">
                  {selectedMock.title}
                </h2>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                disabled={starting}
                onClick={() => setSelectedMock(null)}
                aria-label="Close pre-test sheet"
                className={[
                  "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  "p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  "disabled:opacity-50",
                ].join(" ")}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div
                className={[
                  "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  "p-4 space-y-2",
                ].join(" ")}
              >
                <p className="font-semibold text-[var(--text-primary)]">
                  Find a quiet room and allow about an hour
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Total time is ~61 minutes across Reading (~30 min), Writing (~23 min), and
                  Speaking (~8 min). This simulator does not include a Listening section, and the
                  Speaking section includes Take an Interview only.
                </p>
              </div>

              {/* Browser support & screen size check */}
              <div
                className={[
                  "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  "p-4 space-y-2.5",
                ].join(" ")}
              >
                <p
                  className={[
                    "text-xs font-semibold uppercase tracking-wide",
                    "text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  System &amp; Browser Check
                </p>
                <div className="grid gap-2 text-xs sm:grid-cols-2">
                  <div className="flex items-center gap-2">
                    {envStatus.checked && audioSupported && envStatus.audioContext ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-amber-700"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {!envStatus.checked
                        ? "Checking browser audio…"
                        : audioSupported
                          ? "Audio recording & Web Audio supported"
                          : "Browser microphone recording unsupported"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {envStatus.checked && screenMeetsTarget ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-amber-700"
                        aria-hidden="true"
                      />
                    )}
                    <span className="tabular-nums">
                      Screen: {envStatus.viewportWidth}×{envStatus.viewportHeight}
                      {envStatus.checked && !screenMeetsTarget
                        ? " (1280×720+ recommended)"
                        : " (OK)"}
                    </span>
                  </div>
                </div>

                {envStatus.checked && !screenMeetsTarget ? (
                  <p
                    role="status"
                    className={[
                      "rounded-[3px] border border-amber-300 bg-amber-50 px-3 py-2 text-xs",
                      "text-amber-950",
                    ].join(" ")}
                  >
                    Your current window is smaller than 1280×720. Maximize your browser window for
                    accurate split-pane reading and writing layout.
                  </p>
                ) : null}
              </div>

              {/* Collapsible MicCheckWidget */}
              <div
                className={[
                  "rounded-[3px] border border-[var(--border-subtle)]",
                  "bg-[var(--bg-canvas)]",
                ].join(" ")}
              >
                <button
                  type="button"
                  aria-expanded={showMicCheck}
                  onClick={() => setShowMicCheck((prev) => !prev)}
                  className={[
                    "flex w-full items-center justify-between px-4 py-2.5 text-left text-xs",
                    "font-semibold text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  <span className="inline-flex items-center gap-2">
                    <Mic className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    <span>Microphone Check</span>
                    {micTestedOk === true ? (
                      <span
                        className={[
                          "rounded-[3px] border border-emerald-300 bg-emerald-50 px-1.5 py-0.5",
                          "text-[11px] font-medium text-emerald-900",
                        ].join(" ")}
                      >
                        Verified
                      </span>
                    ) : null}
                  </span>
                  {showMicCheck ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                {showMicCheck ? (
                  <div className="border-t border-[var(--border-subtle)] p-4">
                    <MicCheckWidget onComplete={(ok) => setMicTestedOk(ok)} />
                  </div>
                ) : null}
              </div>

              {/* Two required pre-test checkboxes */}
              <div className="space-y-2.5 pt-1">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={confirmMicReady}
                    onChange={(e) => setConfirmMicReady(e.target.checked)}
                    className="h-4 w-4 rounded-[3px] border-[var(--border-subtle)]"
                  />
                  <span>Microphone ready</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={confirmNoRefresh}
                    onChange={(e) => setConfirmNoRefresh(e.target.checked)}
                    className="h-4 w-4 rounded-[3px] border-[var(--border-subtle)]"
                  />
                  <span>I won&apos;t refresh the page</span>
                </label>
              </div>

              {startError ? (
                <div
                  role="alert"
                  className={[
                    "rounded-[3px] border border-red-300 bg-red-50 px-3 py-2 text-xs",
                    "text-red-900",
                  ].join(" ")}
                >
                  {startError}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => setSelectedMock(null)}
                  className={[
                    "rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
                    "px-4 py-2 text-xs font-semibold text-[var(--text-primary)]",
                    "hover:bg-[var(--bg-canvas)] disabled:opacity-50",
                  ].join(" ")}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canLaunch}
                  onClick={() => void handleConfirmStart()}
                  className={[
                    "rounded-[3px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold",
                    "text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50",
                  ].join(" ")}
                >
                  {starting ? "Starting…" : "Start"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
