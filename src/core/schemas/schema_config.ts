import { z } from "zod";
import { SectionIdSchema, TaskTypeSchema } from "./schema_tags";

/** Blueprint slot entry for Reading modules. */
export const ReadingCompositionSlotSchema = z
  .object({
    type: z.enum(["complete_the_words", "daily_life", "academic_passage"]),
    count: z.number().int().positive(),
    variants: z.array(z.enum(["short", "long", "text_chain"])).optional(),
    questions: z.number().int().positive().optional(),
  })
  .strict();
export type ReadingCompositionSlot = z.infer<typeof ReadingCompositionSlotSchema>;

/** Blueprint configuration (`config/blueprint.yaml`). */
export const BlueprintConfigSchema = z
  .object({
    id: z.string().min(1),
    section_order: z.array(SectionIdSchema).min(1),
    reading: z
      .object({
        navigation: z
          .object({
            within_module: z.enum(["free", "linear"]),
            across_modules: z.enum(["forward_only"]),
          })
          .strict(),
        modules: z
          .object({
            router: z
              .object({
                time_limit_s: z.number().int().positive(),
                composition: z.array(ReadingCompositionSlotSchema).min(1),
              })
              .strict(),
            stage2: z
              .object({
                time_limit_s: z.number().int().positive(),
                composition: z.array(ReadingCompositionSlotSchema).min(1),
              })
              .strict(),
          })
          .strict(),
        task_order_within_module: z.array(TaskTypeSchema).min(1),
      })
      .strict(),
    writing: z
      .object({
        tasks: z
          .array(
            z
              .object({
                type: z.enum(["build_a_sentence", "write_email", "academic_discussion"]),
                count: z.number().int().positive(),
                time_limit_s: z.number().int().positive(),
              })
              .strict(),
          )
          .min(1),
      })
      .strict(),
    speaking: z
      .object({
        mic_check: z.boolean(),
        tasks: z
          .array(
            z
              .object({
                type: z.literal("interview"),
                count: z.number().int().positive(),
                questions: z.number().int().positive(),
                response_time_s: z.number().int().positive(),
                prep_time_s: z.number().int().min(0),
                reading_window: z
                  .object({
                    min_s: z.number().positive(),
                    max_s: z.number().positive(),
                    words_per_second: z.number().positive(),
                  })
                  .strict(),
              })
              .strict(),
          )
          .min(1),
      })
      .strict(),
    practice_defaults: z
      .object({
        complete_the_words_s: z.number().int().positive(),
        daily_life_short_s: z.number().int().positive(),
        daily_life_long_s: z.number().int().positive(),
        daily_life_text_chain_s: z.number().int().positive(),
        academic_passage_s: z.number().int().positive(),
        build_a_sentence_s: z.number().int().positive(),
        write_email_s: z.number().int().positive(),
        academic_discussion_s: z.number().int().positive(),
        interview_per_question_s: z.number().int().positive(),
        email_target_words: z.tuple([z.number().int().positive(), z.number().int().positive()]),
        email_target_sentences: z.tuple([
          z.number().int().positive(),
          z.number().int().positive(),
        ]),
      })
      .strict(),
    breaks: z.array(z.unknown()),
  })
  .strict()
  .describe("2026 TOEFL iBT timing and module composition configuration.");
export type BlueprintConfig = z.infer<typeof BlueprintConfigSchema>;

/** Threshold-to-band pair `[minScoreOrRatio, band]`. */
export const BandThresholdRowSchema = z.tuple([z.number(), z.number()]);

/** Scoring and band conversion configuration (`config/scoring.yaml`). */
export const ScoringConfigSchema = z
  .object({
    rounding: z.literal("nearest_half"),
    routing: z
      .object({
        reading: z
          .object({
            metric: z.literal("router_percent_correct"),
            upper_threshold: z.number().min(0).max(1),
          })
          .strict(),
      })
      .strict(),
    band_tables: z
      .object({
        reading: z
          .object({
            upper: z.array(BandThresholdRowSchema).min(1),
            lower: z.array(BandThresholdRowSchema).min(1),
          })
          .strict(),
        writing: z.array(BandThresholdRowSchema).min(1),
        speaking_interview_only: z.array(BandThresholdRowSchema).min(1),
      })
      .strict(),
    task_level_bands: z
      .object({
        rubric_5: z.record(z.enum(["0", "1", "2", "3", "4", "5"]), z.number()),
      })
      .strict(),
    overall: z
      .object({
        method: z.literal("mean_of_available_sections"),
        label_when_partial: z.string().min(1),
      })
      .strict(),
  })
  .strict()
  .describe("Approximate raw-to-band conversion tables and routing thresholds.");
export type ScoringConfig = z.infer<typeof ScoringConfigSchema>;

/** Difficulty level definition (`config/difficulty.yaml`). */
export const DifficultyLevelDescriptorSchema = z
  .object({
    cefr: z.enum(["B1", "B2", "C1", "C2"]),
    reading_text: z.string().min(1),
    questions_items: z.string().min(1),
    writing_speaking: z.string().min(1),
  })
  .strict();

export const DifficultyConfigSchema = z
  .object({
    levels: z.record(z.enum(["1", "2", "3", "4", "5"]), DifficultyLevelDescriptorSchema),
    task_overrides: z.record(
      TaskTypeSchema,
      z.record(z.enum(["1", "2", "3", "4", "5"]), z.string().min(1)),
    ),
  })
  .strict();
export type DifficultyConfig = z.infer<typeof DifficultyConfigSchema>;

/** Grader runtime configuration (`config/grader.yaml`). */
export const GraderConfigSchema = z
  .object({
    temperature: z.number().min(0).max(2),
    top_p: z.number().min(0).max(1),
    max_output_tokens: z.number().int().positive(),
    prompt_version: z.string().min(1),
    max_retries: z.number().int().min(0),
    backoff_ms: z.number().int().positive(),
    timeout_ms: z.number().int().positive(),
    cache_enabled: z.boolean(),
    include_model_answer: z.boolean(),
    few_shot_anchors: z.number().int().min(0),
    double_grading: z.boolean(),
  })
  .strict();
export type GraderConfig = z.infer<typeof GraderConfigSchema>;
