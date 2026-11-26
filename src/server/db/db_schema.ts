import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Key-value store for persisted application settings. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** Practice or mock exam session metadata and adaptive state. */
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  mode: text("mode").notNull(),
  mockId: text("mock_id"),
  seed: integer("seed"),
  blueprintSnapshotJson: text("blueprint_snapshot_json").notNull(),
  resolvedMockJson: text("resolved_mock_json"),
  relaxedConstraintsJson: text("relaxed_constraints_json"),
  startedAt: integer("started_at").notNull(),
  endedAt: integer("ended_at"),
  status: text("status").notNull(),
  currentPointerJson: text("current_pointer_json"),
  readingPath: text("reading_path"),
  moduleTimingsJson: text("module_timings_json"),
});

/** Learner responses recorded for session items and questions. */
export const responses = sqliteTable("responses", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull(),
  itemVersion: integer("item_version").notNull(),
  contentHash: text("content_hash").notNull(),
  taskType: text("task_type").notNull(),
  questionId: text("question_id"),
  answerJson: text("answer_json").notNull(),
  correct: integer("correct", { mode: "boolean" }),
  timeMs: integer("time_ms").notNull(),
  changes: integer("changes").notNull(),
  origin: text("origin").notNull().default("app"),
  createdAt: integer("created_at").notNull(),
});

/** LLM grading outputs and token usage records linked to responses. */
export const grades = sqliteTable("grades", {
  id: text("id").primaryKey(),
  responseId: text("response_id")
    .notNull()
    .references(() => responses.id, { onDelete: "cascade" }),
  cacheKey: text("cache_key").notNull(),
  status: text("status").notNull(),
  rubricScore: integer("rubric_score"),
  resultJson: text("result_json"),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  latencyMs: integer("latency_ms").notNull(),
  tokensIn: integer("tokens_in").notNull(),
  tokensOut: integer("tokens_out").notNull(),
  rawResponse: text("raw_response"),
  errorMessage: text("error_message"),
  createdAt: integer("created_at").notNull(),
});

/** Speaking audio recording metadata linked to learner responses. */
export const audio = sqliteTable("audio", {
  id: text("id").primaryKey(),
  responseId: text("response_id")
    .notNull()
    .references(() => responses.id, { onDelete: "cascade" }),
  path: text("path").notNull(),
  mime: text("mime").notNull(),
  durationMs: integer("duration_ms").notNull(),
  rmsStatsJson: text("rms_stats_json").notNull(),
  createdAt: integer("created_at").notNull(),
});

/** Spaced-repetition review queue items. */
export const reviewQueue = sqliteTable("review_queue", {
  itemId: text("item_id").primaryKey(),
  taskType: text("task_type").notNull(),
  dueAt: integer("due_at").notNull(),
  intervalDays: integer("interval_days").notNull(),
  streak: integer("streak").notNull(),
  lastReviewedAt: integer("last_reviewed_at"),
});

/** Learner-submitted issue reports against content items. */
export const itemReports = sqliteTable("item_reports", {
  id: text("id").primaryKey(),
  itemId: text("item_id").notNull(),
  note: text("note").notNull(),
  createdAt: integer("created_at").notNull(),
});

export type SettingRow = typeof settings.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type ResponseRow = typeof responses.$inferSelect;
export type GradeRow = typeof grades.$inferSelect;
export type AudioRow = typeof audio.$inferSelect;
export type ReviewQueueRow = typeof reviewQueue.$inferSelect;
export type ItemReportRow = typeof itemReports.$inferSelect;
