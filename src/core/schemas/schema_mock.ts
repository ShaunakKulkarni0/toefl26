import { z } from "zod";
import { DifficultySchema } from "./schema_common";

/** Fixed mock definition referencing explicit item IDs per section and module. */
export const FixedMockDefinitionSchema = z
  .object({
    id: z.string().min(1).describe("Unique mock identifier matching the filename."),
    kind: z.literal("fixed").describe("Discriminator for a fixed mock test."),
    title: z.string().min(1).describe("Human-readable mock title shown in Mock Picker."),
    blueprint: z.string().min(1).describe("Blueprint ID from config/blueprint.yaml."),
    sections: z
      .object({
        reading: z
          .object({
            router: z.array(z.string().min(1)).min(1).describe("Stage 1 router item IDs."),
            stage2_lower: z
              .array(z.string().min(1))
              .min(1)
              .describe("Stage 2 lower-branch item IDs."),
            stage2_upper: z
              .array(z.string().min(1))
              .min(1)
              .describe("Stage 2 upper-branch item IDs."),
            unscored: z
              .array(z.string().min(1))
              .default([])
              .describe("Optional subset of Reading IDs treated as unscored pretest items."),
          })
          .strict(),
        writing: z
          .object({
            build_a_sentence: z
              .array(z.string().min(1))
              .min(1)
              .describe("Ordered Build a Sentence item IDs."),
            email: z.string().min(1).describe("Write an Email item ID."),
            academic_discussion: z.string().min(1).describe("Academic Discussion item ID."),
          })
          .strict(),
        speaking: z
          .object({
            interview: z.string().min(1).describe("Take an Interview item ID."),
          })
          .strict(),
      })
      .strict(),
  })
  .strict()
  .describe("Fixed mock test specification referencing explicit reviewed item IDs.");
export type FixedMockDefinition = z.infer<typeof FixedMockDefinitionSchema>;

/** Auto-assembled mock definition populated dynamically with constraints and a seed. */
export const AutoMockDefinitionSchema = z
  .object({
    id: z.string().min(1).describe("Unique mock identifier matching the filename."),
    kind: z.literal("auto").describe("Discriminator for an auto-assembled mock test."),
    title: z.string().min(1).describe("Human-readable mock title shown in Mock Picker."),
    blueprint: z.string().min(1).describe("Blueprint ID from config/blueprint.yaml."),
    seed: z
      .number()
      .int()
      .nullable()
      .describe("Null for a fresh random seed per run, or an integer for reproducible assembly."),
    constraints: z
      .object({
        avoid_recently_seen_days: z
          .number()
          .int()
          .min(0)
          .describe("Prefer items not seen within the last N days."),
        topic_diversity: z
          .boolean()
          .describe("Avoid selecting two items with the same topic subject in one section."),
        difficulty_targets: z
          .object({
            router: z.array(DifficultySchema).min(1),
            stage2_lower: z.array(DifficultySchema).min(1),
            stage2_upper: z.array(DifficultySchema).min(1),
          })
          .strict()
          .describe("Allowed difficulty levels per Reading module."),
      })
      .strict(),
  })
  .strict()
  .describe("Auto-assembled mock configuration with seeded constraint relaxation.");
export type AutoMockDefinition = z.infer<typeof AutoMockDefinitionSchema>;

/** Discriminated union of fixed and auto mock definitions. */
export const MockDefinitionSchema = z
  .discriminatedUnion("kind", [FixedMockDefinitionSchema, AutoMockDefinitionSchema])
  .describe("Mock test definition loaded from content/mocks/*.yaml.");
export type MockDefinition = z.infer<typeof MockDefinitionSchema>;
