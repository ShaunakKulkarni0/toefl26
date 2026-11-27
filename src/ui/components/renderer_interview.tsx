"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";
import { computeReadingWindowSec, type InterviewItem } from "@/core";
import { EXAM_LAYOUT_CONFIG } from "@/ui/exam/layout_config";

/** Active step inside the Take an Interview speaking renderer. */
export type QuestionPhase =
  "intro" | "reading" | "recording" | "saving" | "review" | "transcript_fallback" | "completed";

/** Props for the Take an Interview speaking task renderer (`UI-UX.md` §6). */
export interface InterviewRendererProps {
  item: InterviewItem;
  mode: "mock" | "practice";
  readingWindowConfig?: { min_s: number; max_s: number; words_per_second: number };
  externalIntroHandled?: boolean;
  audioOnlyPrompt?: boolean;
  hideQuestionWhileRecording?: boolean;
  readingWindowOverrideSec?: number | null;
  onPhaseChange?: (info: {
    phase: QuestionPhase;
    questionIndex: number;
    recordingLeftSec: number | null;
  }) => void;
  onRecordingComplete?: (
    questionN: number,
    payload: { blob?: Blob; transcript?: string; durationMs: number; rmsPeak: number },
  ) => void;
  onSkipSpeaking?: () => void;
}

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

