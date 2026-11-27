"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { scoreCompleteTheWords, type McqOptionKey, type MockPlan, type ReadingItem } from "@/core";
import { EXAM_LAYOUT_CONFIG } from "../exam/layout_config";
import { AcademicDiscussionRenderer } from "./renderer_academic_discussion";
import { AcademicPassageRenderer } from "./renderer_academic_passage";
import { BuildASentenceRenderer } from "./renderer_build_a_sentence";
import { CompleteTheWordsRenderer } from "./renderer_complete_the_words";
import { DailyLifeRenderer } from "./renderer_daily_life";
import { InterviewRenderer, type QuestionPhase } from "./renderer_interview";
import { WriteEmailRenderer } from "./renderer_write_email";
import {
  ConfirmLeaveModal,
  ExamShell,
  ResumeModal,
  SectionDirectionsScreen,
  TimeUpModal,
  type ExamShellReviewItem,
} from "./shell_exam";
import { MicCheckWidget } from "./widget_mic_check";

/** Active step inside the Mock Test Runner state machine. */
export type MockStepId =
  | "system_check"
  | "reading_intro"
  | "reading_router"
  | "reading_stage2"
  | "reading_end"
  | "writing_intro"
  | "writing_bas"
  | "writing_email"
  | "writing_ad"
  | "writing_end"
  | "speaking_mic_check"
  | "speaking_intro"
  | "speaking_interview_intro"
  | "speaking_interview"
  | "test_end";

/** Props for the Mock Test Runner client component. */
export interface MockRunnerProps {
  sessionId: string;
}

interface ReadingSlot {
  item: ReadingItem;
  itemIdx: number;
  questionIdx: number;
  questionId: string | null;
  startQuestionNum: number;
  endQuestionNum: number;
  totalQuestions: number;
  counterLabel: string;
  reviewLabel: string;
  taskLabel: string;
}

interface PersistedPointer {
  step: MockStepId;
  slotIndex: number;
  moduleStartedAtMs: Partial<Record<MockStepId, number>>;
}

interface PersistedAnswers {
  reading: {
    completeTheWords: Record<string, string[]>;
    multipleChoice: Record<string, Record<string, McqOptionKey | null>>;
  };
  writing: {
    buildASentence: Record<string, (string | null)[]>;
    email: string;
    academicDiscussion: string;
  };
  speaking: {
    completedQuestions: number[];
    audioIds: Record<string, string>;
    transcripts: Record<string, string>;
  };
}

interface ReadingWindowConfig {
  min_s: number;
  max_s: number;
  words_per_second: number;
}

interface InterviewPhaseInfo {
  phase: QuestionPhase;
  questionIndex: number;
  recordingLeftSec: number | null;
}

type TimedMockStep =
  "reading_router" | "reading_stage2" | "writing_bas" | "writing_email" | "writing_ad";

const TIMED_STEPS: readonly TimedMockStep[] = [
  "reading_router",
  "reading_stage2",
  "writing_bas",
  "writing_email",
  "writing_ad",
];

const DEFAULT_READING_WINDOW: ReadingWindowConfig = {
  min_s: 3,
  max_s: 8,
  words_per_second: 3.5,
};

const EMPTY_ANSWERS: PersistedAnswers = {
  reading: { completeTheWords: {}, multipleChoice: {} },
  writing: { buildASentence: {}, email: "", academicDiscussion: "" },
  speaking: { completedQuestions: [], audioIds: {}, transcripts: {} },
};

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function isTimedStep(step: MockStepId): step is TimedMockStep {
  return (TIMED_STEPS as readonly string[]).includes(step);
}

function formatSecondsToHms(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
    String(seconds).padStart(2, "0"),
  ].join(":");
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "IN";
  }
  const first = parts[0]?.charAt(0) ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? "") : "";
  return (first + second).toUpperCase();
}

function buildReadingSlots(items: readonly ReadingItem[]): ReadingSlot[] {
  let totalQuestions = 0;
  for (const item of items) {
    if (item.type === "complete_the_words") {
      totalQuestions += Math.max(1, scoreCompleteTheWords(item, []).maxScore);
    } else {
      totalQuestions += item.questions.length;
    }
  }
  const denom = Math.max(1, totalQuestions);
  const slots: ReadingSlot[] = [];
  let cursor = 1;

  items.forEach((item, itemIdx) => {
    if (item.type === "complete_the_words") {
      const gapCount = Math.max(1, scoreCompleteTheWords(item, []).maxScore);
      const startQ = cursor;
      const endQ = cursor + gapCount - 1;
      cursor = endQ + 1;
      const counterLabel =
        gapCount > 1
          ? `Questions ${startQ}\u2013${endQ} of ${denom}`
          : `Question ${startQ} of ${denom}`;
      const reviewLabel = gapCount > 1 ? `Questions ${startQ}\u2013${endQ}` : `Question ${startQ}`;
      slots.push({
        item,
        itemIdx,
        questionIdx: 0,
        questionId: null,
        startQuestionNum: startQ,
        endQuestionNum: endQ,
        totalQuestions: denom,
        counterLabel,
        reviewLabel,
        taskLabel: "Complete the Words",
      });
      return;
    }

    const taskLabel = item.type === "daily_life" ? "Read in Daily Life" : "Academic Passage";
    item.questions.forEach((q, qIdx) => {
      const qNum = cursor;
      cursor += 1;
      slots.push({
        item,
        itemIdx,
        questionIdx: qIdx,
        questionId: q.id,
        startQuestionNum: qNum,
        endQuestionNum: qNum,
        totalQuestions: denom,
        counterLabel: `Question ${qNum} of ${denom}`,
        reviewLabel: `Question ${qNum}`,
        taskLabel,
      });
    });
  });

  return slots;
}

function isReadingSlotAnswered(slot: ReadingSlot, answers: PersistedAnswers["reading"]): boolean {
  if (slot.item.type === "complete_the_words") {
    const vals = answers.completeTheWords[slot.item.id] ?? [];
    const expectedCount = scoreCompleteTheWords(slot.item, []).maxScore;
    return (
      expectedCount > 0 &&
      vals.length >= expectedCount &&
      vals.slice(0, expectedCount).every((v) => v.trim().length > 0)
    );
  }
  if (!slot.questionId) {
    return false;
  }
  return Boolean(answers.multipleChoice[slot.item.id]?.[slot.questionId]);
}

function countReadingUnanswered(
  slots: readonly ReadingSlot[],
  answers: PersistedAnswers["reading"],
): number {
  let unanswered = 0;
  for (const slot of slots) {
    if (slot.item.type === "complete_the_words") {
      const expected = scoreCompleteTheWords(slot.item, []).maxScore;
      const vals = answers.completeTheWords[slot.item.id] ?? [];
      for (let i = 0; i < expected; i += 1) {
        if ((vals[i] ?? "").trim().length === 0) {
          unanswered += 1;
        }
      }
    } else if (!slot.questionId || !answers.multipleChoice[slot.item.id]?.[slot.questionId]) {
      unanswered += 1;
    }
  }
  return unanswered;
}

