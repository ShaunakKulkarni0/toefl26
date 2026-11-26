"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Mic,
  RefreshCw,
} from "lucide-react";
import { scoreCompleteTheWords, type McqOptionKey, type MockPlan, type ReadingItem } from "@/core";
import { AcademicDiscussionRenderer } from "./renderer_academic_discussion";
import { AcademicPassageRenderer } from "./renderer_academic_passage";
import { BuildASentenceRenderer } from "./renderer_build_a_sentence";
import { CompleteTheWordsRenderer } from "./renderer_complete_the_words";
import { DailyLifeRenderer } from "./renderer_daily_life";
import { InterviewRenderer } from "./renderer_interview";
import { WriteEmailRenderer } from "./renderer_write_email";
import { ExamShell, type ExamShellReviewItem } from "./shell_exam";
import { MicCheckWidget } from "./widget_mic_check";

/** Active step inside the Mock Test Runner state machine. */
export type MockStepId =
  | "reading_intro"
  | "reading_router"
  | "reading_stage2"
  | "writing_intro"
  | "writing_bas"
  | "writing_email"
  | "writing_ad"
  | "speaking_intro"
  | "speaking_interview"
  | "completing";

/** Props for the Mock Test Runner client component. */
export interface MockRunnerProps {
  sessionId: string;
}

