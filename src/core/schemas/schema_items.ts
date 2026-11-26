import { z } from "zod";
import { BaseItemMetadataFields, McqQuestionSchema } from "./schema_common";
import { InterviewFunctionSchema } from "./schema_tags";

/** Complete the Words (CtW) item schema. */
export const CompleteTheWordsItemSchema = z
  .object({
    ...BaseItemMetadataFields,
    type: z
      .literal("complete_the_words")
      .describe("Discriminator for Complete the Words reading items."),
    title: z.string().nullable().describe("Optional title, or null when untitled."),
    text: z
      .string()
      .min(1)
      .describe(
        "Academic paragraph with 10 gaps marked [[word]] or [[word|alt1|alt2]]; first sentence intact.",
      ),
    gap_tags: z
      .record(z.string(), z.array(z.string().min(1)))
      .optional()
      .describe("Optional mapping from 0-based gap index (as string) to Appendix A gap tags."),
  })
  .strict()
  .describe("Reading Complete the Words item with 10 C-test gaps.");
export type CompleteTheWordsItem = z.infer<typeof CompleteTheWordsItemSchema>;

/** Genre identifiers supported by Read in Daily Life stimuli. */
export const DAILY_LIFE_GENRES = [
  "email",
  "notice",
  "sign",
  "menu",
  "flyer",
  "ad",
  "schedule",
  "webpage",
  "social_post",
  "text_chain",
  "form",
  "label",
  "policy",
] as const;
export const DailyLifeGenreSchema = z
  .enum(DAILY_LIFE_GENRES)
  .describe("Visual presentation genre for a Read in Daily Life stimulus.");
export type DailyLifeGenre = z.infer<typeof DailyLifeGenreSchema>;

/** Chat message entry inside a `text_chain` Daily Life stimulus. */
export const TextChainMessageSchema = z
  .object({
    from: z.string().min(1).describe("Sender display name."),
    time: z.string().min(1).describe("Message timestamp string, e.g. 18:02."),
    text: z.string().min(1).describe("Message body text."),
  })
  .strict()
  .describe("Single message bubble in a text_chain stimulus.");

/** Schedule row entry inside a `schedule` Daily Life stimulus. */
export const ScheduleRowSchema = z
  .object({
    cells: z.array(z.string()).min(1).describe("Ordered cell values matching headers."),
  })
  .strict();

/** Menu or structured section inside a `menu` or `form` stimulus. */
export const StimulusSectionSchema = z
  .object({
    heading: z.string().min(1).describe("Section heading."),
    items: z
      .array(
        z.object({
          name: z.string().min(1),
          detail: z.string().optional(),
          price: z.string().optional(),
        }),
      )
      .min(1),
  })
  .strict();

/** Flexible, structured render payload for Read in Daily Life genres. */
export const DailyLifeRenderSchema = z
  .object({
    title: z.string().optional().describe("Optional card/document/page heading."),
    subtitle: z.string().optional().describe("Optional subheading or organization line."),
    from: z.string().optional().describe("Sender line for email/social_post."),
    to: z.string().optional().describe("Recipient line for email."),
    subject: z.string().optional().describe("Subject line for email/notice."),
    date: z.string().optional().describe("Date or posted timestamp."),
    body: z.string().optional().describe("Main prose body or paragraphs."),
    bullets: z.array(z.string()).optional().describe("Bulleted points, rules, or highlights."),
    footer: z.string().optional().describe("Fine print, contact line, or effective date."),
    participants: z
      .array(z.string().min(1))
      .optional()
      .describe("Chat participant names for text_chain."),
    messages: z
      .array(TextChainMessageSchema)
      .optional()
      .describe("Ordered chat messages for text_chain."),
    headers: z.array(z.string()).optional().describe("Column headers for schedule tables."),
    rows: z.array(z.array(z.string())).optional().describe("Table rows for schedule stimuli."),
    sections: z
      .array(StimulusSectionSchema)
      .optional()
      .describe("Categorized entries for menus or structured directories."),
    fields: z
      .array(z.object({ label: z.string().min(1), value: z.string() }).strict())
      .optional()
      .describe("Key-value fields for forms, receipts, or product labels."),
  })
  .strict()
  .describe("Genre-specific structured content rendered into a realistic stimulus card.");
export type DailyLifeRender = z.infer<typeof DailyLifeRenderSchema>;