function restorePointer(
  raw: unknown,
  hasStage2: boolean,
): { pointer: PersistedPointer; hadPersistedStep: boolean } {
  const rec = asRecord(raw);
  const stepRaw = rec?.step;
  const validSteps: readonly MockStepId[] = [
    "system_check",
    "reading_intro",
    "reading_router",
    "reading_stage2",
    "reading_end",
    "writing_intro",
    "writing_bas",
    "writing_email",
    "writing_ad",
    "writing_end",
    "speaking_mic_check",
    "speaking_intro",
    "speaking_interview_intro",
    "speaking_interview",
    "test_end",
  ];

  let step: MockStepId = "system_check";
  let hadPersistedStep = false;
  if (stepRaw === "completing") {
    step = "test_end";
    hadPersistedStep = true;
  } else if (typeof stepRaw === "string" && validSteps.includes(stepRaw as MockStepId)) {
    step = stepRaw as MockStepId;
    hadPersistedStep = true;
  }

  if (step === "reading_stage2" && !hasStage2) {
    step = "reading_router";
  }

  const slotIndex =
    typeof rec?.slotIndex === "number" && rec.slotIndex >= 0 ? Math.floor(rec.slotIndex) : 0;

  const startsRaw = asRecord(rec?.moduleStartedAtMs);
  const moduleStartedAtMs: Partial<Record<MockStepId, number>> = {};
  if (startsRaw) {
    for (const key of validSteps) {
      const v = startsRaw[key];
      if (typeof v === "number" && Number.isFinite(v)) {
        moduleStartedAtMs[key] = v;
      }
    }
  }

  if (isTimedStep(step) && moduleStartedAtMs[step] === undefined) {
    moduleStartedAtMs[step] = Date.now();
  }

  return { pointer: { step, slotIndex, moduleStartedAtMs }, hadPersistedStep };
}

function restoreAnswers(raw: unknown): PersistedAnswers {
  const rec = asRecord(raw);
  if (!rec) {
    return EMPTY_ANSWERS;
  }
  const r = asRecord(rec.reading);
  const w = asRecord(rec.writing);
  const s = asRecord(rec.speaking);

  const ctwRaw = asRecord(r?.completeTheWords);
  const completeTheWords: Record<string, string[]> = {};
  if (ctwRaw) {
    for (const [k, v] of Object.entries(ctwRaw)) {
      if (Array.isArray(v)) {
        completeTheWords[k] = v.map((entry) => (typeof entry === "string" ? entry : ""));
      }
    }
  }

  const mcqRaw = asRecord(r?.multipleChoice);
  const multipleChoice: Record<string, Record<string, McqOptionKey | null>> = {};
  if (mcqRaw) {
    for (const [itemId, qMap] of Object.entries(mcqRaw)) {
      const qRec = asRecord(qMap);
      if (qRec) {
        multipleChoice[itemId] = {};
        for (const [qId, choice] of Object.entries(qRec)) {
          multipleChoice[itemId][qId] =
            choice === "A" || choice === "B" || choice === "C" || choice === "D" ? choice : null;
        }
      }
    }
  }

  const basRaw = asRecord(w?.buildASentence);
  const buildASentence: Record<string, (string | null)[]> = {};
  if (basRaw) {
    for (const [k, v] of Object.entries(basRaw)) {
      if (Array.isArray(v)) {
        buildASentence[k] = v.map((chunk) => (typeof chunk === "string" ? chunk : null));
      }
    }
  }

  const completedQuestions = Array.isArray(s?.completedQuestions)
    ? s.completedQuestions.filter((n): n is number => typeof n === "number")
    : [];
  const audioIds: Record<string, string> = {};
  const audioRaw = asRecord(s?.audioIds);
  if (audioRaw) {
    for (const [k, v] of Object.entries(audioRaw)) {
      if (typeof v === "string") {
        audioIds[k] = v;
      }
    }
  }
  const transcripts: Record<string, string> = {};
  const transRaw = asRecord(s?.transcripts);
  if (transRaw) {
    for (const [k, v] of Object.entries(transRaw)) {
      if (typeof v === "string") {
        transcripts[k] = v;
      }
    }
  }

  return {
    reading: { completeTheWords, multipleChoice },
    writing: {
      buildASentence,
      email: typeof w?.email === "string" ? w.email : "",
      academicDiscussion: typeof w?.academicDiscussion === "string" ? w.academicDiscussion : "",
    },
    speaking: { completedQuestions, audioIds, transcripts },
  };
}

function hasAnyStoredProgress(
  pointer: PersistedPointer,
  hadPersistedStep: boolean,
  answers: PersistedAnswers,
  timings: Record<string, number>,
): boolean {
  if (Object.keys(pointer.moduleStartedAtMs).length > 0 || pointer.slotIndex > 0) {
    return true;
  }
  if (hadPersistedStep && pointer.step !== "system_check" && pointer.step !== "reading_intro") {
    return true;
  }
  if (Object.keys(timings).length > 0) {
    return true;
  }
  if (
    Object.keys(answers.reading.completeTheWords).length > 0 ||
    Object.keys(answers.reading.multipleChoice).length > 0 ||
    Object.keys(answers.writing.buildASentence).length > 0 ||
    answers.writing.email.length > 0 ||
    answers.writing.academicDiscussion.length > 0 ||
    answers.speaking.completedQuestions.length > 0
  ) {
    return true;
  }
  return false;
}

/**
 * Full-length Mock Exam Runner (`UI-UX.md` §3, §4.4, §6, §7.2) wrapped in `ExamShell`
 * (`mode="mock"`), enforcing wall-clock timers, adaptive Reading routing, debounced autosave,
 * and `ResumeModal` / `TimeUpModal` / `ConfirmLeaveModal`.
 */