function formatSecondsMmSs(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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
 * Speaking Take an Interview renderer (`UI-UX.md` §6): centered scenario intro,
 * speech-bubble question card, fixed-size status panel (`reading` draining bar,
 * 440 Hz / 150 ms Web Audio beep, `recording` indicator + RMS meter, `saving`),
 * strict mock-mode mic recovery modal, and practice-mode controls.
 */
export function InterviewRenderer({
  item,
  mode,
  readingWindowConfig = DEFAULT_READING_WINDOW,
  externalIntroHandled = false,
  audioOnlyPrompt = false,
  hideQuestionWhileRecording: hideQuestionProp,
  readingWindowOverrideSec = null,
  onPhaseChange,
  onRecordingComplete,
  onSkipSpeaking,
}: InterviewRendererProps) {
  const [phase, setPhase] = useState<QuestionPhase>(externalIntroHandled ? "reading" : "intro");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [readingProgressPct, setReadingProgressPct] = useState(100);
  const [recordingLeftSec, setRecordingLeftSec] = useState(item.response_time_s);
  const [rmsLevel, setRmsLevel] = useState(0);
  const [localHideQuestion, setLocalHideQuestion] = useState(false);
  const [revealTextFallback, setRevealTextFallback] = useState(false);
  const [ttsFailed, setTtsFailed] = useState(false);
  const [showTranscriptPanel, setShowTranscriptPanel] = useState(false);
  const [transcriptText, setTranscriptText] = useState("");
  const [micError, setMicError] = useState("");
  const [mockMicModalOpen, setMockMicModalOpen] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<number, QuestionRecordSummary>>({});

  const mountedRef = useRef(true);
  const readingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const readingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ttsStartCheckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const promptTransitionedRef = useRef(false);
  const ttsStartedRef = useRef(false);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const analyserCtxRef = useRef<AudioContext | null>(null);
  const beepCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rmsPeakRef = useRef(0);
  const recordingStartedAtRef = useRef(0);
  const playbackUrlRef = useRef<string | null>(null);
  const onPhaseChangeRef = useRef(onPhaseChange);
  onPhaseChangeRef.current = onPhaseChange;
  const onRecordingCompleteRef = useRef(onRecordingComplete);
  onRecordingCompleteRef.current = onRecordingComplete;

  const isHideControlled = hideQuestionProp !== undefined;
  const hideQuestionWhileRecording = isHideControlled ? hideQuestionProp : localHideQuestion;

  const cancelSpeechSynthesis = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis cancellation errors in constrained browsers.
      }
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    cancelSpeechSynthesis();
    if (readingIntervalRef.current !== null) {
      clearInterval(readingIntervalRef.current);
      readingIntervalRef.current = null;
    }
    if (readingTimeoutRef.current !== null) {
      clearTimeout(readingTimeoutRef.current);
      readingTimeoutRef.current = null;
    }
    if (ttsStartCheckTimeoutRef.current !== null) {
      clearTimeout(ttsStartCheckTimeoutRef.current);
      ttsStartCheckTimeoutRef.current = null;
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
  }, [cancelSpeechSynthesis]);

  const releaseCaptureResources = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.onerror = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore already-stopped MediaRecorder.
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.onended = null;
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
    onPhaseChangeRef.current?.({
      phase,
      questionIndex,
      recordingLeftSec: phase === "recording" ? recordingLeftSec : null,
    });
  }, [phase, questionIndex, recordingLeftSec]);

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
      const durationSec = Math.max(0.05, EXAM_LAYOUT_CONFIG.interviewBeepMs / 1000);
      const attackSec = Math.min(0.015, durationSec / 3);
      const sustainEndSec = Math.max(attackSec, durationSec - 0.02);

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(EXAM_LAYOUT_CONFIG.interviewBeepHz, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.15, now + attackSec);
      gain.gain.setValueAtTime(0.15, now + sustainEndSec);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.onended = () => {
        if (beepCtxRef.current === ctx) {
          beepCtxRef.current = null;
        }
        void ctx.close().catch(() => undefined);
      };

      oscillator.start(now);
      oscillator.stop(now + durationSec + 0.005);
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
      setMockMicModalOpen(false);

      if (nextIndex < item.questions.length) {
        setQuestionIndex(nextIndex);
      } else {
        setPhase("completed");
      }
    },
    [item.questions.length, revokePlaybackUrl],
  );

  const handleMicFailure = useCallback(
    (message: string) => {
      clearAllTimers();
      releaseCaptureResources();
      if (!mountedRef.current) {
        return;
      }
      setRmsLevel(0);
      setMicError(message);
      if (mode === "mock") {
        setMockMicModalOpen(true);
        setLiveAnnouncement("Microphone connection lost.");
      } else {
        setShowTranscriptPanel(true);
        setPhase("transcript_fallback");
      }
    },
    [clearAllTimers, mode, releaseCaptureResources],
  );

  const startReadingForQuestionRef = useRef<(qIdx: number) => void>(() => undefined);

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
      setMockMicModalOpen(false);
      setRmsLevel(0);
      rmsPeakRef.current = 0;
      chunksRef.current = [];
      setRecordingLeftSec(item.response_time_s);

      const recorderSupported =
        typeof navigator !== "undefined" &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== "undefined";

      if (!recorderSupported) {
        handleMicFailure(
          "Audio recording is unavailable in this browser. Type or paste your transcript below.",
        );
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

        for (const track of stream.getAudioTracks()) {
          track.onended = () => {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
              handleMicFailure("Microphone disconnected during recording.");
            }
          };
        }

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

        recorder.onerror = () => {
          handleMicFailure("Microphone recording encountered an unexpected error.");
        };

        recorder.onstop = () => {
          clearAllTimers();
          if (mediaStreamRef.current) {
            for (const track of mediaStreamRef.current.getTracks()) {
              track.onended = null;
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
          setLiveAnnouncement("Recording stopped.");
          const durationMs = Math.max(0, Date.now() - recordingStartedAtRef.current);
          const rmsPeak = rmsPeakRef.current;
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          const nextUrl = URL.createObjectURL(blob);
          playbackUrlRef.current = nextUrl;
          setPlaybackUrl(nextUrl);

          const payload = { blob, durationMs, rmsPeak };
          setSummaries((prev) => ({
            ...prev,
            [q.n]: {
              questionN: q.n,
              durationMs,
              rmsPeak,
              hasAudio: true,
            },
          }));
          onRecordingCompleteRef.current?.(q.n, payload);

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
        setLiveAnnouncement(`Recording started. ${item.response_time_s} seconds.`);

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
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Microphone access was denied or unavailable.";
        handleMicFailure(message);
      }
    },
    [
      advanceOrFinish,
      clearAllTimers,
      handleMicFailure,
      item.questions,
      item.response_time_s,
      mode,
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
      setMockMicModalOpen(false);
      setRevealTextFallback(false);
      setTtsFailed(false);
      setTranscriptText("");
      setShowTranscriptPanel(false);
      setLiveAnnouncement("");
      promptTransitionedRef.current = false;
      ttsStartedRef.current = false;

      const baseSec =
        readingWindowOverrideSec !== null && Number.isFinite(readingWindowOverrideSec)
          ? Math.min(10, Math.max(3, readingWindowOverrideSec))
          : computeReadingWindowSec(q.text, readingWindowConfig);
      const windowMs = Math.max(1000, Math.round(baseSec * 1000));
      const startedAt = Date.now();

      setReadingProgressPct(100);
      setPhase("reading");

      const finishPromptAndRecord = () => {
        if (promptTransitionedRef.current || !mountedRef.current) {
          return;
        }
        promptTransitionedRef.current = true;
        clearAllTimers();
        setReadingProgressPct(0);
        playCueBeep();
        void beginRecordingForQuestion(qIdx);
      };

      const canSpeak =
        audioOnlyPrompt &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        typeof SpeechSynthesisUtterance !== "undefined";

      if (canSpeak) {
        const estimatedMs = Math.max(
          2500,
          Math.round(computeReadingWindowSec(q.text, readingWindowConfig) * 1000),
        );
        const safetyMaxMs = Math.max(estimatedMs + 6000, 15000);

        readingIntervalRef.current = setInterval(() => {
          if (!mountedRef.current) {
            return;
          }
          const elapsedMs = Date.now() - startedAt;
          const pct = Math.max(5, Math.min(100, ((estimatedMs - elapsedMs) / estimatedMs) * 100));
          setReadingProgressPct(pct);
        }, 50);

        const utterance = new SpeechSynthesisUtterance(q.text);
        utterance.lang = "en-US";
        utterance.rate = 0.96;

        try {
          const voices = window.speechSynthesis.getVoices();
          const preferredVoice =
            voices.find((v) => v.lang.toLowerCase() === "en-us") ??
            voices.find((v) => v.lang.toLowerCase().startsWith("en"));
          if (preferredVoice) {
            utterance.voice = preferredVoice;
          }
        } catch {
          // Ignore voice selection errors cleanly.
        }

        utterance.onstart = () => {
          ttsStartedRef.current = true;
        };
        utterance.onend = () => {
          finishPromptAndRecord();
        };
        utterance.onerror = () => {
          if (!mountedRef.current || promptTransitionedRef.current) {
            return;
          }
          setTtsFailed(true);
          if (readingTimeoutRef.current !== null) {
            clearTimeout(readingTimeoutRef.current);
          }
          readingTimeoutRef.current = setTimeout(() => {
            finishPromptAndRecord();
          }, windowMs);
        };

        ttsStartCheckTimeoutRef.current = setTimeout(() => {
          ttsStartCheckTimeoutRef.current = null;
          if (!mountedRef.current || promptTransitionedRef.current) {
            return;
          }
          if (!ttsStartedRef.current && !window.speechSynthesis.speaking) {
            setTtsFailed(true);
            if (readingTimeoutRef.current !== null) {
              clearTimeout(readingTimeoutRef.current);
            }
            readingTimeoutRef.current = setTimeout(() => {
              finishPromptAndRecord();
            }, windowMs);
          }
        }, 1800);

        readingTimeoutRef.current = setTimeout(() => {
          finishPromptAndRecord();
        }, safetyMaxMs);

        try {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utterance);
        } catch {
          setTtsFailed(true);
          if (readingTimeoutRef.current !== null) {
            clearTimeout(readingTimeoutRef.current);
          }
          readingTimeoutRef.current = setTimeout(() => {
            finishPromptAndRecord();
          }, windowMs);
        }
        return;
      }

      if (audioOnlyPrompt) {
        setTtsFailed(true);
      }

      readingIntervalRef.current = setInterval(() => {
        if (!mountedRef.current) {
          return;
        }
        const elapsedMs = Date.now() - startedAt;
        const pct = Math.max(0, Math.min(100, ((windowMs - elapsedMs) / windowMs) * 100));
        setReadingProgressPct(pct);
      }, 50);

      readingTimeoutRef.current = setTimeout(() => {
        finishPromptAndRecord();
      }, windowMs);
    },
    [
      audioOnlyPrompt,
      beginRecordingForQuestion,
      clearAllTimers,
      item.questions,
      playCueBeep,
      readingWindowConfig,
      readingWindowOverrideSec,
      releaseCaptureResources,
      revokePlaybackUrl,
    ],
  );

  startReadingForQuestionRef.current = startReadingForQuestion;

  useEffect(() => {
    mountedRef.current = true;
    cleanupAll();
    setQuestionIndex(0);
    setReadingProgressPct(100);
    setRecordingLeftSec(item.response_time_s);
    setRmsLevel(0);
    setMicError("");
    setMockMicModalOpen(false);
    setRevealTextFallback(false);
    setTtsFailed(false);
    setLiveAnnouncement("");
    setTranscriptText("");
    setShowTranscriptPanel(false);
    setPlaybackUrl(null);
    setSummaries({});
    if (externalIntroHandled) {
      startReadingForQuestionRef.current(0);
    } else {
      setPhase("intro");
    }
    return () => {
      mountedRef.current = false;
      cleanupAll();
    };
  }, [cleanupAll, externalIntroHandled, item.id, item.response_time_s]);

  function handleStopRecordingEarly() {
    if (mode !== "practice") {
      return;
    }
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

  function handleRetryMockMic() {
    setMockMicModalOpen(false);
    setMicError("");
    void beginRecordingForQuestion(questionIndex);
  }

  function handleSaveTranscript() {
    if (mode !== "practice" || !currentQuestion) {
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

    onRecordingCompleteRef.current?.(currentQuestion.n, {
      transcript: trimmed,
      durationMs,
      rmsPeak,
    });
    setPhase("review");
  }

  function handleNextQuestionInPractice() {
    if (mode !== "practice") {
      return;
    }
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
  const hideAudioOnlyText =
    audioOnlyPrompt &&
    (phase === "reading" || phase === "recording") &&
    !revealTextFallback &&
    !ttsFailed;

  const focusRingCls =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A5F] " +
    "focus-visible:ring-offset-2";
  const primaryBtnCls = [
    "inline-flex items-center justify-center gap-2 rounded-[3px] bg-[#1F3A5F] px-5 py-2",
    "text-sm font-semibold text-white hover:bg-[#172C49]",
    focusRingCls,
  ].join(" ");
  const secondaryBtnCls = [
    "inline-flex items-center gap-1.5 rounded-[3px] border",
    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs",
    "font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]",
    focusRingCls,
  ].join(" ");

  if (phase === "intro" && !externalIntroHandled) {
    return (
      <section
        aria-label="Take an Interview introduction"
        className="flex h-full flex-col items-center justify-center p-6 text-center"
      >
        <div
          className={[
            "flex max-w-xl flex-col items-center gap-4 rounded-[3px] border",
            "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] p-8",
          ].join(" ")}
        >
          <div
            aria-hidden="true"
            className={[
              "flex h-24 w-24 items-center justify-center rounded-full bg-[#1F3A5F]",
              "text-2xl font-semibold text-white",
            ].join(" ")}
          >
            {getInitials(item.interviewer.name)}
          </div>

          <div className="space-y-0.5">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {item.interviewer.name}
            </h2>
            <p
              className={[
                "text-xs font-medium uppercase tracking-wide",
                "text-[var(--text-secondary)]",
              ].join(" ")}
            >
              Researcher
            </p>
          </div>

          <p className="text-[17px] leading-relaxed text-[var(--text-primary)]">{item.scenario}</p>

          <p className="text-sm text-[var(--text-secondary)]">
            Please answer the interviewer&apos;s questions.
          </p>

          <button
            type="button"
            onClick={() => startReadingForQuestion(0)}
            className={primaryBtnCls}
          >
            Continue
          </button>
        </div>
      </section>
    );
  }

  if (phase === "completed") {
    return (
      <section
        aria-label="Take an Interview summary"
        className="flex h-full flex-col justify-between p-6"
      >
        <div
          role="status"
          className={[
            "mx-auto w-full max-w-2xl space-y-4 rounded-[3px] border",
            "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] p-6",
          ].join(" ")}
        >
          <div className="flex items-center gap-2 text-base font-semibold text-[#1B5E20]">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <span>Interview complete. All {item.questions.length} responses recorded.</span>
          </div>
          <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
            {item.questions.map((q) => {
              const summary = summaries[q.n];
              return (
                <li
                  key={q.n}
                  className={[
                    "flex items-center justify-between rounded-[3px] border",
                    "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] px-3.5 py-2",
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
      </section>
    );
  }

  return (
    <section
      aria-label="Take an Interview speaking task"
      className="flex h-full flex-col justify-between p-6"
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Upper-left interviewer card + question speech-bubble card */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div
            className={[
              "inline-flex items-center gap-3 rounded-[3px] border",
              "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3.5 py-2",
            ].join(" ")}
          >
            <div
              aria-hidden="true"
              className={[
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                "bg-[#1F3A5F] text-xs font-semibold text-white",
              ].join(" ")}
            >
              {getInitials(item.interviewer.name)}
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {item.interviewer.name}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Question {questionIndex + 1} of {item.questions.length}
              </p>
            </div>
          </div>

          {mode === "practice" && !isHideControlled && (
            <label
              className={[
                "inline-flex cursor-pointer items-center gap-2 rounded-[3px] border",
                "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3 py-1.5",
                "text-xs font-medium text-[var(--text-primary)]",
              ].join(" ")}
            >
              <input
                type="checkbox"
                checked={localHideQuestion}
                onChange={(e) => setLocalHideQuestion(e.target.checked)}
                className="h-3.5 w-3.5 rounded-[2px] border-[var(--exam-panel-border)]"
              />
              {localHideQuestion ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Hide question while recording
            </label>
          )}
        </div>

        {currentQuestion && (
          <div
            className={[
              "max-w-3xl rounded-[3px] border border-[var(--exam-panel-border)]",
              "bg-[var(--bg-surface)] p-4",
            ].join(" ")}
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <p
                className={[
                  "text-xs font-semibold uppercase tracking-wide",
                  "text-[var(--text-secondary)]",
                ].join(" ")}
              >
                Question {currentQuestion.n}
              </p>
              {hideAudioOnlyText ? (
                <button
                  type="button"
                  onClick={() => setRevealTextFallback(true)}
                  className={[
                    "rounded-[3px] border border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
                    "px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]",
                    "hover:text-[var(--text-primary)]",
                    focusRingCls,
                  ].join(" ")}
                >
                  Show text (audio unavailable)
                </button>
              ) : null}
            </div>
            {hideAudioOnlyText ? (
              <div className="flex items-center gap-2.5 py-1 text-sm text-[var(--text-secondary)]">
                <Volume2 className="h-4 w-4 shrink-0 text-[#1F3A5F]" aria-hidden="true" />
                <span>
                  {phase === "reading"
                    ? "Listen to the interviewer\u2019s question\u2026"
                    : "Respond to the interviewer\u2019s question (audio-only prompt)."}
                </span>
              </div>
            ) : shouldHideQuestion ? (
              <p className="text-sm italic text-[var(--text-secondary)]">
                Question hidden while recording.
              </p>
            ) : (
              <div className="space-y-1.5">
                {audioOnlyPrompt && ttsFailed ? (
                  <p className="text-xs italic text-[var(--text-secondary)]">
                    Audio playback unavailable — showing question text.
                  </p>
                ) : null}
                <p className="text-base leading-relaxed text-[var(--text-primary)]">
                  {currentQuestion.text}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Centered fixed-size status panel (zero layout shift between states) */}
      <div className="my-4 flex flex-col items-center justify-center gap-4">
        <div
          className={[
            "flex h-[140px] w-[340px] flex-col justify-between rounded-[3px] border",
            "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] p-4",
          ].join(" ")}
        >
          {phase === "reading" && (
            <div className="flex h-full flex-col justify-between">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {hideAudioOnlyText ? "Listen to the question" : "Read the question"}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {hideAudioOnlyText
                    ? "Recording begins automatically after the interviewer finishes and the tone sounds."
                    : "Recording begins automatically after the tone."}
                </p>
              </div>
              <div
                role="progressbar"
                aria-label={hideAudioOnlyText ? "Listening window" : "Reading window"}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(readingProgressPct)}
                className={[
                  "h-2 w-full overflow-hidden rounded-[3px] border",
                  "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
                ].join(" ")}
              >
                <div
                  className="h-full bg-[#1F3A5F] transition-[width] duration-75"
                  style={{ width: `${readingProgressPct}%` }}
                />
              </div>
            </div>
          )}

          {phase === "recording" && (
            <div className="flex h-full flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-[#C62828]">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#C62828]" />
                  RECORDING
                </span>
                <span className="text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                  {EXAM_LAYOUT_CONFIG.interviewResponseLabel} {formatSecondsMmSs(recordingLeftSec)}
                </span>
              </div>

              <div className="space-y-1.5">
                <div
                  className={[
                    "flex items-center justify-between text-xs",
                    "text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  <span>Input level</span>
                  <span className="tabular-nums">{meterPercent}%</span>
                </div>
                <div
                  role="meter"
                  aria-label="Interview microphone input level"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={meterPercent}
                  className={[
                    "h-2.5 w-full overflow-hidden rounded-[3px] border",
                    "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)]",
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
            </div>
          )}

          {phase === "saving" && (
            <div role="status" className="flex h-full items-center justify-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Saving response…</p>
            </div>
          )}

          {phase === "review" && (
            <div className="flex h-full flex-col justify-center gap-1 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Response saved</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Play back below, re-record, or continue to the next question.
              </p>
            </div>
          )}

          {phase === "transcript_fallback" && (
            <div className="flex h-full flex-col justify-center gap-1 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Transcript fallback active
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Enter your response transcript below to continue.
              </p>
            </div>
          )}
        </div>

        {/* Practice-only controls (never rendered in mock mode) */}
        {mode === "practice" && (
          <div className="w-full max-w-xl space-y-3">
            {phase === "recording" && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleStopRecordingEarly}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-[3px] bg-[#C62828] px-4 py-1.5",
                    "text-xs font-semibold text-white hover:bg-[#A61E1E]",
                    focusRingCls,
                  ].join(" ")}
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop &amp; Save
                </button>
              </div>
            )}

            {phase === "review" && (
              <div
                className={[
                  "space-y-3 rounded-[3px] border border-[var(--exam-panel-border)]",
                  "bg-[var(--bg-surface)] p-3.5",
                ].join(" ")}
              >
                {playbackUrl && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">Play back</p>
                    <audio
                      controls
                      src={playbackUrl}
                      aria-label={`Recorded response for question ${currentQuestion?.n ?? 1}`}
                      className="w-full"
                    />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={handleReRecord} className={secondaryBtnCls}>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Re-record
                  </button>
                  <button
                    type="button"
                    onClick={handleNextQuestionInPractice}
                    className={primaryBtnCls}
                  >
                    {questionIndex + 1 < item.questions.length
                      ? "Next Question"
                      : "Finish Interview"}
                  </button>
                </div>
              </div>
            )}

            {micError && (
              <div
                role="alert"
                className={[
                  "flex items-start gap-2 rounded-[3px] border",
                  "border-[var(--exam-panel-border)] bg-[var(--bg-canvas)] p-3 text-xs",
                  "text-[var(--text-primary)]",
                ].join(" ")}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" />
                <span>{micError}</span>
              </div>
            )}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowTranscriptPanel((prev) => !prev)}
                className={secondaryBtnCls}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Type a transcript instead
              </button>
            </div>

            {(phase === "transcript_fallback" || showTranscriptPanel) && currentQuestion && (
              <div
                className={[
                  "space-y-2.5 rounded-[3px] border border-[var(--exam-panel-border)]",
                  "bg-[var(--bg-surface)] p-3.5",
                ].join(" ")}
              >
                <label
                  htmlFor={`interview-transcript-${item.id}-${currentQuestion.n}`}
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Type a transcript instead (Question {currentQuestion.n})
                </label>
                <textarea
                  id={`interview-transcript-${item.id}-${currentQuestion.n}`}
                  value={transcriptText}
                  onChange={(e) => setTranscriptText(e.target.value)}
                  rows={3}
                  placeholder="Type or paste your spoken response transcript here..."
                  className={[
                    "w-full rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-canvas)] p-2.5 text-sm text-[var(--text-primary)]",
                    "placeholder:text-[var(--text-secondary)]",
                    focusRingCls,
                  ].join(" ")}
                />
                <button
                  type="button"
                  disabled={transcriptText.trim().length === 0}
                  onClick={handleSaveTranscript}
                  className={[
                    primaryBtnCls,
                    "disabled:cursor-not-allowed disabled:opacity-50",
                  ].join(" ")}
                >
                  Save Transcript
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-left muted institutional notice */}
      <div>
        <p className="text-[13px] text-[var(--text-secondary)]">
          On the real test you will only hear the question.
        </p>
      </div>

      {/* Mock-mode mid-section mic failure modal */}
      {mode === "mock" && mockMicModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mock-mic-failure-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div
            className={[
              "w-full max-w-md space-y-4 rounded-[3px] border",
              "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] p-6",
            ].join(" ")}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-[#B3261E]"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h3
                  id="mock-mic-failure-title"
                  className="text-base font-semibold text-[var(--text-primary)]"
                >
                  We can&apos;t detect your microphone.
                </h3>
                {micError && <p className="text-xs text-[var(--text-secondary)]">{micError}</p>}
                <p className="text-sm text-[var(--text-secondary)]">
                  The test is paused. Check your microphone connection and select Try again to
                  resume Question {questionIndex + 1}.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              {onSkipSpeaking ? (
                <button
                  type="button"
                  onClick={() => {
                    setMockMicModalOpen(false);
                    onSkipSpeaking();
                  }}
                  className={secondaryBtnCls}
                >
                  Skip Speaking &amp; Finish
                </button>
              ) : null}
              <button type="button" onClick={handleRetryMockMic} className={primaryBtnCls}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
