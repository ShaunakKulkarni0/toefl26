"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Mic,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import { computeReadingWindowSec, type InterviewItem } from "@/core";

/** Props for the Take an Interview speaking task renderer. */
export interface InterviewRendererProps {
  item: InterviewItem;
  mode: "mock" | "practice";
  readingWindowConfig?: { min_s: number; max_s: number; words_per_second: number };
  onRecordingComplete?: (
    questionN: number,
    payload: { blob?: Blob; transcript?: string; durationMs: number; rmsPeak: number },
  ) => void;
}

type QuestionPhase =
  "intro" | "reading" | "recording" | "saving" | "review" | "transcript_fallback" | "completed";

interface QuestionRecordSummary {
  questionN: number;
  durationMs: number;
  rmsPeak: number;
  hasAudio: boolean;
  transcript?: string;
}

const DEFAULT_READING_WINDOW = { min_s: 4, max_s: 10, words_per_second: 3 };
const SAVING_DISPLAY_MS = 650;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "IN";
  }
  const first = parts[0]?.charAt(0) ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? "") : "";
  return (first + second).toUpperCase();
}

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
 * Speaking Take an Interview renderer stepping through scenario intro and Q1-Q4 with
 * computed reading windows, Web Audio 880 Hz cue beep, MediaRecorder capture, and
 * practice-mode controls including transcript fallback.
 */