export function MockRunner({ sessionId }: MockRunnerProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [plan, setPlan] = useState<MockPlan | null>(null);
  const [stage2Items, setStage2Items] = useState<ReadingItem[]>([]);
  const [readingWindowConfig, setReadingWindowConfig] =
    useState<ReadingWindowConfig>(DEFAULT_READING_WINDOW);
  const [pointer, setPointer] = useState<PersistedPointer>({
    step: "system_check",
    slotIndex: 0,
    moduleStartedAtMs: {},
  });
  const [answers, setAnswers] = useState<PersistedAnswers>(EMPTY_ANSWERS);
  const [timingsMs, setTimingsMs] = useState<Record<string, number>>({});
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmSkipSpeakingOpen, setConfirmSkipSpeakingOpen] = useState(false);
  const [timeUpStep, setTimeUpStep] = useState<TimedMockStep | null>(null);
  const [resumeModalOpen, setResumeModalOpen] = useState(false);
  const [completeDone, setCompleteDone] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAudioUploads, setPendingAudioUploads] = useState(0);
  const [micReady, setMicReady] = useState<boolean | null>(null);
  const [micPermStatus, setMicPermStatus] = useState<string>("unknown");
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [browserAudioReady, setBrowserAudioReady] = useState(false);
  const [interviewPhaseInfo, setInterviewPhaseInfo] = useState<InterviewPhaseInfo>({
    phase: "reading",
    questionIndex: 0,
    recordingLeftSec: null,
  });

  const answersRef = useRef(answers);
  const pointerRef = useRef(pointer);
  const timingsRef = useRef(timingsMs);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeItemTrackerRef = useRef<{ itemId: string | null; enteredAtMs: number }>({
    itemId: null,
    enteredAtMs: Date.now(),
  });
  const hasLoadedRef = useRef(false);
  const completingTriggeredRef = useRef(false);

  answersRef.current = answers;
  pointerRef.current = pointer;
  timingsRef.current = timingsMs;

  useEffect(() => {
    const updateSystemMetrics = () => {
      const win = window as Window & { webkitAudioContext?: typeof AudioContext };
      const hasRecorder = typeof MediaRecorder !== "undefined";
      const hasGetUserMedia = Boolean(navigator.mediaDevices?.getUserMedia);
      const hasAudioCtx = Boolean(window.AudioContext ?? win.webkitAudioContext);
      setBrowserAudioReady(hasRecorder && hasGetUserMedia && hasAudioCtx);
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    };
    updateSystemMetrics();
    window.addEventListener("resize", updateSystemMetrics);

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "microphone" as PermissionName })
        .then((status) => {
          setMicPermStatus(status.state);
          if (status.state === "granted") {
            setMicReady((prev) => (prev === null ? true : prev));
          }
          status.onchange = () => {
            setMicPermStatus(status.state);
          };
        })
        .catch(() => {
          setMicPermStatus("prompt");
        });
    }

    return () => window.removeEventListener("resize", updateSystemMetrics);
  }, []);

  const flushTimingsForActiveItem = useCallback((nextItemId: string | null) => {
    const now = Date.now();
    const prev = activeItemTrackerRef.current;
    if (prev.itemId) {
      const delta = Math.max(0, now - prev.enteredAtMs);
      setTimingsMs((curr) => ({
        ...curr,
        [prev.itemId as string]: (curr[prev.itemId as string] ?? 0) + delta,
      }));
    }
    activeItemTrackerRef.current = { itemId: nextItemId, enteredAtMs: now };
  }, []);

  const persistSessionPatch = useCallback(
    async (
      body: Record<string, unknown>,
      keepalive = false,
    ): Promise<Record<string, unknown> | null> => {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive,
      });
      if (!res.ok) {
        throw new Error(`Autosave failed (${res.status}).`);
      }
      return asRecord(await res.json());
    },
    [sessionId],
  );

  const scheduleAutosave = useCallback(() => {
    if (!hasLoadedRef.current) {
      return;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      void persistSessionPatch({
        answers: answersRef.current,
        currentPointer: pointerRef.current,
        timingsMs: timingsRef.current,
      }).catch(() => undefined);
    }, 600);
  }, [persistSessionPatch]);

  // Initial load & recovery
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(`/api/sessions/${sessionId}`, { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Unable to load session (${res.status}).`);
        }
        const raw = asRecord(await res.json());
        const sessionObj = asRecord(raw?.session) ?? raw;
        const status = sessionObj?.status;
        if (status === "completed") {
          router.replace(`/mock/${sessionId}/report`);
          return;
        }
        const resolvedPlan =
          (raw?.plan as MockPlan | undefined) ??
          (sessionObj?.plan as MockPlan | undefined) ??
          null;
        if (!resolvedPlan) {
          throw new Error("Session response is missing the mock execution plan.");
        }
        const resolvedStage2 = Array.isArray(raw?.stage2Items)
          ? (raw.stage2Items as ReadingItem[])
          : Array.isArray(sessionObj?.stage2Items)
            ? (sessionObj.stage2Items as ReadingItem[])
            : [];
        const rwc = asRecord(raw?.readingWindowConfig);
        if (
          rwc &&
          typeof rwc.min_s === "number" &&
          typeof rwc.max_s === "number" &&
          typeof rwc.words_per_second === "number"
        ) {
          setReadingWindowConfig({
            min_s: rwc.min_s,
            max_s: rwc.max_s,
            words_per_second: rwc.words_per_second,
          });
        }

        if (cancelled) {
          return;
        }
        const { pointer: loadedPointer, hadPersistedStep } = restorePointer(
          sessionObj?.currentPointer ?? raw?.currentPointer,
          resolvedStage2.length > 0,
        );
        const loadedAnswers = restoreAnswers(sessionObj?.answers ?? raw?.answers);
        const loadedTimings = asRecord(sessionObj?.timingsMs ?? raw?.timingsMs);
        const restoredTimings: Record<string, number> = {};
        if (loadedTimings) {
          for (const [k, v] of Object.entries(loadedTimings)) {
            if (typeof v === "number" && Number.isFinite(v)) {
              restoredTimings[k] = v;
            }
          }
        }

        setPlan(resolvedPlan);
        setStage2Items(resolvedStage2);
        setPointer(loadedPointer);
        setAnswers(loadedAnswers);
        setTimingsMs(restoredTimings);
        hasLoadedRef.current = true;

        const isResuming =
          (status === "in_progress" || status === undefined) &&
          loadedPointer.step !== "test_end" &&
          hasAnyStoredProgress(loadedPointer, hadPersistedStep, loadedAnswers, restoredTimings);
        if (isResuming) {
          setResumeModalOpen(true);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load mock session.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [router, sessionId]);

  // Debounced autosave whenever answers or pointer change
  useEffect(() => {
    if (!hasLoadedRef.current || pointer.step === "test_end") {
      return;
    }
    scheduleAutosave();
  }, [answers, pointer, scheduleAutosave]);

  // Flush pending save on unload
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      if (hasLoadedRef.current && pointerRef.current.step !== "test_end") {
        void persistSessionPatch(
          {
            answers: answersRef.current,
            currentPointer: pointerRef.current,
            timingsMs: timingsRef.current,
          },
          true,
        ).catch(() => undefined);
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [persistSessionPatch]);

  const routerSlots = useMemo(
    () => (plan ? buildReadingSlots(plan.reading.routerItems) : []),
    [plan],
  );
  const stage2Slots = useMemo(() => buildReadingSlots(stage2Items), [stage2Items]);

  const activeReadingSlots =
    pointer.step === "reading_router"
      ? routerSlots
      : pointer.step === "reading_stage2"
        ? stage2Slots
        : [];

  const currentReadingSlot = activeReadingSlots[pointer.slotIndex] ?? null;
  const currentBasItem =
    pointer.step === "writing_bas" && plan
      ? (plan.writing.buildASentenceItems[pointer.slotIndex] ?? null)
      : null;

  // Track active item timing
  useEffect(() => {
    if (!plan) {
      return;
    }
    let nextId: string | null = null;
    if (pointer.step === "reading_router" || pointer.step === "reading_stage2") {
      nextId = currentReadingSlot?.item.id ?? null;
    } else if (pointer.step === "writing_bas") {
      nextId = currentBasItem?.id ?? null;
    } else if (pointer.step === "writing_email") {
      nextId = plan.writing.emailItem.id;
    } else if (pointer.step === "writing_ad") {
      nextId = plan.writing.academicDiscussionItem.id;
    }
    flushTimingsForActiveItem(nextId);
  }, [
    currentBasItem?.id,
    currentReadingSlot?.item.id,
    flushTimingsForActiveItem,
    plan,
    pointer.step,
  ]);

  const transitionToStep = useCallback((nextStep: MockStepId, slotIndex = 0) => {
    setConfirmSubmitOpen(false);
    setConfirmSkipSpeakingOpen(false);
    setTimeUpStep(null);
    setActionError(null);
    setPointer((prev) => ({
      step: nextStep,
      slotIndex,
      moduleStartedAtMs: {
        ...prev.moduleStartedAtMs,
        [nextStep]: prev.moduleStartedAtMs[nextStep] ?? Date.now(),
      },
    }));
  }, []);

  const handleFinishReadingRouter = useCallback(async () => {
    if (isTransitioning) {
      return;
    }
    flushTimingsForActiveItem(null);
    setIsTransitioning(true);
    setActionError(null);
    setConfirmSubmitOpen(false);
    setTimeUpStep(null);
    try {
      const nextStarted = Date.now();
      const nextPointer: PersistedPointer = {
        step: "reading_stage2",
        slotIndex: 0,
        moduleStartedAtMs: {
          ...pointerRef.current.moduleStartedAtMs,
          reading_stage2: nextStarted,
        },
      };
      const res = await persistSessionPatch({
        action: "finish_reading_router",
        answers: answersRef.current,
        currentPointer: nextPointer,
        timingsMs: timingsRef.current,
      });
      const sessionObj = asRecord(res?.session);
      const nextStage2 = Array.isArray(res?.stage2Items)
        ? (res.stage2Items as ReadingItem[])
        : Array.isArray(sessionObj?.stage2Items)
          ? (sessionObj.stage2Items as ReadingItem[])
          : [];
      setStage2Items(nextStage2);
      setPointer(nextPointer);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to continue Reading section.");
    } finally {
      setIsTransitioning(false);
    }
  }, [flushTimingsForActiveItem, isTransitioning, persistSessionPatch]);

  const handleCompleteMock = useCallback(async () => {
    if (completingTriggeredRef.current) {
      return;
    }
    completingTriggeredRef.current = true;
    flushTimingsForActiveItem(null);
    setIsTransitioning(true);
    setActionError(null);
    setCompleteDone(false);
    setPointer((prev) => ({
      ...prev,
      step: "test_end",
      slotIndex: 0,
      moduleStartedAtMs: {
        ...prev.moduleStartedAtMs,
        test_end: prev.moduleStartedAtMs.test_end ?? Date.now(),
      },
    }));
    try {
      await persistSessionPatch({
        action: "complete",
        answers: answersRef.current,
        currentPointer: { ...pointerRef.current, step: "test_end", slotIndex: 0 },
        timingsMs: timingsRef.current,
      });
      setCompleteDone(true);
    } catch (err) {
      completingTriggeredRef.current = false;
      setActionError(
        err instanceof Error ? err.message : "Failed to complete and grade mock session.",
      );
    } finally {
      setIsTransitioning(false);
    }
  }, [flushTimingsForActiveItem, persistSessionPatch]);

  const handleRecordingComplete = useCallback(
    async (
      questionN: number,
      payload: { blob?: Blob; transcript?: string; durationMs: number; rmsPeak: number },
    ) => {
      setPendingAudioUploads((c) => c + 1);
      let uploadedAudioId: string | null = null;
      try {
        if (payload.blob) {
          const formData = new FormData();
          formData.append("audio", payload.blob, `q${questionN}.webm`);
          formData.append("questionN", String(questionN));
          formData.append("durationMs", String(payload.durationMs));
          formData.append("rmsPeak", String(payload.rmsPeak));
          if (payload.transcript) {
            formData.append("transcript", payload.transcript);
          }
          const res = await fetch(`/api/sessions/${sessionId}/audio`, {
            method: "POST",
            body: formData,
          });
          if (res.ok) {
            const json = asRecord(await res.json());
            const audioObj = asRecord(json?.audio);
            uploadedAudioId =
              (json?.audioId as string | undefined) ??
              (audioObj?.id as string | undefined) ??
              (json?.id as string | undefined) ??
              null;
          }
        }
      } catch {
        // Keep session resilient; transcript or retry remains available.
      } finally {
        setPendingAudioUploads((c) => Math.max(0, c - 1));
      }

      setAnswers((prev) => {
        const nextCompleted = prev.speaking.completedQuestions.includes(questionN)
          ? prev.speaking.completedQuestions
          : [...prev.speaking.completedQuestions, questionN];
        return {
          ...prev,
          speaking: {
            completedQuestions: nextCompleted,
            audioIds: uploadedAudioId
              ? { ...prev.speaking.audioIds, [String(questionN)]: uploadedAudioId }
              : prev.speaking.audioIds,
            transcripts: payload.transcript
              ? { ...prev.speaking.transcripts, [String(questionN)]: payload.transcript }
              : prev.speaking.transcripts,
          },
        };
      });
    },
    [sessionId],
  );

  const interviewTotalQs = plan?.speaking.interviewItem.questions.length ?? 4;

  useEffect(() => {
    if (
      pointer.step === "speaking_interview" &&
      pendingAudioUploads === 0 &&
      (interviewPhaseInfo.phase === "completed" ||
        answers.speaking.completedQuestions.length >= interviewTotalQs) &&
      !completingTriggeredRef.current &&
      !actionError
    ) {
      void handleCompleteMock();
    }
  }, [
    actionError,
    answers.speaking.completedQuestions.length,
    handleCompleteMock,
    interviewPhaseInfo.phase,
    interviewTotalQs,
    pendingAudioUploads,
    pointer.step,
  ]);

  // If restored directly into test_end (e.g. reload before completion finished), trigger complete
  useEffect(() => {
    if (
      hasLoadedRef.current &&
      pointer.step === "test_end" &&
      !completeDone &&
      !completingTriggeredRef.current &&
      !actionError
    ) {
      void handleCompleteMock();
    }
  }, [actionError, completeDone, handleCompleteMock, pointer.step]);

  const handleTimerExpireForStep = useCallback((step: TimedMockStep) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setConfirmSubmitOpen(false);
    setTimeUpStep(step);
  }, []);

  const handleTimeUpContinue = useCallback(() => {
    const expiredStep = timeUpStep;
    setTimeUpStep(null);
    if (expiredStep === "reading_router") {
      void handleFinishReadingRouter();
    } else if (expiredStep === "reading_stage2") {
      transitionToStep("reading_end", 0);
    } else if (expiredStep === "writing_bas") {
      transitionToStep("writing_email", 0);
    } else if (expiredStep === "writing_email") {
      transitionToStep("writing_ad", 0);
    } else if (expiredStep === "writing_ad") {
      transitionToStep("writing_end", 0);
    }
  }, [handleFinishReadingRouter, timeUpStep, transitionToStep]);

  const handleInterviewPhaseChange = useCallback((info: InterviewPhaseInfo) => {
    setInterviewPhaseInfo(info);
  }, []);

  const lightCenterWrap = [
    "exam-light-lock flex min-h-screen items-center justify-center",
    "bg-[var(--bg-canvas)] p-6 text-[var(--text-primary)]",
  ].join(" ");

  if (loading) {
    return (
      <div className={lightCenterWrap}>
        <div
          className={[
            "flex items-center gap-3 rounded-[3px] border border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)] px-6 py-4",
          ].join(" ")}
        >
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" aria-hidden="true" />
          <span className="text-sm font-medium">Loading…</span>
        </div>
      </div>
    );
  }

  if (loadError || !plan) {
    return (
      <div className={lightCenterWrap}>
        <div
          role="alert"
          className={[
            "max-w-md space-y-3 rounded-[3px] border border-red-300 bg-red-50 p-6",
            "text-sm text-red-900",
          ].join(" ")}
        >
          <p className="font-semibold">Unable to start mock runner</p>
          <p>{loadError ?? "Missing mock plan."}</p>
          <button
            type="button"
            onClick={() => router.push("/mock")}
            className="rounded-[3px] bg-red-700 px-4 py-2 text-xs font-semibold text-white"
          >
            Back to Mock Tests
          </button>
        </div>
      </div>
    );
  }

  const inputsLocked = timeUpStep !== null || isTransitioning;

  const skipSpeakingHeaderAction = (
    <button
      type="button"
      onClick={() => setConfirmSkipSpeakingOpen(true)}
      className={
        "flex h-8 items-center rounded-[4px] border border-white/30 bg-transparent " +
        "px-3 text-xs font-medium text-[var(--exam-header-fg)] hover:bg-white/10 sm:text-sm"
      }
    >
      Skip Speaking &amp; Finish
    </button>
  );

  const renderModals = () => (
    <>
      <ResumeModal open={resumeModalOpen} onContinue={() => setResumeModalOpen(false)} />
      <TimeUpModal open={timeUpStep !== null} onContinue={handleTimeUpContinue} />
      <ConfirmLeaveModal
        open={confirmSkipSpeakingOpen}
        title="Skip Speaking & View Results?"
        description={
          "Your Reading and Writing responses are already saved and will be scored now. " +
          "Speaking will be marked as not completed on your score report."
        }
        confirmLabel="Finish & Score Now"
        onReturn={() => setConfirmSkipSpeakingOpen(false)}
        onContinue={() => {
          setConfirmSkipSpeakingOpen(false);
          void handleCompleteMock();
        }}
      />
    </>
  );

  // 1. System Check
  if (pointer.step === "system_check") {
    const screenOk = viewportSize.w >= 1280 && viewportSize.h >= 720;
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="System Check"
          questionCounterLabel="System & Microphone Check"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("reading_intro", 0)}
          helpDirections={
            "Verify your browser support, screen size, and microphone before starting."
          }
        >
          <div className="h-full overflow-y-auto px-6 py-8">
            <div className="mx-auto max-w-2xl space-y-5 text-[var(--exam-text)]">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold">System Check</h1>
                <p className="text-sm text-[var(--exam-text-muted)]">
                  Find a quiet room and allow about an hour. Review your device status below before
                  starting the exam.
                </p>
              </div>

              <div
                className={[
                  "space-y-3 rounded-[3px] border border-[var(--exam-panel-border)]",
                  "bg-[var(--exam-subbar-bg)]/40 p-4 text-sm",
                ].join(" ")}
              >
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">Browser Audio &amp; Recording</span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                    {browserAudioReady ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>Supported</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                        <span>Recording API unavailable</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">Screen Resolution (1280×720+ recommended)</span>
                  <span
                    className={[
                      "inline-flex items-center gap-1.5 text-xs font-medium tabular-nums",
                    ].join(" ")}
                  >
                    {screenOk ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>
                          {viewportSize.w}×{viewportSize.h}
                        </span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                        <span>
                          {viewportSize.w}×{viewportSize.h} (Below 1280×720)
                        </span>
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">Microphone Permission</span>
                  <span className="text-xs font-medium capitalize">
                    {micReady === true ? "Verified" : micPermStatus}
                  </span>
                </div>
              </div>

              <div
                className={[
                  "rounded-[3px] border border-[var(--exam-panel-border)]",
                  "bg-[var(--exam-bg)] p-4",
                ].join(" ")}
              >
                <MicCheckWidget onComplete={(ok) => setMicReady(ok)} />
              </div>
            </div>
          </div>
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 2. Reading Directions
  if (pointer.step === "reading_intro") {
    const totalMins = Math.round(
      (plan.reading.routerTimeLimitS + plan.reading.stage2TimeLimitS) / 60,
    );
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Reading"
          questionCounterLabel="Reading Directions"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("reading_router", 0)}
          helpDirections="Read the Reading section directions, then select Continue to begin."
        >
          <SectionDirectionsScreen
            title="Reading Section"
            description={
              `In this section (${totalMins} minutes total), you will complete word-completion ` +
              "passages, read everyday texts, and answer questions about academic passages."
            }
            note={
              "You may move freely between questions and open Review within the active part. " +
              "Once you continue to the next part or time expires, you cannot return."
            }
          />
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 3 & 4. Reading Router & Stage 2
  if (pointer.step === "reading_router" || pointer.step === "reading_stage2") {
    const isRouter = pointer.step === "reading_router";
    const startedAtMs = pointer.moduleStartedAtMs[pointer.step] ?? Date.now();
    const durationMs =
      (isRouter ? plan.reading.routerTimeLimitS : plan.reading.stage2TimeLimitS) * 1000;

    const reviewItems: ExamShellReviewItem[] = activeReadingSlots.map((slot, idx) => ({
      index: idx,
      label: slot.reviewLabel,
      taskType: slot.taskLabel,
      answered: isReadingSlotAnswered(slot, answers.reading),
    }));

    const isLastSlot = pointer.slotIndex >= activeReadingSlots.length - 1;
    const readingUnanswered = countReadingUnanswered(activeReadingSlots, answers.reading);

    const handleReadingNext = () => {
      if (!isLastSlot) {
        setPointer((prev) => ({ ...prev, slotIndex: prev.slotIndex + 1 }));
        return;
      }
      setConfirmSubmitOpen(true);
    };

    const handleConfirmReadingLeave = () => {
      if (isRouter) {
        void handleFinishReadingRouter();
      } else {
        transitionToStep("reading_end", 0);
      }
    };

    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Reading"
          taskLabel={isTransitioning ? undefined : currentReadingSlot?.taskLabel}
          questionCounterLabel={
            isTransitioning ? "Loading…" : (currentReadingSlot?.counterLabel ?? "Reading")
          }
          startedAtMs={startedAtMs}
          durationMs={durationMs}
          onTimerExpire={() => handleTimerExpireForStep(pointer.step as TimedMockStep)}
          canGoBack={!inputsLocked && pointer.slotIndex > 0}
          canGoNext={!inputsLocked && activeReadingSlots.length > 0}
          onBack={() =>
            setPointer((prev) => ({ ...prev, slotIndex: Math.max(0, prev.slotIndex - 1) }))
          }
          onNext={handleReadingNext}
          reviewItems={isTransitioning ? undefined : reviewItems}
          onJumpToItem={(idx) => setPointer((prev) => ({ ...prev, slotIndex: idx }))}
          sectionKey={`${sessionId}:reading`}
          helpDirections={
            currentReadingSlot?.item.type === "complete_the_words"
              ? "Type the missing letters to complete each word in the passage."
              : "Read the text carefully and select the best answer for each question."
          }
        >
          {isTransitioning ? (
            <div className="flex h-full items-center justify-center p-6">
              <div
                className={[
                  "flex items-center gap-2.5 text-sm font-medium text-[var(--exam-text)]",
                ].join(" ")}
              >
                <Loader2 className="h-4 w-4 animate-spin text-[var(--exam-accent)]" />
                <span>Loading…</span>
              </div>
            </div>
          ) : (
            <div
              inert={inputsLocked}
              className={[
                "h-full min-h-0 overflow-y-auto",
                inputsLocked ? "pointer-events-none select-none opacity-75" : "",
              ].join(" ")}
            >
              {actionError ? (
                <div
                  role="alert"
                  className={[
                    "m-4 flex flex-wrap items-center justify-between gap-3 rounded-[3px]",
                    "border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900",
                  ].join(" ")}
                >
                  <span>{actionError}</span>
                  <button
                    type="button"
                    onClick={() => void handleFinishReadingRouter()}
                    className={[
                      "inline-flex items-center gap-1 rounded-[3px] bg-red-700 px-3 py-1",
                      "font-semibold text-white",
                    ].join(" ")}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry
                  </button>
                </div>
              ) : null}

              {currentReadingSlot?.item.type === "complete_the_words" ? (
                <div className="p-6">
                  <CompleteTheWordsRenderer
                    item={currentReadingSlot.item}
                    value={
                      answers.reading.completeTheWords[currentReadingSlot.item.id] ??
                      Array<string>(
                        scoreCompleteTheWords(currentReadingSlot.item, []).maxScore,
                      ).fill("")
                    }
                    onChange={(val) => {
                      const itemId = currentReadingSlot.item.id;
                      setAnswers((prev) => ({
                        ...prev,
                        reading: {
                          ...prev.reading,
                          completeTheWords: { ...prev.reading.completeTheWords, [itemId]: val },
                        },
                      }));
                    }}
                    showFeedback={false}
                  />
                </div>
              ) : null}

              {currentReadingSlot?.item.type === "daily_life" ? (
                <div className="h-full min-h-0">
                  <DailyLifeRenderer
                    item={currentReadingSlot.item}
                    answers={answers.reading.multipleChoice[currentReadingSlot.item.id] ?? {}}
                    onAnswerChange={(qId, choice) => {
                      const itemId = currentReadingSlot.item.id;
                      setAnswers((prev) => ({
                        ...prev,
                        reading: {
                          ...prev.reading,
                          multipleChoice: {
                            ...prev.reading.multipleChoice,
                            [itemId]: {
                              ...(prev.reading.multipleChoice[itemId] ?? {}),
                              [qId]: choice,
                            },
                          },
                        },
                      }));
                    }}
                    activeQuestionIndex={currentReadingSlot.questionIdx}
                    onQuestionIndexChange={(nextQIdx) => {
                      const targetIdx = activeReadingSlots.findIndex(
                        (s) =>
                          s.itemIdx === currentReadingSlot.itemIdx && s.questionIdx === nextQIdx,
                      );
                      if (targetIdx >= 0) {
                        setPointer((prev) => ({ ...prev, slotIndex: targetIdx }));
                      }
                    }}
                    showFeedback={false}
                  />
                </div>
              ) : null}

              {currentReadingSlot?.item.type === "academic_passage" ? (
                <div className="h-full min-h-0">
                  <AcademicPassageRenderer
                    item={currentReadingSlot.item}
                    answers={answers.reading.multipleChoice[currentReadingSlot.item.id] ?? {}}
                    onAnswerChange={(qId, choice) => {
                      const itemId = currentReadingSlot.item.id;
                      setAnswers((prev) => ({
                        ...prev,
                        reading: {
                          ...prev.reading,
                          multipleChoice: {
                            ...prev.reading.multipleChoice,
                            [itemId]: {
                              ...(prev.reading.multipleChoice[itemId] ?? {}),
                              [qId]: choice,
                            },
                          },
                        },
                      }));
                    }}
                    activeQuestionIndex={currentReadingSlot.questionIdx}
                    onQuestionIndexChange={(nextQIdx) => {
                      const targetIdx = activeReadingSlots.findIndex(
                        (s) =>
                          s.itemIdx === currentReadingSlot.itemIdx && s.questionIdx === nextQIdx,
                      );
                      if (targetIdx >= 0) {
                        setPointer((prev) => ({ ...prev, slotIndex: targetIdx }));
                      }
                    }}
                    showFeedback={false}
                  />
                </div>
              ) : null}
            </div>
          )}
        </ExamShell>

        <ConfirmLeaveModal
          open={confirmSubmitOpen}
          title={isRouter ? "Continue to Next Part?" : "Finish Reading Section?"}
          unansweredCount={readingUnanswered}
          onReturn={() => setConfirmSubmitOpen(false)}
          onContinue={handleConfirmReadingLeave}
        />
        {renderModals()}
      </>
    );
  }

  // 5. Reading End
  if (pointer.step === "reading_end") {
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Reading"
          questionCounterLabel="End of Reading"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("writing_intro", 0)}
        >
          <div className="h-full overflow-y-auto px-6 py-12">
            <div className="mx-auto max-w-[720px] space-y-4 text-[var(--exam-text)]">
              <h1 className="text-[24px] font-semibold">You have finished the Reading section.</h1>
              <p className="text-[15px] text-[var(--exam-text-muted)]">
                Select Continue to proceed to the Writing section.
              </p>
            </div>
          </div>
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 6. Writing Directions
  if (pointer.step === "writing_intro") {
    const basMins = Math.round(plan.writing.buildASentenceTimeLimitS / 60);
    const emailMins = Math.round(plan.writing.emailTimeLimitS / 60);
    const adMins = Math.round(plan.writing.academicDiscussionTimeLimitS / 60);
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Writing"
          questionCounterLabel="Writing Directions"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("writing_bas", 0)}
          helpDirections="Read the Writing section directions, then select Continue to begin."
        >
          <SectionDirectionsScreen
            title="Writing Section"
            description={
              `This section takes about ${basMins + emailMins + adMins} minutes and includes ` +
              `Build a Sentence (${plan.writing.buildASentenceItems.length} items, ${basMins} ` +
              `min), Write an Email (${emailMins} min), and Academic Discussion (${adMins} min).`
            }
            note={
              "Each task is timed separately. When you finish a task or time expires, you will " +
              "move to the next task and cannot return."
            }
          />
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  const basItems = plan.writing.buildASentenceItems;
  const basCount = basItems.length;

  // 7. Writing: Build a Sentence
  if (pointer.step === "writing_bas") {
    const startedAtMs = pointer.moduleStartedAtMs.writing_bas ?? Date.now();
    const durationMs = plan.writing.buildASentenceTimeLimitS * 1000;
    const isLast = pointer.slotIndex >= basCount - 1;
    let basUnanswered = 0;
    for (const item of basItems) {
      const placed = answers.writing.buildASentence[item.id] ?? [];
      if (placed.length !== item.answer.length || placed.some((c) => typeof c !== "string")) {
        basUnanswered += 1;
      }
    }

    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Writing"
          taskLabel="Build a Sentence"
          questionCounterLabel={`Question ${pointer.slotIndex + 1} of ${basCount}`}
          startedAtMs={startedAtMs}
          durationMs={durationMs}
          onTimerExpire={() => handleTimerExpireForStep("writing_bas")}
          hideBack={!EXAM_LAYOUT_CONFIG.allowBackInBas}
          canGoBack={EXAM_LAYOUT_CONFIG.allowBackInBas && pointer.slotIndex > 0 && !inputsLocked}
          canGoNext={basCount > 0 && !inputsLocked}
          onBack={() =>
            setPointer((prev) => ({ ...prev, slotIndex: Math.max(0, prev.slotIndex - 1) }))
          }
          onNext={() => {
            if (!isLast) {
              setPointer((prev) => ({ ...prev, slotIndex: prev.slotIndex + 1 }));
            } else {
              setConfirmSubmitOpen(true);
            }
          }}
          sectionKey={`${sessionId}:writing`}
          helpDirections="Arrange the word tiles to form a grammatically correct sentence."
        >
          <div
            inert={inputsLocked}
            className={[
              "h-full overflow-y-auto p-6",
              inputsLocked ? "pointer-events-none select-none opacity-75" : "",
            ].join(" ")}
          >
            {currentBasItem ? (
              <BuildASentenceRenderer
                item={currentBasItem}
                seed={pointer.slotIndex + 101}
                value={
                  answers.writing.buildASentence[currentBasItem.id] ??
                  Array<null>(currentBasItem.answer.length).fill(null)
                }
                onChange={(val) => {
                  const id = currentBasItem.id;
                  setAnswers((prev) => ({
                    ...prev,
                    writing: {
                      ...prev.writing,
                      buildASentence: { ...prev.writing.buildASentence, [id]: val },
                    },
                  }));
                }}
                showFeedback={false}
                showPaceHint={false}
              />
            ) : null}
          </div>
        </ExamShell>

        <ConfirmLeaveModal
          open={confirmSubmitOpen}
          title="Continue to Write an Email?"
          unansweredCount={basUnanswered}
          onReturn={() => setConfirmSubmitOpen(false)}
          onContinue={() => transitionToStep("writing_email", 0)}
        />
        {renderModals()}
      </>
    );
  }

  // 8. Writing: Write an Email
  if (pointer.step === "writing_email") {
    const startedAtMs = pointer.moduleStartedAtMs.writing_email ?? Date.now();
    const durationMs = plan.writing.emailTimeLimitS * 1000;
    const emailUnanswered = answers.writing.email.trim().length === 0 ? 1 : 0;

    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Writing"
          taskLabel="Write an Email"
          questionCounterLabel={`Question ${basCount + 1} of ${basCount + 2}`}
          startedAtMs={startedAtMs}
          durationMs={durationMs}
          onTimerExpire={() => handleTimerExpireForStep("writing_email")}
          hideBack={true}
          canGoBack={false}
          canGoNext={!inputsLocked}
          onNext={() => setConfirmSubmitOpen(true)}
          sectionKey={`${sessionId}:writing`}
          helpDirections={
            "Read the scenario and write a complete email addressing all bullet points."
          }
        >
          <div
            inert={inputsLocked}
            className={[
              "h-full min-h-0 overflow-y-auto",
              inputsLocked ? "pointer-events-none select-none opacity-75" : "",
            ].join(" ")}
          >
            <WriteEmailRenderer
              item={plan.writing.emailItem}
              value={answers.writing.email}
              onChange={(val) =>
                setAnswers((prev) => ({ ...prev, writing: { ...prev.writing, email: val } }))
              }
              mode="mock"
            />
          </div>
        </ExamShell>

        <ConfirmLeaveModal
          open={confirmSubmitOpen}
          title="Continue to Academic Discussion?"
          unansweredCount={emailUnanswered}
          onReturn={() => setConfirmSubmitOpen(false)}
          onContinue={() => transitionToStep("writing_ad", 0)}
        />
        {renderModals()}
      </>
    );
  }

  // 9. Writing: Academic Discussion
  if (pointer.step === "writing_ad") {
    const startedAtMs = pointer.moduleStartedAtMs.writing_ad ?? Date.now();
    const durationMs = plan.writing.academicDiscussionTimeLimitS * 1000;
    const adUnanswered = answers.writing.academicDiscussion.trim().length === 0 ? 1 : 0;

    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Writing"
          taskLabel="Academic Discussion"
          questionCounterLabel={`Question ${basCount + 2} of ${basCount + 2}`}
          startedAtMs={startedAtMs}
          durationMs={durationMs}
          onTimerExpire={() => handleTimerExpireForStep("writing_ad")}
          hideBack={true}
          canGoBack={false}
          canGoNext={!inputsLocked}
          onNext={() => setConfirmSubmitOpen(true)}
          sectionKey={`${sessionId}:writing`}
          helpDirections="Read the professor's prompt and student posts, then write your response."
        >
          <div
            inert={inputsLocked}
            className={[
              "h-full min-h-0 overflow-y-auto",
              inputsLocked ? "pointer-events-none select-none opacity-75" : "",
            ].join(" ")}
          >
            <AcademicDiscussionRenderer
              item={plan.writing.academicDiscussionItem}
              value={answers.writing.academicDiscussion}
              onChange={(val) =>
                setAnswers((prev) => ({
                  ...prev,
                  writing: { ...prev.writing, academicDiscussion: val },
                }))
              }
              mode="mock"
            />
          </div>
        </ExamShell>

        <ConfirmLeaveModal
          open={confirmSubmitOpen}
          title="Finish Writing Section?"
          unansweredCount={adUnanswered}
          onReturn={() => setConfirmSubmitOpen(false)}
          onContinue={() => transitionToStep("writing_end", 0)}
        />
        {renderModals()}
      </>
    );
  }

  // 10. Writing End
  if (pointer.step === "writing_end") {
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Writing"
          questionCounterLabel="End of Writing"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("speaking_mic_check", 0)}
          extraHeaderActions={skipSpeakingHeaderAction}
        >
          <div className="h-full overflow-y-auto px-6 py-12">
            <div className="mx-auto max-w-[720px] space-y-4 text-[var(--exam-text)]">
              <h1 className="text-[24px] font-semibold">You have finished the Writing section.</h1>
              <p className="text-[15px] text-[var(--exam-text-muted)]">
                Select Continue to proceed to the Speaking microphone check.
              </p>
            </div>
          </div>
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 11. Speaking Mic Check
  if (pointer.step === "speaking_mic_check") {
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Speaking"
          questionCounterLabel="Microphone Check"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("speaking_intro", 0)}
          extraHeaderActions={skipSpeakingHeaderAction}
          helpDirections={
            "Test your microphone and confirm recording works before the Speaking section."
          }
        >
          <div className="h-full overflow-y-auto px-6 py-8">
            <div className="mx-auto max-w-xl space-y-4 text-[var(--exam-text)]">
              <h1 className="text-[22px] font-semibold">Speaking Microphone Check</h1>
              <p className="text-sm text-[var(--exam-text-muted)]">
                Record a brief test clip to confirm your microphone is working before starting the
                Speaking section.
              </p>
              <div
                className={[
                  "rounded-[3px] border border-[var(--exam-panel-border)]",
                  "bg-[var(--exam-bg)] p-4",
                ].join(" ")}
              >
                <MicCheckWidget onComplete={(ok) => setMicReady(ok)} />
              </div>
              <p className="text-xs text-[var(--exam-text-muted)]">
                {micReady === true
                  ? "Microphone confirmed. Select Continue in the header."
                  : "Select Continue in the header when ready."}
              </p>
            </div>
          </div>
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 12. Speaking Directions
  if (pointer.step === "speaking_intro") {
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Speaking"
          questionCounterLabel="Speaking Directions"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("speaking_interview_intro", 0)}
          extraHeaderActions={skipSpeakingHeaderAction}
          helpDirections="Read the Speaking section directions, then select Continue."
        >
          <SectionDirectionsScreen
            title="Speaking Section"
            description={
              `In this section, you will answer ${interviewTotalQs} interview questions. ` +
              "Each interviewer question is spoken aloud (audio-only, matching the official " +
              `exam), followed by a tone and a ${plan.speaking.responseTimeS}-second recording ` +
              "window."
            }
            note={
              "There is no separate preparation timer. Recording begins and advances " +
              "automatically for each question."
            }
          />
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 13. Speaking Interview Scenario Intro
  if (pointer.step === "speaking_interview_intro") {
    const interviewItem = plan.speaking.interviewItem;
    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Speaking"
          taskLabel="Take an Interview"
          questionCounterLabel="Interview Scenario"
          startedAtMs={0}
          durationMs={0}
          hideTimer={true}
          hideBack={true}
          canGoBack={false}
          canGoNext={true}
          nextLabel="Continue"
          onNext={() => transitionToStep("speaking_interview", 0)}
          extraHeaderActions={skipSpeakingHeaderAction}
          helpDirections={
            "Review the interviewer scenario, then select Continue to begin Question 1."
          }
        >
          <div className="flex h-full items-center justify-center overflow-y-auto p-6 text-center">
            <div
              className={[
                "flex max-w-xl flex-col items-center gap-4 rounded-[3px] border",
                "border-[var(--exam-panel-border)] bg-[var(--exam-bg)] p-8",
              ].join(" ")}
            >
              <div
                aria-hidden="true"
                className={[
                  "flex h-24 w-24 items-center justify-center rounded-full bg-[#1F3A5F]",
                  "text-2xl font-semibold text-white",
                ].join(" ")}
              >
                {getInitials(interviewItem.interviewer.name)}
              </div>

              <div className="space-y-0.5">
                <h2 className="text-lg font-semibold text-[var(--exam-text)]">
                  {interviewItem.interviewer.name}
                </h2>
                <p
                  className={[
                    "text-xs font-medium uppercase tracking-wide",
                    "text-[var(--exam-text-muted)]",
                  ].join(" ")}
                >
                  Researcher
                </p>
              </div>

              <p className="text-[17px] leading-relaxed text-[var(--exam-text)]">
                {interviewItem.scenario}
              </p>

              <p className="text-sm text-[var(--exam-text-muted)]">
                Please answer the interviewer&apos;s questions. Select Continue to begin.
              </p>
            </div>
          </div>
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 14. Speaking Interview (auto-paced)
  if (pointer.step === "speaking_interview") {
    const isRecording = !resumeModalOpen && interviewPhaseInfo.phase === "recording";
    const activeQNum = Math.min(interviewPhaseInfo.questionIndex + 1, interviewTotalQs);
    const overrideTimerText =
      isRecording && interviewPhaseInfo.recordingLeftSec !== null
        ? formatSecondsToHms(interviewPhaseInfo.recordingLeftSec)
        : null;

    return (
      <>
        <ExamShell
          mode="mock"
          sectionLabel="Speaking"
          taskLabel="Take an Interview"
          questionCounterLabel={`Question ${activeQNum} of ${interviewTotalQs}`}
          startedAtMs={0}
          durationMs={0}
          hideTimer={!isRecording}
          overrideTimerText={overrideTimerText}
          hideBack={true}
          hideNext={true}
          canGoBack={false}
          canGoNext={false}
          onNext={() => undefined}
          extraHeaderActions={skipSpeakingHeaderAction}
          sectionKey={`${sessionId}:speaking`}
          helpDirections={
            "Listen to each interviewer question (audio-only), wait for the tone, and speak " +
            "until the response timer reaches 00:00:00. Select Skip Speaking & Finish in the " +
            "header to score completed sections immediately."
          }
        >
          <div className="h-full overflow-y-auto">
            {actionError ? (
              <div
                role="alert"
                className={[
                  "m-4 rounded-[3px] border border-red-300 bg-red-50 p-3 text-xs",
                  "text-red-900",
                ].join(" ")}
              >
                {actionError}
              </div>
            ) : null}
            {resumeModalOpen ? (
              <div className="flex h-full items-center justify-center p-6 text-center">
                <div
                  className={[
                    "max-w-md rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--exam-bg)] p-6 text-sm text-[var(--exam-text-muted)]",
                  ].join(" ")}
                >
                  Select Resume to continue the Speaking section, or Skip Speaking &amp; Finish in
                  the header.
                </div>
              </div>
            ) : (
              <InterviewRenderer
                item={plan.speaking.interviewItem}
                mode="mock"
                readingWindowConfig={readingWindowConfig}
                externalIntroHandled={true}
                audioOnlyPrompt={true}
                onPhaseChange={handleInterviewPhaseChange}
                onRecordingComplete={(qN, payload) => void handleRecordingComplete(qN, payload)}
                onSkipSpeaking={() => setConfirmSkipSpeakingOpen(true)}
              />
            )}
          </div>
        </ExamShell>
        {renderModals()}
      </>
    );
  }

  // 15. Test End
  return (
    <>
      <ExamShell
        mode="mock"
        sectionLabel="Test Complete"
        questionCounterLabel="End of Test"
        startedAtMs={0}
        durationMs={0}
        hideTimer={true}
        hideBack={true}
        hideNext={true}
        canGoBack={false}
        canGoNext={false}
        onNext={() => undefined}
      >
        <div className="flex h-full items-center justify-center overflow-y-auto p-6">
          <div
            className={[
              "w-full max-w-lg space-y-5 rounded-[3px] border",
              "border-[var(--exam-panel-border)] bg-[var(--exam-bg)] p-8",
            ].join(" ")}
          >
            <div className="flex items-start gap-3">
              {actionError ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
              ) : completeDone ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              ) : (
                <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-[var(--exam-accent)]" />
              )}
              <div className="space-y-1">
                <h1 className="text-lg font-semibold text-[var(--exam-text)]">
                  You have finished the test. Your responses are being scored.
                </h1>
                <p className="text-sm text-[var(--exam-text-muted)]">
                  {actionError
                    ? actionError
                    : completeDone
                      ? "Scoring is complete. Select View score report to review your results."
                      : "Please wait while Reading, Writing, and Speaking responses are scored…"}
                </p>
              </div>
            </div>

            {actionError ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCompleteMock()}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-[3px] bg-red-700 px-4 py-2",
                    "text-xs font-semibold text-white hover:bg-red-800",
                  ].join(" ")}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              </div>
            ) : null}

            {completeDone ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => router.push(`/mock/${sessionId}/report`)}
                  className={[
                    "rounded-[3px] bg-[var(--exam-accent)] px-4 py-2 text-sm font-semibold",
                    "text-white hover:opacity-95",
                  ].join(" ")}
                >
                  View score report
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </ExamShell>
      {renderModals()}
    </>
  );
}