/** Read in Daily Life (RDL) item schema. */
export const DailyLifeItemSchema = z
  .object({
    ...BaseItemMetadataFields,
    type: z.literal("daily_life").describe("Discriminator for Read in Daily Life items."),
    variant: z
      .enum(["short", "long", "text_chain"])
      .describe("short (2 Qs), long (3 Qs), or text_chain (3 Qs)."),
    time_limit_s: z
      .number()
      .int()
      .positive()
      .describe("Default practice timer in seconds (short 90, long 180, text_chain 180)."),
    stimulus: z
      .object({
        genre: DailyLifeGenreSchema,
        render: DailyLifeRenderSchema,
        word_count: z
          .number()
          .int()
          .positive()
          .describe("Declared stimulus word count; validator verifies within 10%."),
      })
      .strict()
      .describe("Stimulus card data and declared word count."),
    questions: z
      .array(McqQuestionSchema)
      .min(2)
      .max(3)
      .describe("2 questions for short variant, 3 questions for long/text_chain."),
  })
  .strict()
  .describe("Read in Daily Life item set.");
export type DailyLifeItem = z.infer<typeof DailyLifeItemSchema>;

/** Read an Academic Passage (RAP) item schema. */
export const AcademicPassageItemSchema = z
  .object({
    ...BaseItemMetadataFields,
    type: z
      .literal("academic_passage")
      .describe("Discriminator for Read an Academic Passage items."),
    title: z.string().min(1).describe("Academic passage title."),
    passage: z
      .string()
      .min(1)
      .describe("Expository passage of 200-250 words split into 2-3 paragraphs."),
    questions: z
      .array(McqQuestionSchema)
      .min(3)
      .max(5)
      .describe(
        "Up to 5 questions (5 required for mock blueprint), not strictly in passage order.",
      ),
  })
  .strict()
  .describe("Read an Academic Passage item set.");
export type AcademicPassageItem = z.infer<typeof AcademicPassageItemSchema>;

/** Build a Sentence (BaS) item schema. */
export const BuildASentenceItemSchema = z
  .object({
    ...BaseItemMetadataFields,
    type: z.literal("build_a_sentence").describe("Discriminator for Build a Sentence items."),
    speaker_a: z
      .object({
        name: z.string().min(1).describe("Speaker A display name."),
        line: z.string().min(1).describe("Speaker A prompt line (<= 15 words)."),
      })
      .strict()
      .describe("Initiating chat turn from Speaker A."),
    speaker_b: z
      .object({
        name: z.string().min(1).describe("Speaker B display name, typically You."),
      })
      .strict()
      .describe("Responder metadata for Speaker B."),
    template: z
      .array(z.string().min(1))
      .min(1)
      .describe('Ordered fixed text fragments and "_" slot markers composing Speaker B reply.'),
    chunks: z
      .array(z.string().min(1))
      .min(2)
      .describe("Word/phrase chunks shown in the bank (answer union distractors)."),
    answer: z
      .array(z.string().min(1))
      .min(1)
      .describe("Canonical ordered list of chunks filling each '_' slot."),
    alternate_answers: z
      .array(z.array(z.string().min(1)))
      .describe("Optional alternative valid slot orderings using the same answer chunk multiset."),
    distractors: z
      .array(z.string().min(1))
      .min(1)
      .describe("Distractor chunks included in `chunks` (1 in exam default, up to 2 at diff 5)."),
    explanation: z
      .string()
      .min(1)
      .describe("Concise grammatical explanation of the correct structure and distractor trap."),
  })
  .strict()
  .describe("Writing Build a Sentence item.");
export type BuildASentenceItem = z.infer<typeof BuildASentenceItemSchema>;

/** Write an Email item schema. */
export const WriteEmailItemSchema = z
  .object({
    ...BaseItemMetadataFields,
    type: z.literal("write_email").describe("Discriminator for Write an Email prompts."),
    situation: z.string().min(1).describe("Scenario context paragraph shown to the learner."),
    category: z
      .enum([
        "reporting_problem",
        "request",
        "scheduling",
        "invitation",
        "apology",
        "recommendation",
        "follow_up",
        "thanking",
      ])
      .describe("Communicative category of the email prompt."),
    relationship: z
      .enum(["professor", "coworker", "friend", "landlord", "institution", "neighbour", "other"])
      .describe("Relationship to recipient driving register checks."),
    recipient: z.string().min(1).describe("Recipient label shown in instructions."),
    to: z.string().min(1).describe("Read-only email To header."),
    subject: z.string().min(1).describe("Read-only email Subject header."),
    goals: z
      .tuple([z.string().min(1), z.string().min(1), z.string().min(1)])
      .describe("Exactly three bulleted communicative goals the email must accomplish."),
    register: z
      .enum(["formal", "semi_formal", "informal"])
      .describe("Expected social register for grading."),
    time_limit_s: z
      .number()
      .int()
      .positive()
      .describe("Task timer in seconds (default 420 = 7 minutes)."),
    model_answers: z
      .array(z.string().min(1))
      .describe("Optional reference model responses shown only after submission."),
    grading_notes: z
      .string()
      .min(1)
      .describe("Item-specific scoring guidance passed to the AI rater."),
  })
  .strict()
  .describe("Writing Write an Email prompt.");
