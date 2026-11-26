import { z } from "zod";
import { ReadingQuestionSubtypeSchema } from "./schema_tags";

/** CEFR proficiency levels used across item metadata. */
export const CefrLevelSchema = z
  .enum(["A1", "A2", "B1", "B2", "C1", "C2"])
  .describe("CEFR proficiency level (A1 through C2).");
export type CefrLevel = z.infer<typeof CefrLevelSchema>;

/** Item difficulty scale from 1 (easiest) to 5 (C2 top of adaptive range). */
export const DifficultySchema = z
  .number()
  .int()
  .min(1)
  .max(5)
  .describe("Difficulty level from 1 (B1) to 5 (C2 top of adaptive range).");
export type Difficulty = z.infer<typeof DifficultySchema>;

/** Broad domain and subject classification for an item. */
export const TopicSchema = z
  .object({
    domain: z
      .enum(["academic", "campus", "daily_life"])
      .describe("Situational domain: academic, campus, or daily_life."),
    subject: z
      .string()
      .min(1)
      .describe("Specific subject slug in snake_case, e.g. marine_biology or housing."),
  })
  .strict()
  .describe("Topic classification used for diversity constraints and diagnostics.");
export type Topic = z.infer<typeof TopicSchema>;

/** Provenance of an item. */
export const ItemSourceSchema = z
  .enum(["original", "llm_generated", "adapted_from_own_material"])
  .describe("Provenance of the item; must never contain ETS material.");
export type ItemSource = z.infer<typeof ItemSourceSchema>;

/** Multiple-choice option keys. */
export const McqOptionKeySchema = z
  .enum(["A", "B", "C", "D"])
  .describe("Single-letter multiple-choice option identifier (A, B, C, or D).");
export type McqOptionKey = z.infer<typeof McqOptionKeySchema>;

/** Optional exact-phrase highlight span inside an Academic Passage. */
export const HighlightSpanSchema = z
  .object({
    start_phrase: z
      .string()
      .min(1)
      .describe("Exact starting phrase appearing verbatim in the passage."),
    end_phrase: z
      .string()
      .min(1)
      .describe("Exact ending phrase appearing verbatim at or after start_phrase."),
  })
  .strict()
  .describe("Optional passage span highlighted when this question is active.");
export type HighlightSpan = z.infer<typeof HighlightSpanSchema>;

/** Multiple-choice question shared by Read in Daily Life and Academic Passage. */
export const McqQuestionSchema = z
  .object({
    id: z.string().min(1).describe("Question ID unique within the item, e.g. q1."),
    subtype: ReadingQuestionSubtypeSchema,
    stem: z.string().min(1).describe("Question prompt shown to the learner."),
    highlight: HighlightSpanSchema.nullable()
      .optional()
      .describe("Optional span in the passage/stimulus to highlight for this question."),
    options: z
      .object({
        A: z.string().min(1).describe("Option A text."),
        B: z.string().min(1).describe("Option B text."),
        C: z.string().min(1).describe("Option C text."),
        D: z.string().min(1).describe("Option D text."),
      })
      .strict()
      .describe("Four distinct answer choices labelled A through D."),
    answer: McqOptionKeySchema.describe("Correct option key (A, B, C, or D)."),
    explanation: z
      .string()
      .min(1)
      .describe("Concise 1-3 sentence explanation of why the key is correct."),
    distractor_rationale: z
      .record(McqOptionKeySchema, z.string().min(1))
      .describe("Explanation of why each incorrect option (distractor) is wrong."),
    tags: z
      .array(z.string().min(1))
      .optional()
      .describe("Optional question-level skill and trap tags from Appendix A."),
  })
  .strict()
  .describe("Four-option multiple-choice reading question with full rationales.");
export type McqQuestion = z.infer<typeof McqQuestionSchema>;

/** Common metadata fields present on every content item YAML file. */
export const BaseItemMetadataFields = {
  id: z
    .string()
    .regex(/^(ctw|rdl|rap|bas|eml|acd|int)-\d{4}$/, "ID must match <prefix>-<4-digit>")
    .describe("Globally unique item ID matching <prefix>-<4-digit> and its filename."),
  version: z
    .number()
    .int()
    .min(1)
    .describe("Monotonic integer content version stored alongside historical attempts."),
  difficulty: DifficultySchema,
  cefr: CefrLevelSchema,
  topic: TopicSchema,
  tags: z.array(z.string().min(1)).min(1).describe("Item-level skill tags from Appendix A."),
  source: ItemSourceSchema,
  reviewed: z
    .boolean()
    .describe("Must be true before an item can enter Mock mode or standard practice."),
  author: z.string().min(1).describe("Author identifier, e.g. human or model name."),
  created: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
    .describe("Creation date in YYYY-MM-DD ISO format."),
  notes: z
    .string()
    .optional()
    .describe("Optional internal author notes, never shown to learners."),
};