interface ReadingSlot {
  item: ReadingItem;
  itemIdx: number;
  questionIdx: number;
  questionId: string | null;
  label: string;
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

function buildReadingSlots(items: readonly ReadingItem[]): ReadingSlot[] {
  const slots: ReadingSlot[] = [];
  items.forEach((item, itemIdx) => {
    if (item.type === "complete_the_words") {
      slots.push({
        item,
        itemIdx,
        questionIdx: 0,
        questionId: null,
        label: `Item ${itemIdx + 1}: Complete the Words`,
        taskLabel: "Complete the Words",
      });
      return;
    }
    const taskLabel = item.type === "daily_life" ? "Read in Daily Life" : "Academic Passage";
    item.questions.forEach((q, qIdx) => {
      slots.push({
        item,
        itemIdx,
        questionIdx: qIdx,
        questionId: q.id,
        label: `Item ${itemIdx + 1} · Q${qIdx + 1}: ${taskLabel}`,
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

function restorePointer(raw: unknown, hasStage2: boolean): PersistedPointer {
  const rec = asRecord(raw);
  const stepRaw = rec?.step;
  const validSteps: readonly MockStepId[] = [
    "reading_intro",
    "reading_router",
    "reading_stage2",
    "writing_intro",
    "writing_bas",
    "writing_email",
    "writing_ad",
    "speaking_intro",
    "speaking_interview",
    "completing",
  ];
  let step: MockStepId =
    typeof stepRaw === "string" && validSteps.includes(stepRaw as MockStepId)
      ? (stepRaw as MockStepId)
      : "reading_intro";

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
  return { step, slotIndex, moduleStartedAtMs };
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

/**
 * Full-length Mock Exam Runner enforcing `.exam-light-lock`, wall-clock timers, adaptive
 * Reading routing (without leaking Stage 2 path), debounced autosave, and reload recovery.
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
    step: "reading_intro",
    slotIndex: 0,
    moduleStartedAtMs: {},
  });
  const [answers, setAnswers] = useState<PersistedAnswers>(EMPTY_ANSWERS);
  const [timingsMs, setTimingsMs] = useState<Record<string, number>>({});
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [pendingAudioUploads, setPendingAudioUploads] = useState(0);
  const [micReady, setMicReady] = useState<boolean | null>(null);

  const answersRef = useRef(answers);
  const pointerRef = useRef(pointer);
  const timingsRef = useRef(timingsMs);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeItemTrackerRef = useRef<{ itemId: string | null; enteredAtMs: number }>({
    itemId: null,
    enteredAtMs: Date.now(),
  });
  const hasLoadedRef = useRef(false);

  answersRef.current = answers;
  pointerRef.current = pointer;
  timingsRef.current = timingsMs;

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
      setSaveState("saving");
      try {
        const res = await fetch(`/api/sessions/${sessionId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          keepalive,
        });
        if (!res.ok) {
          throw new Error(`Autosave failed (${res.status}).`);
        }
        const json = asRecord(await res.json());
        setSaveState("saved");
        return json;
      } catch (err) {
        setSaveState("error");
        throw err;
      }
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
        const loadedPointer = restorePointer(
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

  // Trigger debounced autosave whenever answers or pointer change
  useEffect(() => {
    if (!hasLoadedRef.current || pointer.step === "completing") {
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
      if (hasLoadedRef.current && pointerRef.current.step !== "completing") {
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

  function transitionToStep(nextStep: MockStepId, slotIndex = 0) {
    setConfirmSubmitOpen(false);
    setActionError(null);
    setPointer((prev) => ({
      step: nextStep,
      slotIndex,
      moduleStartedAtMs: {
        ...prev.moduleStartedAtMs,
        [nextStep]: prev.moduleStartedAtMs[nextStep] ?? Date.now(),
      },
    }));
  }

  async function handleFinishReadingRouter() {
    if (isTransitioning) {
      return;
    }
    flushTimingsForActiveItem(null);
    setIsTransitioning(true);
    setActionError(null);
    setConfirmSubmitOpen(false);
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
      setActionError(
        err instanceof Error ? err.message : "Could not advance to Reading Module 2.",
      );
    } finally {
      setIsTransitioning(false);
    }
  }

  const handleCompleteMock = useCallback(async () => {
    if (isTransitioning) {
      return;
    }
    flushTimingsForActiveItem(null);
    setIsTransitioning(true);
    setActionError(null);
    setPointer((prev) => ({ ...prev, step: "completing" }));
    try {
      await persistSessionPatch({
        action: "complete",
        answers: answersRef.current,
        currentPointer: { ...pointerRef.current, step: "completing" },
        timingsMs: timingsRef.current,
      });
      router.push(`/mock/${sessionId}/report`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to complete and grade mock session.",
      );
      setIsTransitioning(false);
    }
  }, [flushTimingsForActiveItem, isTransitioning, persistSessionPatch, router, sessionId]);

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

  // Auto-complete once all 4 interview questions are captured and audio uploads finish
  const interviewTotalQs = plan?.speaking.interviewItem.questions.length ?? 4;
  useEffect(() => {
    if (
      pointer.step === "speaking_interview" &&
      pendingAudioUploads === 0 &&
      answers.speaking.completedQuestions.length >= interviewTotalQs &&
      !isTransitioning &&
      !actionError
    ) {
      void handleCompleteMock();
    }
  }, [
    actionError,
    answers.speaking.completedQuestions.length,
    handleCompleteMock,
    interviewTotalQs,
    isTransitioning,
    pendingAudioUploads,
    pointer.step,
  ]);

  const lightCenterWrap = [
    "exam-light-lock flex min-h-screen items-center justify-center",
    "bg-[var(--bg-canvas)] p-6 text-[var(--text-primary)]",
  ].join(" ");

  if (loading) {
    return (
      <div className={lightCenterWrap}>
        <div
          className={[
            "flex items-center gap-3 rounded-xl border border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)] px-6 py-4 shadow-sm",
          ].join(" ")}
        >
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" aria-hidden="true" />
          <span className="text-sm font-medium">Loading mock exam session...</span>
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
            "max-w-md space-y-3 rounded-xl border border-red-300 bg-red-50 p-6",
            "text-sm text-red-900",
          ].join(" ")}
        >
          <p className="font-semibold">Unable to start mock runner</p>
          <p>{loadError ?? "Missing mock plan."}</p>
          <button
            type="button"
            onClick={() => router.push("/mock")}
            className={[
              "rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white",
              "hover:bg-red-800",
            ].join(" ")}
          >
            Back to Mock Tests
          </button>
        </div>
      </div>
    );
  }

  if (pointer.step === "reading_intro") {
    const mins = Math.round((plan.reading.routerTimeLimitS + plan.reading.stage2TimeLimitS) / 60);
    return (
      <MockIntroCard
        sectionLabel="Section 1 of 3 · Reading"
        title="Reading Section"
        durationLabel={`~${mins} minutes across 2 adaptive modules`}
        bullets={[
          "Module 1 and Module 2 each include Complete the Words, Read in Daily Life, and " +
            "Academic Passage tasks.",
          "You may move freely between questions and open the Review modal within the active " +
            "module.",
          "Once you submit Module 1 (or time expires), you cannot return to Module 1 questions.",
        ]}
        ctaLabel="Begin Reading Module 1"
        onContinue={() => transitionToStep("reading_router", 0)}
      />
    );
  }

  if (pointer.step === "writing_intro") {
    const basMins = Math.round(plan.writing.buildASentenceTimeLimitS / 60);
    const emailMins = Math.round(plan.writing.emailTimeLimitS / 60);
    const adMins = Math.round(plan.writing.academicDiscussionTimeLimitS / 60);
    return (
      <MockIntroCard
        sectionLabel="Section 2 of 3 · Writing"
        title="Writing Section"
        durationLabel={`~${basMins + emailMins + adMins} minutes across 3 timed tasks`}
        bullets={[
          `Task 1: Build a Sentence (${plan.writing.buildASentenceItems.length} items sharing ` +
            `${basMins} min).`,
          `Task 2: Write an Email (${emailMins} min).`,
          `Task 3: Academic Discussion (${adMins} min).`,
          "Each task auto-advances when its timer reaches 00:00. You cannot return to prior " +
            "tasks.",
        ]}
        ctaLabel="Begin Writing Section"
        onContinue={() => transitionToStep("writing_bas", 0)}
      />
    );
  }

  if (pointer.step === "speaking_intro") {
    return (
      <div
        className={[
          "exam-light-lock min-h-screen bg-[var(--bg-canvas)] px-4 py-10",
          "text-[var(--text-primary)]",
        ].join(" ")}
      >
        <div
          className={[
            "mx-auto max-w-2xl space-y-6 rounded-xl border border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)] p-8 shadow-sm",
          ].join(" ")}
        >
          <div>
            <span
              className={[
                "rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold uppercase",
                "tracking-wide text-white",
              ].join(" ")}
            >
              Section 3 of 3 · Speaking
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">
              Speaking — Take an Interview
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              4 auto-paced interview questions · {plan.speaking.responseTimeS}s response time per
              question · No prep timer
            </p>
          </div>

          <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--text-secondary)]">
            <li>Each question prompt displays automatically, then recording starts right away.</li>
            <li>Verify your microphone below before starting the interview.</li>
          </ul>

          <MicCheckWidget onComplete={(ok) => setMicReady(ok)} />

          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="text-xs text-[var(--text-secondary)]">
              {micReady === true
                ? "Microphone confirmed."
                : micReady === false
                  ? "Transcript fallback selected."
                  : "Optional: test microphone above before continuing."}
            </span>
            <button
              type="button"
              onClick={() => transitionToStep("speaking_interview", 0)}
              className={[
                "inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2.5",
                "text-sm font-semibold text-white hover:opacity-95",
              ].join(" ")}
            >
              <span>Begin Speaking Interview</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (pointer.step === "completing") {
    return (
      <div className={lightCenterWrap}>
        <div
          className={[
            "w-full max-w-lg space-y-5 rounded-xl border border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)] p-8 shadow-sm",
          ].join(" ")}
        >
          <div className="flex items-center gap-3">
            {actionError ? (
              <AlertTriangle className="h-6 w-6 text-red-600" aria-hidden="true" />
            ) : (
              <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" aria-hidden="true" />
            )}
            <div>
              <h1 className="text-xl font-bold">
                {actionError ? "Grading Interrupted" : "Scoring Your Mock Test"}
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Please keep this tab open while Reading, Writing, and Speaking are scored.
              </p>
            </div>
          </div>

          <ul
            className={[
              "space-y-2 rounded-lg border border-[var(--border-subtle)]",
              "bg-[var(--bg-canvas)] p-4 text-xs",
            ].join(" ")}
          >
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>Reading objective items & adaptive path</span>
            </li>
            <li className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Writing (Build a Sentence, Write an Email, Academic Discussion)</span>
            </li>
            <li className="flex items-center gap-2">
              <Mic className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Speaking Interview transcription & rubric grading</span>
            </li>
          </ul>

          {actionError && (
            <div
              role="alert"
              className={[
                "space-y-3 rounded-lg border border-red-300 bg-red-50 p-4",
                "text-xs text-red-900",
              ].join(" ")}
            >
              <p>{actionError}</p>
              <button
                type="button"
                onClick={() => void handleCompleteMock()}
                className={[
                  "inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2",
                  "font-semibold text-white hover:bg-red-800",
                ].join(" ")}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Grading
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (pointer.step === "speaking_interview") {
    const recordedCount = answers.speaking.completedQuestions.length;
    return (
      <div
        className={[
          "exam-light-lock min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]",
        ].join(" ")}
      >
        <header
          className={[
            "sticky top-0 z-30 border-b border-[var(--border-subtle)]",
            "bg-[var(--bg-surface)] px-4 py-3",
          ].join(" ")}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={[
                  "rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold",
                  "uppercase tracking-wide text-white",
                ].join(" ")}
              >
                Speaking
              </span>
              <span className="text-sm font-semibold">Take an Interview</span>
              <span
                className={[
                  "rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  "px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]",
                ].join(" ")}
              >
                {Math.min(recordedCount + 1, interviewTotalQs)} of {interviewTotalQs} · Auto-paced
              </span>
            </div>
            <span className="text-xs text-[var(--text-secondary)]">
              {pendingAudioUploads > 0
                ? "Uploading audio..."
                : `${recordedCount}/${interviewTotalQs} recorded`}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
          <div
            className={[
              "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "p-6 shadow-sm",
            ].join(" ")}
          >
            <InterviewRenderer
              item={plan.speaking.interviewItem}
              mode="mock"
              readingWindowConfig={readingWindowConfig}
              onRecordingComplete={(qN, payload) => void handleRecordingComplete(qN, payload)}
            />
          </div>

          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 p-4 text-xs text-red-900"
            >
              {actionError}
            </div>
          )}

          {recordedCount >= interviewTotalQs && pendingAudioUploads === 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isTransitioning}
                onClick={() => void handleCompleteMock()}
                className={[
                  "inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2.5",
                  "text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50",
                ].join(" ")}
              >
                <span>Complete & Score Mock</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  if (pointer.step === "reading_router" || pointer.step === "reading_stage2") {
    const isRouter = pointer.step === "reading_router";
    const moduleLabel = isRouter ? "Module 1" : "Module 2";
    const startedAtMs = pointer.moduleStartedAtMs[pointer.step] ?? Date.now();
    const durationMs =
      (isRouter ? plan.reading.routerTimeLimitS : plan.reading.stage2TimeLimitS) * 1000;

    const reviewItems: ExamShellReviewItem[] = activeReadingSlots.map((slot, idx) => ({
      index: idx,
      label: slot.label,
      answered: isReadingSlotAnswered(slot, answers.reading),
    }));

    const isLastSlot = pointer.slotIndex >= activeReadingSlots.length - 1;
    const handleExpireOrSubmit = () => {
      if (isRouter) {
        void handleFinishReadingRouter();
      } else {
        transitionToStep("writing_intro", 0);
      }
    };

    const handleNext = () => {
      if (!isLastSlot) {
        setPointer((prev) => ({ ...prev, slotIndex: prev.slotIndex + 1 }));
        return;
      }
      setConfirmSubmitOpen(true);
    };

    const totalSlots = Math.max(1, activeReadingSlots.length);

    return (
      <ExamShell
        mode="mock"
        sectionLabel="Reading"
        taskLabel={`${moduleLabel} · ${currentReadingSlot?.taskLabel ?? ""}`}
        questionCounterLabel={`Question ${pointer.slotIndex + 1} of ${totalSlots}`}
        startedAtMs={startedAtMs}
        durationMs={durationMs}
        onTimerExpire={handleExpireOrSubmit}
        canGoBack={pointer.slotIndex > 0 && !isTransitioning}
        canGoNext={!isTransitioning && activeReadingSlots.length > 0}
        nextLabel={isLastSlot ? `Finish ${moduleLabel}` : "Next"}
        onBack={() =>
          setPointer((prev) => ({ ...prev, slotIndex: Math.max(0, prev.slotIndex - 1) }))
        }
        onNext={handleNext}
        reviewItems={reviewItems}
        onJumpToItem={(idx) => setPointer((prev) => ({ ...prev, slotIndex: idx }))}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>{plan.title}</span>
            <span aria-live="polite">
              {saveState === "saving"
                ? "Saving..."
                : saveState === "error"
                  ? "Autosave issue — retrying on next change"
                  : saveState === "saved"
                    ? "Progress autosaved"
                    : ""}
            </span>
          </div>

          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900"
            >
              {actionError}
            </div>
          )}

          {currentReadingSlot && (
            <div
              className={[
                "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
                "p-6 shadow-sm",
              ].join(" ")}
            >
              {currentReadingSlot.item.type === "complete_the_words" && (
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
              )}

              {currentReadingSlot.item.type === "daily_life" && (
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
              )}

              {currentReadingSlot.item.type === "academic_passage" && (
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
              )}
            </div>
          )}

          {confirmSubmitOpen && (
            <ConfirmAdvanceDialog
              title={`Submit Reading ${moduleLabel}?`}
              message={
                isRouter
                  ? "Once you submit Module 1, you cannot return to these questions."
                  : "Once you finish Module 2, you will proceed to the Writing section."
              }
              busy={isTransitioning}
              onCancel={() => setConfirmSubmitOpen(false)}
              onConfirm={handleExpireOrSubmit}
            />
          )}
        </div>
      </ExamShell>
    );
  }

  if (pointer.step === "writing_bas") {
    const basItems = plan.writing.buildASentenceItems;
    const startedAtMs = pointer.moduleStartedAtMs.writing_bas ?? Date.now();
    const durationMs = plan.writing.buildASentenceTimeLimitS * 1000;
    const isLast = pointer.slotIndex >= basItems.length - 1;
    const reviewItems: ExamShellReviewItem[] = basItems.map((item, idx) => {
      const placed = answers.writing.buildASentence[item.id] ?? [];
      const answered =
        placed.length === item.answer.length && placed.every((c) => typeof c === "string");
      return {
        index: idx,
        label: `Sentence ${idx + 1}`,
        answered,
      };
    });

    return (
      <ExamShell
        mode="mock"
        sectionLabel="Writing"
        taskLabel="Build a Sentence"
        questionCounterLabel={`Item ${pointer.slotIndex + 1} of ${basItems.length}`}
        startedAtMs={startedAtMs}
        durationMs={durationMs}
        onTimerExpire={() => transitionToStep("writing_email", 0)}
        canGoBack={pointer.slotIndex > 0}
        canGoNext={basItems.length > 0}
        nextLabel={isLast ? "Submit Task 1" : "Next"}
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
        reviewItems={reviewItems}
        onJumpToItem={(idx) => setPointer((prev) => ({ ...prev, slotIndex: idx }))}
      >
        <div className="space-y-4">
          {currentBasItem && (
            <div
              className={[
                "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
                "p-6 shadow-sm",
              ].join(" ")}
            >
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
            </div>
          )}

          {confirmSubmitOpen && (
            <ConfirmAdvanceDialog
              title="Submit Build a Sentence?"
              message="You will move to Write an Email and cannot return to Build a Sentence."
              busy={false}
              onCancel={() => setConfirmSubmitOpen(false)}
              onConfirm={() => transitionToStep("writing_email", 0)}
            />
          )}
        </div>
      </ExamShell>
    );
  }

  if (pointer.step === "writing_email") {
    const startedAtMs = pointer.moduleStartedAtMs.writing_email ?? Date.now();
    const durationMs = plan.writing.emailTimeLimitS * 1000;
    return (
      <ExamShell
        mode="mock"
        sectionLabel="Writing"
        taskLabel="Write an Email"
        questionCounterLabel="Task 2 of 3"
        startedAtMs={startedAtMs}
        durationMs={durationMs}
        onTimerExpire={() => transitionToStep("writing_ad", 0)}
        canGoBack={false}
        canGoNext={true}
        nextLabel="Submit Email"
        onNext={() => setConfirmSubmitOpen(true)}
      >
        <div className="space-y-4">
          <div
            className={[
              "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
              "p-6 shadow-sm",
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
          {confirmSubmitOpen && (
            <ConfirmAdvanceDialog
              title="Submit Email?"
              message="You will move to Academic Discussion and cannot return to this task."
              busy={false}
              onCancel={() => setConfirmSubmitOpen(false)}
              onConfirm={() => transitionToStep("writing_ad", 0)}
            />
          )}
        </div>
      </ExamShell>
    );
  }

  const adStartedAtMs = pointer.moduleStartedAtMs.writing_ad ?? Date.now();
  const adDurationMs = plan.writing.academicDiscussionTimeLimitS * 1000;
  return (
    <ExamShell
      mode="mock"
      sectionLabel="Writing"
      taskLabel="Academic Discussion"
      questionCounterLabel="Task 3 of 3"
      startedAtMs={adStartedAtMs}
      durationMs={adDurationMs}
      onTimerExpire={() => transitionToStep("speaking_intro", 0)}
      canGoBack={false}
      canGoNext={true}
      nextLabel="Submit Writing"
      onNext={() => setConfirmSubmitOpen(true)}
    >
      <div className="space-y-4">
        <div
          className={[
            "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
            "p-6 shadow-sm",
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
        {confirmSubmitOpen && (
          <ConfirmAdvanceDialog
            title="Finish Writing Section?"
            message="You will move to the Speaking section and cannot return to Writing."
            busy={false}
            onCancel={() => setConfirmSubmitOpen(false)}
            onConfirm={() => transitionToStep("speaking_intro", 0)}
          />
        )}
      </div>
    </ExamShell>
  );
}

interface MockIntroCardProps {
  sectionLabel: string;
  title: string;
  durationLabel: string;
  bullets: readonly string[];
  ctaLabel: string;
  onContinue: () => void;
}

function MockIntroCard({
  sectionLabel,
  title,
  durationLabel,
  bullets,
  ctaLabel,
  onContinue,
}: MockIntroCardProps) {
  return (
    <div
      className={[
        "exam-light-lock min-h-screen bg-[var(--bg-canvas)] px-4 py-12",
        "text-[var(--text-primary)]",
      ].join(" ")}
    >
      <div
        className={[
          "mx-auto max-w-2xl space-y-6 rounded-xl border border-[var(--border-subtle)]",
          "bg-[var(--bg-surface)] p-8 shadow-sm",
        ].join(" ")}
      >
        <div>
          <span
            className={[
              "rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold uppercase",
              "tracking-wide text-white",
            ].join(" ")}
          >
            {sectionLabel}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm font-medium text-[var(--text-secondary)]">{durationLabel}</p>
        </div>

        <ul className="list-disc space-y-2 pl-5 text-sm text-[var(--text-secondary)]">
          {bullets.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ul>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onContinue}
            className={[
              "inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2.5",
              "text-sm font-semibold text-white hover:opacity-95",
            ].join(" ")}
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmAdvanceDialogProps {
  title: string;
  message: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function ConfirmAdvanceDialog({
  title,
  message,
  busy,
  onCancel,
  onConfirm,
}: ConfirmAdvanceDialogProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mock-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div
        className={[
          "w-full max-w-md space-y-4 rounded-xl border border-[var(--border-subtle)]",
          "bg-[var(--bg-surface)] p-6 shadow-xl",
        ].join(" ")}
      >
        <h2 id="mock-confirm-title" className="text-base font-semibold text-[var(--text-primary)]">
          {title}
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={[
              "rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs",
              "font-semibold text-[var(--text-primary)] hover:bg-slate-100",
            ].join(" ")}
          >
            Return
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={[
              "rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white",
              "hover:opacity-95 disabled:opacity-50",
            ].join(" ")}
          >
            {busy ? "Submitting..." : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
