"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Mic, RotateCcw, Square } from "lucide-react";

/** Props for the Speaking Microphone Check widget (`UI-UX.md` §3.5). */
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
 * Plain institutional equipment-check form (`UI-UX.md` §3.5): records a 5-second test clip
 * with a live RMS level meter, provides `<audio controls>` playback, and tracks confirmation.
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
        mediaRecorderRef.current.onstop = null;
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

  const panelCls =
    "rounded-[3px] border border-[var(--exam-panel-border)] bg-[var(--bg-surface)] p-5";
  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A5F] " +
    "focus-visible:ring-offset-2";
  const primaryBtnCls = [
    "inline-flex items-center gap-2 rounded-[3px] bg-[#1F3A5F] px-4 py-2 text-sm",
    "font-semibold text-white hover:bg-[#172C49] disabled:opacity-50",
    focusRingCls,
  ].join(" ");
  const secondaryBtnCls = [
    "inline-flex items-center gap-1.5 rounded-[3px] border",
    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm",
    "font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]",
    focusRingCls,
  ].join(" ");

  const statusText =
    phase === "recording"
      ? `Recording in progress (${secondsLeft}s remaining)`
      : phase === "playback"
        ? confirmed
          ? "Confirmed: microphone ready for testing."
          : "Playback ready. Listen to your clip and confirm below."
        : phase === "unsupported"
          ? "Recording unavailable in this browser."
          : phase === "error"
            ? "Microphone check failed."
            : "Not yet tested.";

  return (
    <section aria-label="Microphone check" className={panelCls}>
      <div
        className={[
          "mb-4 flex flex-wrap items-center justify-between gap-2 border-b",
          "border-[var(--exam-panel-border)] pb-3",
        ].join(" ")}
      >
        <div className="flex items-center gap-2">
          <Mic className="h-4 w-4 text-[var(--text-primary)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Microphone Equipment Check
          </h2>
        </div>

        <span
          role="status"
          aria-live="polite"
          className={[
            "rounded-[3px] border border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
            "px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]",
          ].join(" ")}
        >
          {statusText}
        </span>
      </div>

      {(phase === "unsupported" || phase === "error") && (
        <div
          role="alert"
          className={[
            "space-y-3 rounded-[3px] border border-[var(--exam-panel-border)]",
            "bg-[var(--bg-canvas)] p-4 text-sm text-[var(--text-primary)]",
          ].join(" ")}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                {phase === "unsupported"
                  ? "Audio recording is not supported in this browser."
                  : "We cannot detect or access your microphone."}
              </p>
              {errorMessage && (
                <p className="text-xs text-[var(--text-secondary)]">{errorMessage}</p>
              )}
              <p className="text-xs text-[var(--text-secondary)]">
                Check your system input settings or continue with the transcript fallback in
                Practice mode.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {phase === "error" && (
              <button
                type="button"
                onClick={() => void startTestRecording()}
                className={secondaryBtnCls}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Try again
              </button>
            )}
            <button type="button" onClick={() => onComplete?.(false)} className={primaryBtnCls}>
              Continue without microphone
            </button>
          </div>
        </div>
      )}

      {(phase === "checking_support" || phase === "idle" || phase === "recording") && (
        <div className="space-y-4">
          <ol
            className={[
              "list-inside list-decimal space-y-1 text-sm text-[var(--text-secondary)]",
            ].join(" ")}
          >
            <li>Select Record (5 s) and speak at a normal conversational volume.</li>
            <li>Verify that the input level meter responds as you speak.</li>
            <li>Play back your sample recording and confirm that your voice is clear.</li>
          </ol>

          <div
            className={[
              "rounded-[3px] border border-[var(--exam-panel-border)]",
              "bg-[var(--bg-canvas)] p-3.5",
            ].join(" ")}
          >
            <div
              className={[
                "mb-1.5 flex items-center justify-between text-xs",
                "text-[var(--text-secondary)]",
              ].join(" ")}
            >
              <span className="font-medium text-[var(--text-primary)]">
                Microphone input level
              </span>
              <span className="tabular-nums">
                {phase === "recording" ? `00:0${secondsLeft} · ` : ""}
                {meterPercent}%
              </span>
            </div>
            <div
              role="meter"
              aria-label="Microphone input level"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={meterPercent}
              className={[
                "h-3 w-full overflow-hidden rounded-[3px] border",
                "border-[var(--exam-panel-border)] bg-[var(--bg-surface)]",
              ].join(" ")}
            >
              <div
                className={[
                  "h-full bg-[#1F3A5F] transition-[width] duration-75",
                  "motion-reduce:transition-none",
                ].join(" ")}
                style={{ width: `${meterPercent}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {phase !== "recording" ? (
              <button
                type="button"
                disabled={phase === "checking_support"}
                onClick={() => void startTestRecording()}
                className={primaryBtnCls}
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                Record (5 s)
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopEarly}
                className={[
                  "inline-flex items-center gap-2 rounded-[3px] bg-[#C62828] px-4 py-2",
                  "text-sm font-semibold text-white hover:bg-[#A61E1E]",
                  focusRingCls,
                ].join(" ")}
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                Stop recording
              </button>
            )}
          </div>
        </div>
      )}

      {phase === "playback" && (
        <div className="space-y-4">
          <div
            className={[
              "space-y-2 rounded-[3px] border border-[var(--exam-panel-border)]",
              "bg-[var(--bg-canvas)] p-3.5",
            ].join(" ")}
          >
            <p className="text-xs font-semibold text-[var(--text-primary)]">Play back</p>
            {audioUrl && (
              <audio
                controls
                src={audioUrl}
                aria-label="Microphone test recording playback"
                className="w-full"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleConfirmPassed} className={primaryBtnCls}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Confirm microphone works
            </button>

            <button
              type="button"
              onClick={() => void startTestRecording()}
              className={secondaryBtnCls}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Record again
            </button>
          </div>

          {confirmed && (
            <p
              role="status"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#1B5E20]"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Microphone check confirmed.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