export function InterviewRenderer({
  item,
  mode,
  readingWindowConfig = DEFAULT_READING_WINDOW,
  onRecordingComplete,
}: InterviewRendererProps) {
  const [phase, setPhase] = useState<QuestionPhase>("intro");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [readingLeftSec, setReadingLeftSec] = useState(0);
  const [recordingLeftSec, setRecordingLeftSec] = useState(item.response_time_s);
  const [rmsLevel, setRmsLevel] = useState(0);
  const [hideQuestionWhileRecording, setHideQuestionWhileRecording] = useState(false);
  const [showTranscriptPanel, setShowTranscriptPanel] = useState(false);
  const [transcriptText, setTranscriptText] = useState("");
  const [micError, setMicError] = useState("");
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<number, QuestionRecordSummary>>({});

  const mountedRef = useRef(true);
  const readingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const readingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const analyserCtxRef = useRef<AudioContext | null>(null);
  const beepCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rmsPeakRef = useRef(0);
  const recordingStartedAtRef = useRef(0);
  const playbackUrlRef = useRef<string | null>(null);
  const lastItemIdRef = useRef(item.id);

  const clearAllTimers = useCallback(() => {
    if (readingIntervalRef.current !== null) {
      clearInterval(readingIntervalRef.current);
      readingIntervalRef.current = null;
    }
    if (readingTimeoutRef.current !== null) {
      clearTimeout(readingTimeoutRef.current);
      readingTimeoutRef.current = null;
    }
    if (recordingIntervalRef.current !== null) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    if (recordingTimeoutRef.current !== null) {
      clearTimeout(recordingTimeoutRef.current);
      recordingTimeoutRef.current = null;
    }
    if (savingTimeoutRef.current !== null) {
      clearTimeout(savingTimeoutRef.current);
      savingTimeoutRef.current = null;
    }
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const releaseCaptureResources = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore already-stopped MediaRecorder.
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (analyserCtxRef.current) {
      const ctx = analyserCtxRef.current;
      analyserCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    }

    if (beepCtxRef.current) {
      const ctx = beepCtxRef.current;
      beepCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    }
  }, []);

  const revokePlaybackUrl = useCallback(() => {
    if (playbackUrlRef.current) {
      URL.revokeObjectURL(playbackUrlRef.current);
      playbackUrlRef.current = null;
    }
  }, []);

  const cleanupAll = useCallback(() => {
    clearAllTimers();
    releaseCaptureResources();
    revokePlaybackUrl();
  }, [clearAllTimers, releaseCaptureResources, revokePlaybackUrl]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupAll();
    };
  }, [cleanupAll]);

  useEffect(() => {
    if (lastItemIdRef.current !== item.id) {
      lastItemIdRef.current = item.id;
      cleanupAll();
      setPhase("intro");
      setQuestionIndex(0);
      setReadingLeftSec(0);
      setRecordingLeftSec(item.response_time_s);
      setRmsLevel(0);
      setMicError("");
      setTranscriptText("");
      setShowTranscriptPanel(false);
      setPlaybackUrl(null);
      setSummaries({});
    }
  }, [cleanupAll, item.id, item.response_time_s]);

  const currentQuestion = item.questions[questionIndex];

  const playCueBeep = useCallback(() => {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      return;
    }
    try {
      if (beepCtxRef.current) {
        void beepCtxRef.current.close().catch(() => undefined);
      }
      const ctx = new AudioCtx();
      beepCtxRef.current = ctx;
      const now = ctx.currentTime;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.15, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.onended = () => {
        if (beepCtxRef.current === ctx) {
          beepCtxRef.current = null;
        }
        void ctx.close().catch(() => undefined);
      };

      oscillator.start(now);
      oscillator.stop(now + 0.19);
    } catch {
      // Ignore audio cue failures when Web Audio playback is restricted.
    }
  }, []);

  const advanceOrFinish = useCallback(
    (nextIndex: number) => {
      if (!mountedRef.current) {
        return;
      }
      revokePlaybackUrl();
      setPlaybackUrl(null);
      setTranscriptText("");
      setShowTranscriptPanel(false);
      setMicError("");

      if (nextIndex < item.questions.length) {
        setQuestionIndex(nextIndex);
        // Caller effect / direct start handles reading phase.
      } else {
        setPhase("completed");
      }
    },
    [item.questions.length, revokePlaybackUrl],
  );

  const beginRecordingForQuestion = useCallback(
    async (qIdx: number) => {
      const q = item.questions[qIdx];
      if (!q || !mountedRef.current) {
        return;
      }

      clearAllTimers();
      releaseCaptureResources();
      revokePlaybackUrl();
      setPlaybackUrl(null);
      setMicError("");
      setRmsLevel(0);
      rmsPeakRef.current = 0;
      chunksRef.current = [];
      setRecordingLeftSec(item.response_time_s);

      const recorderSupported =
        typeof navigator !== "undefined" &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== "undefined";

      if (!recorderSupported) {
        setMicError(
          "Audio recording is unavailable in this browser. Type or paste your transcript below.",
        );
        setShowTranscriptPanel(true);
        setPhase("transcript_fallback");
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
          analyserCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const buffer = new Uint8Array(new ArrayBuffer(analyser.fftSize));

          const updateMeter = () => {
            if (!mountedRef.current || !analyserCtxRef.current) {
              return;
            }
            const rms = computeNormalizedRms(analyser, buffer);
            if (rms > rmsPeakRef.current) {
              rmsPeakRef.current = rms;
            }
            setRmsLevel(rms);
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
          clearAllTimers();
          if (mediaStreamRef.current) {
            for (const track of mediaStreamRef.current.getTracks()) {
              track.stop();
            }
            mediaStreamRef.current = null;
          }
          if (analyserCtxRef.current) {
            const ctx = analyserCtxRef.current;
            analyserCtxRef.current = null;
            void ctx.close().catch(() => undefined);
          }
          mediaRecorderRef.current = null;

          if (!mountedRef.current) {
            return;
          }

          setRmsLevel(0);
          const durationMs = Math.max(0, Date.now() - recordingStartedAtRef.current);
          const rmsPeak = rmsPeakRef.current;
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          const nextUrl = URL.createObjectURL(blob);
          playbackUrlRef.current = nextUrl;
          setPlaybackUrl(nextUrl);

          const payload = {
            blob,
            durationMs,
            rmsPeak,
          };
          setSummaries((prev) => ({
            ...prev,
            [q.n]: {
              questionN: q.n,
              durationMs,
              rmsPeak,
              hasAudio: true,
            },
          }));
          onRecordingComplete?.(q.n, payload);

          if (mode === "mock") {
            setPhase("saving");
            savingTimeoutRef.current = setTimeout(() => {
              if (!mountedRef.current) {
                return;
              }
              const nextIdx = qIdx + 1;
              if (nextIdx < item.questions.length) {
                advanceOrFinish(nextIdx);
                startReadingForQuestionRef.current(nextIdx);
              } else {
                setPhase("completed");
              }
            }, SAVING_DISPLAY_MS);
          } else {
            setPhase("review");
          }
        };

        recordingStartedAtRef.current = Date.now();
        recorder.start();
        setPhase("recording");

        const totalMs = item.response_time_s * 1000;
        recordingIntervalRef.current = setInterval(() => {
          if (!mountedRef.current) {
            return;
          }
          const remainingMs = Math.max(0, totalMs - (Date.now() - recordingStartedAtRef.current));
          setRecordingLeftSec(Math.ceil(remainingMs / 1000));
        }, 200);

        recordingTimeoutRef.current = setTimeout(() => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
            mediaRecorderRef.current.stop();
          }
        }, totalMs);
      } catch (err) {
        clearAllTimers();
        releaseCaptureResources();
        if (!mountedRef.current) {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Microphone access was denied or unavailable.";
        setMicError(message);
        setShowTranscriptPanel(true);
        setPhase("transcript_fallback");
      }
    },
    [
      advanceOrFinish,
      clearAllTimers,
      item.questions,
      item.response_time_s,
      mode,
      onRecordingComplete,
      releaseCaptureResources,
      revokePlaybackUrl,
    ],
  );

  const startReadingForQuestion = useCallback(
    (qIdx: number) => {
      const q = item.questions[qIdx];
      if (!q) {
        setPhase("completed");
        return;
      }

      clearAllTimers();
      releaseCaptureResources();
      revokePlaybackUrl();
      setPlaybackUrl(null);
      setQuestionIndex(qIdx);
      setMicError("");
      setTranscriptText("");
      setShowTranscriptPanel(false);

      const windowSec = computeReadingWindowSec(q.text, readingWindowConfig);
      const windowMs = Math.max(1000, Math.round(windowSec * 1000));
      const startedAt = Date.now();

      setReadingLeftSec(Math.ceil(windowMs / 1000));
      setPhase("reading");

      readingIntervalRef.current = setInterval(() => {
        if (!mountedRef.current) {
          return;
        }
        const remainingMs = Math.max(0, windowMs - (Date.now() - startedAt));
        setReadingLeftSec(Math.ceil(remainingMs / 1000));
      }, 200);

      readingTimeoutRef.current = setTimeout(() => {
        if (readingIntervalRef.current !== null) {
          clearInterval(readingIntervalRef.current);
          readingIntervalRef.current = null;
        }
        readingTimeoutRef.current = null;
        if (!mountedRef.current) {
          return;
        }
        playCueBeep();
        void beginRecordingForQuestion(qIdx);
      }, windowMs);
    },
    [
      beginRecordingForQuestion,
      clearAllTimers,
      item.questions,
      playCueBeep,
      readingWindowConfig,
      releaseCaptureResources,
      revokePlaybackUrl,
    ],
  );

  const startReadingForQuestionRef = useRef(startReadingForQuestion);
  startReadingForQuestionRef.current = startReadingForQuestion;

  function handleStopRecordingEarly() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }

  function handleReRecord() {
    if (mode !== "practice") {
      return;
    }
    void beginRecordingForQuestion(questionIndex);
  }

  function handleSaveTranscript() {
    if (!currentQuestion) {
      return;
    }
    const trimmed = transcriptText.trim();
    if (trimmed.length === 0) {
      return;
    }
    clearAllTimers();
    releaseCaptureResources();

    const existing = summaries[currentQuestion.n];
    const durationMs = existing?.durationMs ?? 0;
    const rmsPeak = existing?.rmsPeak ?? 0;

    setSummaries((prev) => ({
      ...prev,
      [currentQuestion.n]: {
        questionN: currentQuestion.n,
        durationMs,
        rmsPeak,
        hasAudio: existing?.hasAudio ?? false,
        transcript: trimmed,
      },
    }));

    onRecordingComplete?.(currentQuestion.n, {
      transcript: trimmed,
      durationMs,
      rmsPeak,
    });

    if (mode === "mock") {
      const nextIdx = questionIndex + 1;
      if (nextIdx < item.questions.length) {
        advanceOrFinish(nextIdx);
        startReadingForQuestion(nextIdx);
      } else {
        setPhase("completed");
      }
    } else {
      setPhase("review");
    }
  }

  function handleNextQuestionInPractice() {
    const nextIdx = questionIndex + 1;
    if (nextIdx < item.questions.length) {
      advanceOrFinish(nextIdx);
      startReadingForQuestion(nextIdx);
    } else {
      setPhase("completed");
    }
  }

  const meterPercent = Math.min(100, Math.round(rmsLevel * 180));
  const shouldHideQuestion =
    mode === "practice" && phase === "recording" && hideQuestionWhileRecording;

  const cardCls =
    "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-sm";
  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 " +
    "focus-visible:ring-offset-2";
  const primaryBtnCls = [
    "inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm",
    "font-semibold text-white hover:bg-blue-800 dark:bg-blue-600",
    "dark:hover:bg-blue-500",
    focusRingCls,
  ].join(" ");

  return (
    <section aria-label="Take an Interview speaking task" className={cardCls}>
      {/* Header & permanent test notice */}
      <div
        className={[
          "mb-4 flex flex-wrap items-center justify-between gap-2 border-b",
          "border-[var(--border-subtle)] pb-3",
        ].join(" ")}
      >
        <div className="flex items-center gap-3">
          <div
            aria-hidden="true"
            className={[
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
              "bg-indigo-700 text-xs font-semibold text-white dark:bg-indigo-600",
            ].join(" ")}
          >
            {getInitials(item.interviewer.name)}
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {item.interviewer.name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {phase === "intro"
                ? "Interview Scenario"
                : phase === "completed"
                  ? "Interview Complete"
                  : `Question ${questionIndex + 1} of ${item.questions.length}`}
            </p>
          </div>
        </div>

        <p
          className={[
            "rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs",
            "font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900",
            "dark:text-slate-300",
          ].join(" ")}
        >
          On the real test you will only hear the question.
        </p>
      </div>

      {/* Intro phase */}
      {phase === "intro" && (
        <div className="space-y-4">
          <div
            className={[
              "rounded-lg border border-[var(--border-subtle)]",
              "bg-[var(--bg-canvas)] p-4",
            ].join(" ")}
          >
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">{item.scenario}</p>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            You will answer {item.questions.length} questions ({item.response_time_s}s per
            response). A short beep signals when recording starts.
          </p>
          <button
            type="button"
            onClick={() => startReadingForQuestion(0)}
            className={primaryBtnCls}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Begin Interview
          </button>
        </div>
      )}

      {/* Active question phases */}
      {phase !== "intro" && phase !== "completed" && currentQuestion && (
        <div className="space-y-4">
          {/* Practice controls bar */}
          {mode === "practice" && (
            <div
              className={[
                "flex flex-wrap items-center justify-between gap-2 rounded-lg border",
                "border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2",
              ].join(" ")}
            >
              <label
                className={[
                  "inline-flex cursor-pointer items-center gap-2 text-xs font-medium",
                  "text-[var(--text-primary)]",
                ].join(" ")}
              >
                <input
                  type="checkbox"
                  checked={hideQuestionWhileRecording}
                  onChange={(e) => setHideQuestionWhileRecording(e.target.checked)}
                  className={[
                    "h-4 w-4 rounded border-slate-300 text-blue-600",
                    "focus-visible:ring-2 focus-visible:ring-blue-600",
                  ].join(" ")}
                />
                {hideQuestionWhileRecording ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Hide question while recording
              </label>

              <button
                type="button"
                onClick={() => setShowTranscriptPanel((prev) => !prev)}
                className={[
                  "inline-flex items-center gap-1.5 rounded-md border",
                  "border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1",
                  "text-xs font-medium text-[var(--text-primary)] hover:bg-slate-100",
                  "dark:hover:bg-slate-800 focus-visible:outline-none",
                  "focus-visible:ring-2 focus-visible:ring-blue-600",
                ].join(" ")}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Type or paste transcript
              </button>
            </div>
          )}

          {/* Interviewer speech bubble */}
          <div
            className={[
              "rounded-2xl rounded-tl-sm border border-[var(--border-subtle)]",
              "bg-[var(--bg-canvas)] p-4",
            ].join(" ")}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span
                className={[
                  "text-xs font-semibold uppercase tracking-wide",
                  "text-[var(--text-secondary)]",
                ].join(" ")}
              >
                Question {currentQuestion.n}
              </span>
              {phase === "reading" && (
                <span
                  aria-live="polite"
                  className={[
                    "rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold",
                    "text-amber-900 dark:bg-amber-950/70 dark:text-amber-200",
                  ].join(" ")}
                >
                  Reading… {readingLeftSec}s
                </span>
              )}
              {phase === "recording" && (
                <span
                  aria-live="polite"
                  className={[
                    "rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold",
                    "text-rose-800 dark:bg-rose-950/70 dark:text-rose-200",
                  ].join(" ")}
                >
                  Recording: {recordingLeftSec}s
                </span>
              )}
              {phase === "saving" && (
                <span
                  role="status"
                  className={[
                    "rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold",
                    "text-blue-900 dark:bg-blue-950/70 dark:text-blue-200",
                  ].join(" ")}
                >
                  Saving...
                </span>
              )}
            </div>

            {shouldHideQuestion ? (
              <p className="text-sm italic text-[var(--text-secondary)]">
                Question hidden while recording.
              </p>
            ) : (
              <p className="text-base leading-relaxed text-[var(--text-primary)]">
                {currentQuestion.text}
              </p>
            )}
          </div>

          {/* Recording meter & controls */}
          {phase === "recording" && (
            <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4">
              <div
                className={[
                  "flex items-center justify-between text-xs",
                  "text-[var(--text-secondary)]",
                ].join(" ")}
              >
                <span
                  className={[
                    "inline-flex items-center gap-1.5 font-medium text-rose-700",
                    "dark:text-rose-300",
                  ].join(" ")}
                >
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  Microphone active
                </span>
                <span>{meterPercent}%</span>
              </div>
              <div
                role="meter"
                aria-label="Interview microphone input level"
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

              {mode === "practice" && (
                <button
                  type="button"
                  onClick={handleStopRecordingEarly}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-1.5",
                    "text-xs font-semibold text-white hover:bg-rose-800 dark:bg-rose-600",
                    "dark:hover:bg-rose-500 focus-visible:outline-none",
                    "focus-visible:ring-2 focus-visible:ring-rose-600",
                    "focus-visible:ring-offset-2",
                  ].join(" ")}
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop &amp; Save
                </button>
              )}
            </div>
          )}

          {/* Mic error / fallback banner */}
          {micError && (
            <div
              role="alert"
              className={[
                "flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50",
                "p-3 text-xs text-amber-950 dark:border-amber-800",
                "dark:bg-amber-950/50 dark:text-amber-100",
              ].join(" ")}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{micError}</span>
            </div>
          )}

          {/* Playback & Re-record in Practice review */}
          {phase === "review" && mode === "practice" && (
            <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4">
              {playbackUrl && (
                <audio
                  controls
                  src={playbackUrl}
                  aria-label={`Recorded response for question ${currentQuestion.n}`}
                  className="w-full"
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReRecord}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-lg border",
                    "border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold",
                    "text-[var(--text-primary)] hover:bg-slate-100",
                    "dark:hover:bg-slate-800",
                    focusRingCls,
                  ].join(" ")}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-record
                </button>
                <button
                  type="button"
                  onClick={handleNextQuestionInPractice}
                  className={[
                    "rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white",
                    "hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500",
                    focusRingCls,
                  ].join(" ")}
                >
                  {questionIndex + 1 < item.questions.length
                    ? "Next Question"
                    : "Finish Interview"}
                </button>
              </div>
            </div>
          )}

          {/* Transcript fallback panel */}
          {(phase === "transcript_fallback" || (mode === "practice" && showTranscriptPanel)) && (
            <div
              className={[
                "space-y-2.5 rounded-lg border border-[var(--border-subtle)]",
                "bg-[var(--bg-canvas)] p-4",
              ].join(" ")}
            >
              <label
                htmlFor={`interview-transcript-${item.id}-${currentQuestion.n}`}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Type or paste transcript (Question {currentQuestion.n})
              </label>
              <textarea
                id={`interview-transcript-${item.id}-${currentQuestion.n}`}
                value={transcriptText}
                onChange={(e) => setTranscriptText(e.target.value)}
                rows={4}
                placeholder="Type or paste your spoken response transcript here..."
                className={[
                  "w-full rounded-lg border border-[var(--border-subtle)]",
                  "bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)]",
                  "placeholder:text-[var(--text-secondary)] focus-visible:outline-none",
                  "focus-visible:ring-2 focus-visible:ring-blue-600",
                ].join(" ")}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={transcriptText.trim().length === 0}
                  onClick={handleSaveTranscript}
                  className={[
                    "rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white",
                    "hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50",
                    "dark:bg-blue-600 dark:hover:bg-blue-500",
                    focusRingCls,
                  ].join(" ")}
                >
                  Save Transcript
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Completed phase */}
      {phase === "completed" && (
        <div role="status" className="space-y-3">
          <div
            className={[
              "flex items-center gap-2 text-sm font-semibold text-emerald-700",
              "dark:text-emerald-300",
            ].join(" ")}
          >
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <span>Interview complete. All {item.questions.length} responses recorded.</span>
          </div>
          <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
            {item.questions.map((q) => {
              const summary = summaries[q.n];
              return (
                <li
                  key={q.n}
                  className={[
                    "flex items-center justify-between rounded-md border",
                    "border-[var(--border-subtle)] px-3 py-2",
                  ].join(" ")}
                >
                  <span className="font-medium text-[var(--text-primary)]">Question {q.n}</span>
                  <span>
                    {summary?.hasAudio
                      ? `${Math.max(1, Math.round(summary.durationMs / 1000))}s audio saved`
                      : summary?.transcript
                        ? "Transcript saved"
                        : "Completed"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
