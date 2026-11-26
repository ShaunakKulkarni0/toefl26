import crypto from "node:crypto";
import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import type {
  ReadingPath,
  ResponseOrigin,
  SessionMode,
  SessionStatus,
} from "../../core/schemas/schema_session";
import { getDb, type AppDatabase } from "./db_client";
import {
  audio,
  grades,
  itemReports,
  responses,
  reviewQueue,
  sessions,
  settings,
  type AudioRow,
  type GradeRow,
  type ItemReportRow,
  type ResponseRow,
  type ReviewQueueRow,
  type SessionRow,
  type SettingRow,
} from "./db_schema";

const APP_SETTINGS_KEY = "app";
const DAY_MS = 24 * 60 * 60 * 1000;

/** Persisted user application settings. */
export interface AppSettings {
  testDate: string | null;
  dailyCapMin: number;
  theme: "light" | "dark";
  interviewReadingWindow: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
  graderDoubleCheck: boolean;
}

/** Default settings applied when no persisted values exist. */
export const DEFAULT_SETTINGS: AppSettings = {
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

export interface CreateSessionInput {
  id?: string;
  mode: SessionMode;
  mockId?: string | null;
  seed?: number | null;
  blueprintSnapshotJson: string;
  resolvedMockJson?: string | null;
  relaxedConstraintsJson?: string | null;
  startedAt?: number;
  endedAt?: number | null;
  status?: SessionStatus;
  currentPointerJson?: string | null;
  readingPath?: ReadingPath | null;
  moduleTimingsJson?: string | null;
}

export interface UpdateSessionPatch {
  endedAt?: number | null;
  status?: SessionStatus;
  currentPointerJson?: string | null;
  readingPath?: ReadingPath | null;
  moduleTimingsJson?: string | null;
  resolvedMockJson?: string | null;
  relaxedConstraintsJson?: string | null;
}

export interface UpsertResponseInput {
  id?: string;
  sessionId: string;
  itemId: string;
  itemVersion: number;
  contentHash: string;
  taskType: string;
  questionId?: string | null;
  answerJson: string;
  correct?: boolean | null;
  timeMs: number;
  changes: number;
  origin?: ResponseOrigin;
  createdAt?: number;
}

export interface CreateGradeInput {
  id?: string;
  responseId: string;
  cacheKey: string;
  status: string;
  rubricScore?: number | null;
  resultJson?: string | null;
  model: string;
  promptVersion: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  rawResponse?: string | null;
  errorMessage?: string | null;
  createdAt?: number;
}

export interface UpdateGradePatch {
  status?: string;
  rubricScore?: number | null;
  resultJson?: string | null;
  model?: string;
  promptVersion?: string;
  latencyMs?: number;
  tokensIn?: number;
  tokensOut?: number;
  rawResponse?: string | null;
  errorMessage?: string | null;
}

export interface SaveAudioInput {
  id?: string;
  responseId: string;
  path: string;
  mime: string;
  durationMs: number;
  rmsStatsJson: string;
  createdAt?: number;
}

export interface UpsertReviewItemInput {
  itemId: string;
  taskType: string;
  dueAt: number;
  intervalDays: number;
  streak: number;
  lastReviewedAt?: number | null;
}

export interface TokenUsageTotals {
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
  count: number;
}

export interface ExportDataPayload {
  version: number;
  exportedAt: number;
  settings: SettingRow[];
  sessions: SessionRow[];
  responses: ResponseRow[];
  grades: GradeRow[];
  audio: AudioRow[];
  reviewQueue: ReviewQueueRow[];
  itemReports: ItemReportRow[];
}

function mergeSettings(raw: Partial<AppSettings> | null): AppSettings {
  if (!raw) {
    return {
      ...DEFAULT_SETTINGS,
      interviewReadingWindow: { ...DEFAULT_SETTINGS.interviewReadingWindow },
    };
  }
  return {
    testDate: raw.testDate !== undefined ? raw.testDate : DEFAULT_SETTINGS.testDate,
    dailyCapMin: raw.dailyCapMin ?? DEFAULT_SETTINGS.dailyCapMin,
    theme: raw.theme ?? DEFAULT_SETTINGS.theme,
    interviewReadingWindow: {
      ...DEFAULT_SETTINGS.interviewReadingWindow,
      ...(raw.interviewReadingWindow ?? {}),
    },
    graderDoubleCheck: raw.graderDoubleCheck ?? DEFAULT_SETTINGS.graderDoubleCheck,
  };
}

/** Creates a typed persistence repository bound to the provided Drizzle database. */
export function createRepository(db: AppDatabase) {
  function getSettings(): AppSettings {
    const row = db.select().from(settings).where(eq(settings.key, APP_SETTINGS_KEY)).get();
    if (!row) {
      return mergeSettings(null);
    }
    try {
      const parsed = JSON.parse(row.valueJson) as Partial<AppSettings>;
      return mergeSettings(parsed);
    } catch {
      return mergeSettings(null);
    }
  }

  function updateSettings(partial: Partial<AppSettings>): AppSettings {
    const current = getSettings();
    const next: AppSettings = {
      ...current,
      ...partial,
      interviewReadingWindow: {
        ...current.interviewReadingWindow,
        ...(partial.interviewReadingWindow ?? {}),
      },
    };
    const now = Date.now();
    const valueJson = JSON.stringify(next);
    db.insert(settings)
      .values({ key: APP_SETTINGS_KEY, valueJson, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { valueJson, updatedAt: now },
      })
      .run();
    return next;
  }

  function createSession(input: CreateSessionInput): SessionRow {
    const row: typeof sessions.$inferInsert = {
      id: input.id ?? crypto.randomUUID(),
      mode: input.mode,
      mockId: input.mockId ?? null,
      seed: input.seed ?? null,
      blueprintSnapshotJson: input.blueprintSnapshotJson,
      resolvedMockJson: input.resolvedMockJson ?? null,
      relaxedConstraintsJson: input.relaxedConstraintsJson ?? null,
      startedAt: input.startedAt ?? Date.now(),
      endedAt: input.endedAt ?? null,
      status: input.status ?? "in_progress",
      currentPointerJson: input.currentPointerJson ?? null,
      readingPath: input.readingPath ?? null,
      moduleTimingsJson: input.moduleTimingsJson ?? null,
    };
    return db.insert(sessions).values(row).returning().get();
  }

  function getSession(id: string): SessionRow | null {
    return db.select().from(sessions).where(eq(sessions.id, id)).get() ?? null;
  }

  function listSessions(mode?: SessionMode): SessionRow[] {
    if (mode) {
      return db
        .select()
        .from(sessions)
        .where(eq(sessions.mode, mode))
        .orderBy(desc(sessions.startedAt))
        .all();
    }
    return db.select().from(sessions).orderBy(desc(sessions.startedAt)).all();
  }

  function updateSession(id: string, patch: UpdateSessionPatch): SessionRow | null {
    const updated = db.update(sessions).set(patch).where(eq(sessions.id, id)).returning().get();
    return updated ?? null;
  }

  function upsertResponse(input: UpsertResponseInput): ResponseRow {
    const qId = input.questionId ?? null;
    const matchCond =
      qId === null
        ? and(
            eq(responses.sessionId, input.sessionId),
            eq(responses.itemId, input.itemId),
            isNull(responses.questionId),
          )
        : and(
            eq(responses.sessionId, input.sessionId),
            eq(responses.itemId, input.itemId),
            eq(responses.questionId, qId),
          );

    const existing = db.select().from(responses).where(matchCond).get();
    if (existing) {
      return db
        .update(responses)
        .set({
          itemVersion: input.itemVersion,
          contentHash: input.contentHash,
          taskType: input.taskType,
          answerJson: input.answerJson,
          correct: input.correct ?? null,
          timeMs: input.timeMs,
          changes: input.changes,
          origin: input.origin ?? existing.origin,
        })
        .where(eq(responses.id, existing.id))
        .returning()
        .get();
    }

    const row: typeof responses.$inferInsert = {
      id: input.id ?? crypto.randomUUID(),
      sessionId: input.sessionId,
      itemId: input.itemId,
      itemVersion: input.itemVersion,
      contentHash: input.contentHash,
      taskType: input.taskType,
      questionId: qId,
      answerJson: input.answerJson,
      correct: input.correct ?? null,
      timeMs: input.timeMs,
      changes: input.changes,
      origin: input.origin ?? "app",
      createdAt: input.createdAt ?? Date.now(),
    };
    return db.insert(responses).values(row).returning().get();
  }

  function listResponsesBySession(sessionId: string): ResponseRow[] {
    return db
      .select()
      .from(responses)
      .where(eq(responses.sessionId, sessionId))
      .orderBy(asc(responses.createdAt))
      .all();
  }

  function listAllResponses(): ResponseRow[] {
    return db.select().from(responses).orderBy(asc(responses.createdAt)).all();
  }

  function getRecentlySeenItemIds(withinDays: number, nowMs = Date.now()): string[] {
    const cutoff = nowMs - withinDays * DAY_MS;
    const rows = db
      .selectDistinct({ itemId: responses.itemId })
      .from(responses)
      .where(gte(responses.createdAt, cutoff))
      .all();
    return rows.map((r) => r.itemId);
  }

  function createGrade(input: CreateGradeInput): GradeRow {
    const row: typeof grades.$inferInsert = {
      id: input.id ?? crypto.randomUUID(),
      responseId: input.responseId,
      cacheKey: input.cacheKey,
      status: input.status,
      rubricScore: input.rubricScore ?? null,
      resultJson: input.resultJson ?? null,
      model: input.model,
      promptVersion: input.promptVersion,
      latencyMs: input.latencyMs,
      tokensIn: input.tokensIn,
      tokensOut: input.tokensOut,
      rawResponse: input.rawResponse ?? null,
      errorMessage: input.errorMessage ?? null,
      createdAt: input.createdAt ?? Date.now(),
    };
    return db.insert(grades).values(row).returning().get();
  }

  function updateGrade(id: string, patch: UpdateGradePatch): GradeRow | null {
    const updated = db.update(grades).set(patch).where(eq(grades.id, id)).returning().get();
    return updated ?? null;
  }

  function getGrade(id: string): GradeRow | null {
    return db.select().from(grades).where(eq(grades.id, id)).get() ?? null;
  }

  function getGradeByCacheKey(cacheKey: string): GradeRow | null {
    return (
      db
        .select()
        .from(grades)
        .where(eq(grades.cacheKey, cacheKey))
        .orderBy(desc(grades.createdAt))
        .get() ?? null
    );
  }

  function listGradesBySession(sessionId: string): GradeRow[] {
    const rows = db
      .select({ grade: grades })
      .from(grades)
      .innerJoin(responses, eq(grades.responseId, responses.id))
      .where(eq(responses.sessionId, sessionId))
      .orderBy(asc(grades.createdAt))
      .all();
    return rows.map((r) => r.grade);
  }

  function listAllGrades(): GradeRow[] {
    return db.select().from(grades).orderBy(asc(grades.createdAt)).all();
  }

  function getTokenUsageTotals(): TokenUsageTotals {
    const row = db
      .select({
        tokensIn: sql<number>`COALESCE(SUM(${grades.tokensIn}), 0)`,
        tokensOut: sql<number>`COALESCE(SUM(${grades.tokensOut}), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(grades)
      .get();
    const tokensIn = Number(row?.tokensIn ?? 0);
    const tokensOut = Number(row?.tokensOut ?? 0);
    return {
      tokensIn,
      tokensOut,
      totalTokens: tokensIn + tokensOut,
      count: Number(row?.count ?? 0),
    };
  }

  function saveAudioRecord(input: SaveAudioInput): AudioRow {
    const row: typeof audio.$inferInsert = {
      id: input.id ?? crypto.randomUUID(),
      responseId: input.responseId,
      path: input.path,
      mime: input.mime,
      durationMs: input.durationMs,
      rmsStatsJson: input.rmsStatsJson,
      createdAt: input.createdAt ?? Date.now(),
    };
    return db.insert(audio).values(row).returning().get();
  }

  function getAudioRecord(id: string): AudioRow | null {
    return db.select().from(audio).where(eq(audio.id, id)).get() ?? null;
  }

  function listAudioBySession(sessionId: string): AudioRow[] {
    const rows = db
      .select({ record: audio })
      .from(audio)
      .innerJoin(responses, eq(audio.responseId, responses.id))
      .where(eq(responses.sessionId, sessionId))
      .orderBy(asc(audio.createdAt))
      .all();
    return rows.map((r) => r.record);
  }

  function upsertReviewItem(input: UpsertReviewItemInput): ReviewQueueRow {
    const row: typeof reviewQueue.$inferInsert = {
      itemId: input.itemId,
      taskType: input.taskType,
      dueAt: input.dueAt,
      intervalDays: input.intervalDays,
      streak: input.streak,
      lastReviewedAt: input.lastReviewedAt ?? null,
    };
    return db
      .insert(reviewQueue)
      .values(row)
      .onConflictDoUpdate({
        target: reviewQueue.itemId,
        set: {
          taskType: row.taskType,
          dueAt: row.dueAt,
          intervalDays: row.intervalDays,
          streak: row.streak,
          lastReviewedAt: row.lastReviewedAt,
        },
      })
      .returning()
      .get();
  }

  function listDueReviewItems(nowMs = Date.now()): ReviewQueueRow[] {
    return db
      .select()
      .from(reviewQueue)
      .where(lte(reviewQueue.dueAt, nowMs))
      .orderBy(asc(reviewQueue.dueAt))
      .all();
  }

  function listAllReviewItems(): ReviewQueueRow[] {
    return db.select().from(reviewQueue).orderBy(asc(reviewQueue.dueAt)).all();
  }

  function removeReviewItem(itemId: string): boolean {
    const result = db.delete(reviewQueue).where(eq(reviewQueue.itemId, itemId)).run();
    return result.changes > 0;
  }

  function createItemReport(itemId: string, note: string): ItemReportRow {
    return db
      .insert(itemReports)
      .values({
        id: crypto.randomUUID(),
        itemId,
        note,
        createdAt: Date.now(),
      })
      .returning()
      .get();
  }

  function listItemReports(): ItemReportRow[] {
    return db.select().from(itemReports).orderBy(desc(itemReports.createdAt)).all();
  }

  function exportAllData(): ExportDataPayload {
    return {
      version: 1,
      exportedAt: Date.now(),
      settings: db.select().from(settings).all(),
      sessions: db.select().from(sessions).all(),
      responses: db.select().from(responses).all(),
      grades: db.select().from(grades).all(),
      audio: db.select().from(audio).all(),
      reviewQueue: db.select().from(reviewQueue).all(),
      itemReports: db.select().from(itemReports).all(),
    };
  }

  function deleteAllData(): void {
    db.transaction((tx) => {
      tx.delete(audio).run();
      tx.delete(grades).run();
      tx.delete(responses).run();
      tx.delete(sessions).run();
      tx.delete(reviewQueue).run();
      tx.delete(itemReports).run();
      tx.delete(settings).run();
    });
  }

  function importAllData(payload: ExportDataPayload): void {
    db.transaction((tx) => {
      tx.delete(audio).run();
      tx.delete(grades).run();
      tx.delete(responses).run();
      tx.delete(sessions).run();
      tx.delete(reviewQueue).run();
      tx.delete(itemReports).run();
      tx.delete(settings).run();

      if (payload.settings.length > 0) {
        tx.insert(settings).values(payload.settings).run();
      }
      if (payload.sessions.length > 0) {
        tx.insert(sessions).values(payload.sessions).run();
      }
      if (payload.responses.length > 0) {
        tx.insert(responses).values(payload.responses).run();
      }
      if (payload.grades.length > 0) {
        tx.insert(grades).values(payload.grades).run();
      }
      if (payload.audio.length > 0) {
        tx.insert(audio).values(payload.audio).run();
      }
      if (payload.reviewQueue.length > 0) {
        tx.insert(reviewQueue).values(payload.reviewQueue).run();
      }
      if (payload.itemReports.length > 0) {
        tx.insert(itemReports).values(payload.itemReports).run();
      }
    });
  }

  return {
    getSettings,
    updateSettings,
    createSession,
    getSession,
    listSessions,
    updateSession,
    upsertResponse,
    listResponsesBySession,
    listAllResponses,
    getRecentlySeenItemIds,
    createGrade,
    updateGrade,
    getGrade,
    getGradeByCacheKey,
    listGradesBySession,
    listAllGrades,
    getTokenUsageTotals,
    saveAudioRecord,
    getAudioRecord,
    listAudioBySession,
    upsertReviewItem,
    listDueReviewItems,
    listAllReviewItems,
    removeReviewItem,
    createItemReport,
    listItemReports,
    exportAllData,
    importAllData,
    deleteAllData,
  };
}

export type Repository = ReturnType<typeof createRepository>;

/** Returns a repository backed by the singleton SQLite database. */
export function getRepository(): Repository {
  return createRepository(getDb().db);
}
