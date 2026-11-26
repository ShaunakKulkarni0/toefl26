"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Mic, RotateCcw, Square } from "lucide-react";

/** Props for the Speaking Microphone Check widget. */
export interface MicCheckWidgetProps {
  onComplete?: (ok: boolean) => void;
}

type CheckPhase = "checking_support" | "idle" | "recording" | "playback" | "unsupported" | "error";

const CLIP_DURATION_S = 5;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function computeNormalizedRms(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sumSquares = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const sample = buffer[i] ?? 128;
    const normalized = (sample - 128) / 128;
    sumSquares += normalized * normalized;
  }
  return Math.min(1, Math.sqrt(sumSquares / Math.max(1, buffer.length)));
}

/**
 * Speaking microphone pre-check widget: records a 5-second test clip with a live
 * Web Audio RMS meter, provides audio playback, and degrades cleanly to transcript fallback.
 */
export function MicCheckWidget({ onComplete }: MicCheckWidgetProps) {
  const [phase, setPhase] = useState<CheckPhase>("checking_support");
  const [secondsLeft, setSecondsLeft] = useState(CLIP_DURATION_S);
  const [rmsLevel, setRmsLevel] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const mountedRef = useRef(true);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioUrlRef = useRef<string | null>(null);

  const stopActiveCapture = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (autoStopTimerRef.current !== null) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore already-stopped MediaRecorder errors.
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      void ctx.close().catch(() => undefined);
    }
  }, []);

  const revokeCurrentUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const supported =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";

    setPhase(supported ? "idle" : "unsupported");

    return () => {
      mountedRef.current = false;
      stopActiveCapture();
      revokeCurrentUrl();
    };
  }, [revokeCurrentUrl, stopActiveCapture]);

  function finishRecordingCleanup() {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (autoStopTimerRef.current !== null) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      void ctx.close().catch(() => undefined);
    }
    setRmsLevel(0);
  }

  async function startTestRecording() {
    stopActiveCapture();
    revokeCurrentUrl();
    setAudioUrl(null);
    setConfirmed(false);
    setErrorMessage("");
    setSecondsLeft(CLIP_DURATION_S);
    chunksRef.current = [];

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setPhase("unsupported");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }
      mediaStreamRef.current = stream;

      const AudioCtx = getAudioContextConstructor();
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const buffer = new Uint8Array(new ArrayBuffer(analyser.fftSize));

        const updateMeter = () => {
          if (!mountedRef.current || !audioContextRef.current) {
            return;
          }
          setRmsLevel(computeNormalizedRms(analyser, buffer));
          rafIdRef.current = requestAnimationFrame(updateMeter);
        };
        rafIdRef.current = requestAnimationFrame(updateMeter);
      }

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        finishRecordingCleanup();
        if (!mountedRef.current) {
          return;
        }
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        const nextUrl = URL.createObjectURL(blob);
        audioUrlRef.current = nextUrl;
        setAudioUrl(nextUrl);
        setPhase("playback");
      };

      recorder.start();
      setPhase("recording");

      const startedAt = Date.now();
      countdownTimerRef.current = setInterval(() => {
        if (!mountedRef.current) {
          return;
        }
        const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
        setSecondsLeft(Math.max(0, CLIP_DURATION_S - elapsedSec));
      }, 200);

      autoStopTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
          mediaRecorderRef.current.stop();
        }
      }, CLIP_DURATION_S * 1000);
    } catch (err) {
      stopActiveCapture();
      if (!mountedRef.current) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Microphone permission was denied or no input device was found.";
      setErrorMessage(message);
      setPhase("error");
    }
  }

  function handleStopEarly() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }

  function handleConfirmPassed() {
    setConfirmed(true);
    onComplete?.(true);
  }

  const meterPercent = Math.min(100, Math.round(rmsLevel * 180));

  const cardCls =
    "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm";
  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 " +
    "focus-visible:ring-offset-2";
  const primaryBtnCls = [
    "inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm",
    "font-semibold text-white hover:bg-blue-800 disabled:opacity-50",
    "dark:bg-blue-600 dark:hover:bg-blue-500",
    focusRingCls,
  ].join(" ");

  return (
    <section aria-label="Microphone check" className={cardCls}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mic className="h-5 w-5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Microphone Check</h2>
        </div>
        {phase === "recording" && (
          <span
            aria-live="polite"
            className={[
              "rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold",
              "text-rose-800 dark:bg-rose-950/70 dark:text-rose-200",
            ].join(" ")}
          >
            Recording: {secondsLeft}s
          </span>
        )}
      </div>

      {(phase === "unsupported" || phase === "error") && (
        <div
          role="alert"
          className={[
            "space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm",
            "text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100",
          ].join(" ")}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">
                {phase === "unsupported"
                  ? "Audio recording is not supported in this browser."
                  : "Unable to access your microphone."}
              </p>
              {errorMessage && <p className="text-xs opacity-90">{errorMessage}</p>}
              <p className="text-xs">
                You can continue using the transcript-only Practice fallback, where you can type or
                paste your spoken response for AI feedback.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {phase === "error" && (
              <button
                type="button"
                onClick={() => void startTestRecording()}
                className={[
                  "inline-flex items-center gap-1.5 rounded-lg border border-amber-400",
                  "bg-white px-3 py-1.5 text-xs font-semibold text-amber-950",
                  "hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900",
                  "dark:text-amber-100 dark:hover:bg-slate-800",
                  focusRingCls,
                ].join(" ")}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry microphone
              </button>
            )}
            <button
              type="button"
              onClick={() => onComplete?.(false)}
              className={[
                "rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white",
                "hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500",
                focusRingCls,
              ].join(" ")}
            >
              Continue with transcript-only fallback
            </button>
          </div>
        </div>
      )}

      {(phase === "checking_support" || phase === "idle" || phase === "recording") && (
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Record a 5-second test clip and speak normally to verify your microphone level and
            playback.
          </p>

          {/* RMS Level Meter */}
          <div>
            <div
              className={[
                "mb-1 flex items-center justify-between text-xs",
                "text-[var(--text-secondary)]",
              ].join(" ")}
            >
              <span>Input level</span>
              <span>{meterPercent}%</span>
            </div>
            <div
              role="meter"
              aria-label="Microphone input level"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={meterPercent}
              className="h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            >
              <div
                className={[
                  "h-full bg-emerald-600 transition-[width] duration-75",
                  "motion-reduce:transition-none dark:bg-emerald-500",
                ].join(" ")}
                style={{ width: `${meterPercent}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {phase !== "recording" ? (
              <button
                type="button"
                disabled={phase === "checking_support"}
                onClick={() => void startTestRecording()}
                className={primaryBtnCls}
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                Record 5-second test
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopEarly}
                className={[
                  "inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm",
                  "font-semibold text-white hover:bg-rose-800 dark:bg-rose-600",
                  "dark:hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2",
                  "focus-visible:ring-rose-600 focus-visible:ring-offset-2",
                ].join(" ")}
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                Stop test
              </button>
            )}
          </div>
        </div>
      )}

      {phase === "playback" && (
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Play back your test clip below. If you can hear yourself clearly, confirm below.
          </p>

          {audioUrl && (
            <audio
              controls
              src={audioUrl}
              aria-label="Microphone test recording playback"
              className="w-full"
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmPassed}
              className={[
                "inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2",
                "text-sm font-semibold text-white hover:bg-emerald-800",
                "dark:bg-emerald-600 dark:hover:bg-emerald-500",
                "focus-visible:outline-none focus-visible:ring-2",
                "focus-visible:ring-emerald-600 focus-visible:ring-offset-2",
              ].join(" ")}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Microphone check passed
            </button>

            <button
              type="button"
              onClick={() => void startTestRecording()}
              className={[
                "inline-flex items-center gap-1.5 rounded-lg border",
                "border-[var(--border-subtle)] px-3.5 py-2 text-sm font-medium",
                "text-[var(--text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800",
                focusRingCls,
              ].join(" ")}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Record again
            </button>
          </div>

          {confirmed && (
            <p
              role="status"
              className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              Microphone check confirmed.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
