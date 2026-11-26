import { z } from "zod";
import { ErrorCategorySchema } from "./schema_tags";

/** Diagnostic sub-criteria scores (explanatory only; holistic rubric determines band). */
export const DimensionScoresSchema = z
  .object({
    task_fulfilment: z.number().min(0).max(5).optional(),
    elaboration: z.number().min(0).max(5).optional(),
    organisation: z.number().min(0).max(5).optional(),
    social_conventions: z.number().min(0).max(5).optional(),
    engagement_with_discussion: z.number().min(0).max(5).optional(),
    coherence: z.number().min(0).max(5).optional(),
    sentence_variety: z.number().min(0).max(5).optional(),
    lexical_sophistication: z.number().min(0).max(5).optional(),
    collocation_accuracy: z.number().min(0).max(5).optional(),
    new_contribution: z.number().min(0).max(5).optional(),
    grammar_accuracy: z.number().min(0).max(5).optional(),
    vocabulary_range_precision: z.number().min(0).max(5).optional(),
    fluency_pace: z.number().min(0).max(5).optional(),
    pronunciation_intelligibility: z.number().min(0).max(5).nullable().optional(),
  })
  .strict()
  .describe("Task-specific diagnostic sub-scores (0-5); explanatory only.");

/** Single goal/requirement verification entry. */
export const TaskChecklistEntrySchema = z
  .object({
    requirement: z.string().min(1),
    met: z.enum(["yes", "partly", "no"]),
    evidence: z.string(),
  })
  .strict();

/** Specific quoted error detected in a constructed response. */
export const GraderErrorEntrySchema = z
  .object({
    category: ErrorCategorySchema,
    quote: z.string().min(1).describe("Exact substring from learner response."),
    problem: z.string().min(1).describe("One-sentence explanation of the issue."),
    correction: z.string().min(1).describe("Corrected phrasing."),
    severity: z.enum(["minor", "moderate", "major"]),
  })
  .strict();

/** Structured output schema returned by `Grader` implementations (`BUILD.md` §8.4). */
export const GradeResultSchema = z
  .object({
    rubric_score: z.number().int().min(0).max(5).describe("Holistic 0-5 ETS-style rubric score."),
    estimated_task_band: z
      .number()
      .min(1)
      .max(6)
      .describe("Estimated 1-6 band computed in core from rubric_score."),
    confidence: z.enum(["low", "medium", "high"]),
    borderline: z
      .object({
        lower: z.number().int().min(0).max(5),
        upper: z.number().int().min(0).max(5),
      })
      .strict()
      .nullable(),
    dimension_scores: DimensionScoresSchema,
    task_checklist: z.array(TaskChecklistEntrySchema),
    text_stats: z
      .object({
        words: z.number().int().min(0),
        sentences: z.number().int().min(0),
      })
      .strict()
      .optional(),
    structure_check: z
      .object({
        greeting: z.boolean(),
        purpose_statement: z.boolean(),
        request: z.boolean(),
        closing: z.boolean(),
        register_matches_recipient: z.enum(["yes", "partly", "no"]),
      })
      .strict()
      .optional(),
    contribution_check: z
      .object({
        opinion: z.boolean(),
        reasoning: z.boolean(),
        example: z.boolean(),
        novelty: z.enum(["new", "extends_classmate", "repeats_classmate"]),
        evidence: z.string(),
      })
      .strict()
      .optional(),
    errors: z.array(GraderErrorEntrySchema),
    strengths: z.array(z.string().min(1)).max(3),
    priorities: z.array(z.string().min(1)).min(1).max(3),
    model_answer: z.string().nullable(),
    delivery: z
      .object({
        transcript: z.string(),
        words: z.number().int().min(0),
        words_per_minute: z.number().min(0),
        filler_count: z.number().int().min(0),
        long_pauses: z.number().int().min(0),
        pronunciation_notes: z.array(z.string()),
      })
      .strict()
      .optional(),
    rater_notes: z.string().min(1),
  })
  .strict()
  .describe("Structured grading result for Write an Email, Academic Discussion, and Interview.");
export type GradeResult = z.infer<typeof GradeResultSchema>;

/** Calibration anchor file schema (`content/anchors/<taskType>/*.yaml`). */
export const AnchorItemSchema = z
  .object({
    id: z.string().min(1),
    task_type: z.enum(["write_email", "academic_discussion", "interview"]),
    item_id: z.string().min(1),
    question_n: z.number().int().min(1).max(4).optional(),
    calibration_only: z.literal(true),
    human_score: z.number().int().min(0).max(5),
    response_text: z.string(),
    rationale: z.string().min(1),
  })
  .strict();
export type AnchorItem = z.infer<typeof AnchorItemSchema>;
