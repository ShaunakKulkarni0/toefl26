import { z } from "zod";
import { SectionIdSchema, TaskTypeSchema } from "./schema_tags";

/** Session execution mode. */
export const SessionModeSchema = z.enum(["mock", "practice"]);
export type SessionMode = z.infer<typeof SessionModeSchema>;

/** Reading adaptive stage-2 branch taken by a session. */
export const ReadingPathSchema = z.enum(["lower", "upper"]);
export type ReadingPath = z.infer<typeof ReadingPathSchema>;

/** Session lifecycle status. */
export const SessionStatusSchema = z.enum(["in_progress", "completed", "abandoned"]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

/** Active position pointer inside an exam or practice session. */
export const SessionPointerSchema = z
  .object({
    section: SectionIdSchema,
    module: z.enum(["router", "stage2_lower", "stage2_upper", "linear"]),
    itemIndex: z.number().int().min(0),
    questionIndex: z.number().int().min(0).optional(),
    startedAtMs: z.number().int().nonnegative(),
    durationMs: z.number().int().nonnegative(),
    pausedMs: z.number().int().nonnegative().default(0),
  })
  .strict();
export type SessionPointer = z.infer<typeof SessionPointerSchema>;

/** Origin of a submitted response. */
export const ResponseOriginSchema = z.enum(["app", "external"]);
export type ResponseOrigin = z.infer<typeof ResponseOriginSchema>;

/** Persisted response envelope matching domain records. */
export const SessionResponseRecordSchema = z
  .object({
    id: z.string().min(1),
    sessionId: z.string().min(1),
    itemId: z.string().min(1),
    itemVersion: z.number().int().min(1),
    taskType: TaskTypeSchema,
    questionId: z.string().nullable(),
    answer: z.unknown(),
    correct: z.boolean().nullable(),
    timeMs: z.number().int().nonnegative(),
    changes: z.number().int().nonnegative(),
    origin: ResponseOriginSchema.default("app"),
    createdAt: z.string().min(1),
  })
  .strict();
export type SessionResponseRecord = z.infer<typeof SessionResponseRecordSchema>;
