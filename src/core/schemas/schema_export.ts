import { zodToJsonSchema } from "zod-to-json-schema";
import {
  AcademicDiscussionItemSchema,
  AcademicPassageItemSchema,
  BuildASentenceItemSchema,
  CompleteTheWordsItemSchema,
  DailyLifeItemSchema,
  InterviewItemSchema,
  WriteEmailItemSchema,
} from "./schema_items";
import { MockDefinitionSchema } from "./schema_mock";
import { BlueprintConfigSchema, ScoringConfigSchema } from "./schema_config";
import { GradeResultSchema } from "./schema_grader";

/** Mapping from output schema filename to Zod schema and JSON Schema title. */
export const EXPORTABLE_SCHEMAS = [
  {
    filename: "complete_the_words.schema.json",
    name: "CompleteTheWordsItem",
    schema: CompleteTheWordsItemSchema,
  },
  {
    filename: "daily_life.schema.json",
    name: "DailyLifeItem",
    schema: DailyLifeItemSchema,
  },
  {
    filename: "academic_passage.schema.json",
    name: "AcademicPassageItem",
    schema: AcademicPassageItemSchema,
  },
  {
    filename: "build_a_sentence.schema.json",
    name: "BuildASentenceItem",
    schema: BuildASentenceItemSchema,
  },
  {
    filename: "write_email.schema.json",
    name: "WriteEmailItem",
    schema: WriteEmailItemSchema,
  },
  {
    filename: "academic_discussion.schema.json",
    name: "AcademicDiscussionItem",
    schema: AcademicDiscussionItemSchema,
  },
  {
    filename: "interview.schema.json",
    name: "InterviewItem",
    schema: InterviewItemSchema,
  },
  {
    filename: "mock.schema.json",
    name: "MockDefinition",
    schema: MockDefinitionSchema,
  },
  {
    filename: "blueprint.schema.json",
    name: "BlueprintConfig",
    schema: BlueprintConfigSchema,
  },
  {
    filename: "scoring.schema.json",
    name: "ScoringConfig",
    schema: ScoringConfigSchema,
  },
  {
    filename: "grade_result.schema.json",
    name: "GradeResult",
    schema: GradeResultSchema,
  },
] as const;

/**
 * Generate deterministic JSON Schema strings for all exportable schemas.
 */
export function buildAllJsonSchemas(): Array<{ filename: string; json: string }> {
  return EXPORTABLE_SCHEMAS.map((entry) => {
    const jsonSchema = zodToJsonSchema(entry.schema, {
      name: entry.name,
      $refStrategy: "none",
    });
    return {
      filename: entry.filename,
      json: `${JSON.stringify(jsonSchema, null, 2)}\n`,
    };
  });
}
