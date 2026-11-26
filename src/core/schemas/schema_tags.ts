import { z } from "zod";

/** In-scope 2026 TOEFL iBT sections; `listening` is reserved for future extensibility. */
export const SECTION_IDS = ["reading", "listening", "writing", "speaking"] as const;
export const SectionIdSchema = z
  .enum(SECTION_IDS)
  .describe("TOEFL iBT test section identifier (listening is reserved and excluded in v1).");
export type SectionId = z.infer<typeof SectionIdSchema>;

/** In-scope task discriminators. */
export const TASK_TYPES = [
  "complete_the_words",
  "daily_life",
  "academic_passage",
  "build_a_sentence",
  "write_email",
  "academic_discussion",
  "interview",
] as const;
export const TaskTypeSchema = z
  .enum(TASK_TYPES)
  .describe("Task type discriminator for a TOEFL26 content item.");
export type TaskType = z.infer<typeof TaskTypeSchema>;

/** Canonical prefix per task type used in item IDs (`<prefix>-<4-digit>`). */
export const TASK_TYPE_PREFIX: Record<TaskType, string> = {
  complete_the_words: "ctw",
  daily_life: "rdl",
  academic_passage: "rap",
  build_a_sentence: "bas",
  write_email: "eml",
  academic_discussion: "acd",
  interview: "int",
};

/** Relative directory under `content/items/` for each task type. */
export const TASK_TYPE_SUBDIR: Record<TaskType, string> = {
  complete_the_words: "reading/complete-the-words",
  daily_life: "reading/daily-life",
  academic_passage: "reading/academic-passage",
  build_a_sentence: "writing/build-a-sentence",
  write_email: "writing/email",
  academic_discussion: "writing/academic-discussion",
  interview: "speaking/interview",
};

/** Appendix A reading question subtypes. */
export const READING_QUESTION_SUBTYPES = [
  "main_idea",
  "detail",
  "negative_factual",
  "vocabulary_in_context",
  "reference",
  "inference",
  "rhetorical_purpose",
  "sentence_function",
  "paraphrase",
  "purpose",
  "audience",
  "tone_attitude",
  "prediction",
  "next_action",
  "scanning",
] as const;
export const ReadingQuestionSubtypeSchema = z
  .enum(READING_QUESTION_SUBTYPES)
  .describe("Reading multiple-choice question subtype from Appendix A.");
export type ReadingQuestionSubtype = z.infer<typeof ReadingQuestionSubtypeSchema>;

/** Appendix A Complete-the-Words gap tags. */
export const CTW_GAP_TAGS = [
  "ctw_function_word",
  "ctw_preposition",
  "ctw_article_determiner",
  "ctw_relative_pronoun",
  "ctw_conjunction_linker",
  "ctw_content_word",
  "ctw_morphology",
  "ctw_inflection",
  "ctw_collocation",
  "ctw_spelling_trap",
  "ctw_coreference",
] as const;

/** Appendix A reading distractor trap tags. */
export const READING_TRAP_TAGS = [
  "trap_updated_information",
  "trap_near_miss",
  "trap_surface_match",
] as const;

/** Appendix A Build-a-Sentence grammar targets. */
export const BAS_GRAMMAR_TARGETS = [
  "bas_embedded_question",
  "bas_indirect_speech",
  "bas_passive",
  "bas_modal_perfect",
  "bas_relative_clause",
  "bas_reduced_relative",
  "bas_conditional",
  "bas_inversion",
  "bas_cleft",
  "bas_gerund_infinitive",
  "bas_phrasal_prepositional_verb",
  "bas_adverb_placement",
  "bas_quantifier",
  "bas_comparative",
  "bas_question_formation",
  "bas_negation",
  "bas_causative",
] as const;

/** Appendix A writing task tags. */
export const WRITING_TASK_TAGS = [
  "email_reporting_problem",
  "email_request",
  "email_scheduling",
  "email_invitation",
  "email_apology",
  "email_recommendation",
  "email_follow_up",
  "email_thanking",
  "email_complaint",
  "email_decline",
  "acd_policy",
  "acd_education",
  "acd_technology",
  "acd_science_ethics",
  "acd_economics",
] as const;

/** Appendix A interview question functions. */
export const INTERVIEW_FUNCTIONS = [
  "personal",
  "experience",
  "opinion",
  "societal",
  "hypothetical",
  "prediction",
] as const;
export const InterviewFunctionSchema = z
  .enum(INTERVIEW_FUNCTIONS)
  .describe("Communicative function of an interview prompt question.");
export type InterviewFunction = z.infer<typeof InterviewFunctionSchema>;

/** Interview skill tags prefixed with `int_`. */
export const INTERVIEW_TAGS = [
  "int_personal",
  "int_experience",
  "int_opinion",
  "int_societal",
  "int_hypothetical",
  "int_prediction",
] as const;

/** Union of all Appendix A skill tags (extensible in YAML via string fallback). */
export const ALL_KNOWN_SKILL_TAGS = [
  ...READING_QUESTION_SUBTYPES,
  ...CTW_GAP_TAGS,
  ...READING_TRAP_TAGS,
  ...BAS_GRAMMAR_TARGETS,
  ...WRITING_TASK_TAGS,
  ...INTERVIEW_TAGS,
] as const;

/** Appendix A grader error taxonomy categories. */
export const ERROR_TAXONOMY = [
  "article",
  "preposition",
  "verb_tense",
  "verb_form",
  "subject_verb_agreement",
  "countability",
  "word_form",
  "word_choice",
  "collocation",
  "idiom",
  "register",
  "spelling",
  "punctuation",
  "sentence_boundary",
  "word_order",
  "reference_pronoun",
  "cohesion_linker",
  "redundancy_wordiness",
  "task_coverage",
  "development",
  "engagement",
  "repetition_of_classmate",
  "social_convention",
  "template_overuse",
  "sentence_variety",
  "fluency_pausing",
  "pronunciation_segmental",
  "pronunciation_prosody",
  "filler_overuse",
] as const;
export const ErrorCategorySchema = z
  .enum(ERROR_TAXONOMY)
  .describe("Diagnostic error category from Appendix A.");
export type ErrorCategory = z.infer<typeof ErrorCategorySchema>;