export type WriteEmailItem = z.infer<typeof WriteEmailItemSchema>;

/** Write for an Academic Discussion item schema. */
export const AcademicDiscussionItemSchema = z
  .object({
    ...BaseItemMetadataFields,
    type: z
      .literal("academic_discussion")
      .describe("Discriminator for Write for an Academic Discussion prompts."),
    course: z.string().min(1).describe("Course title header."),
    professor: z
      .object({
        name: z.string().min(1).describe("Professor name."),
        post: z.string().min(1).describe("Professor prompt ending in a discussion question."),
      })
      .strict()
      .describe("Professor prompt block."),
    students: z
      .tuple([
        z
          .object({
            name: z.string().min(1),
            post: z.string().min(1),
          })
          .strict(),
        z
          .object({
            name: z.string().min(1),
            post: z.string().min(1),
          })
          .strict(),
      ])
      .describe("Exactly two classmate posts presenting contrasting viewpoints."),
    min_words: z
      .number()
      .int()
      .positive()
      .describe("Minimum recommended word count shown to the learner (default 100)."),
    time_limit_s: z
      .number()
      .int()
      .positive()
      .describe("Task timer in seconds (default 600 = 10 minutes)."),
    grading_notes: z
      .string()
      .min(1)
      .describe("Item-specific scoring guidance passed to the AI rater."),
    ideas_already_used: z
      .array(z.string().min(1))
      .min(1)
      .describe("Claims already raised by students, used by grader novelty check."),
  })
  .strict()
  .describe("Writing Academic Discussion prompt.");
export type AcademicDiscussionItem = z.infer<typeof AcademicDiscussionItemSchema>;

/** Single prompt question inside Take an Interview. */
export const InterviewQuestionSchema = z
  .object({
    n: z.number().int().min(1).max(4).describe("1-based question index (1 through 4)."),
    function: InterviewFunctionSchema,
    text: z.string().min(1).describe("Spoken-style prompt text presented in v1 UI."),
    audio: z
      .null()
      .optional()
      .describe("Reserved for future audio prompts; must be null or omitted in v1."),
  })
  .strict()
  .describe("Single interview question in progressive complexity order.");

/** Take an Interview item schema. */
export const InterviewItemSchema = z
  .object({
    ...BaseItemMetadataFields,
    type: z.literal("interview").describe("Discriminator for Speaking Take an Interview items."),
    scenario: z.string().min(1).describe("Introductory research-study context shown before Q1."),
    interviewer: z
      .object({
        name: z.string().min(1).describe("Interviewer display name."),
      })
      .strict()
      .describe("Interviewer persona metadata."),
    questions: z
      .tuple([
        InterviewQuestionSchema,
        InterviewQuestionSchema,
        InterviewQuestionSchema,
        InterviewQuestionSchema,
      ])
      .describe("Exactly 4 questions progressing from personal to societal/hypothetical."),
    response_time_s: z
      .number()
      .int()
      .positive()
      .describe("Recording duration per question in seconds (default 45)."),
    grading_notes: z
      .string()
      .min(1)
      .describe("Item-specific scoring guidance passed to the AI rater."),
  })
  .strict()
  .describe("Speaking Take an Interview 4-question set.");
export type InterviewItem = z.infer<typeof InterviewItemSchema>;

/** Discriminated union of all 7 supported TOEFL26 item schemas. */
export const ItemSchema = z
  .discriminatedUnion("type", [
    CompleteTheWordsItemSchema,
    DailyLifeItemSchema,
    AcademicPassageItemSchema,
    BuildASentenceItemSchema,
    WriteEmailItemSchema,
    AcademicDiscussionItemSchema,
    InterviewItemSchema,
  ])
  .describe("Discriminated union of all TOEFL26 item schemas keyed by `type`.");
export type Item = z.infer<typeof ItemSchema>;
