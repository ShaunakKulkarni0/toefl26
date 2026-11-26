import type { GraderConfig, ScoringConfig } from "../schemas/schema_config";
import type { AnchorItem, GradeResult } from "../schemas/schema_grader";
import type {
  AcademicDiscussionItem,
  InterviewItem,
  Item,
  WriteEmailItem,
} from "../schemas/schema_items";

/** Input payload for grading a Write an Email response. */
export interface EmailGradeInput {
  item: WriteEmailItem;
  responseText: string;
  timeUsedMs?: number;
}

/** Input payload for grading an Academic Discussion response. */
export interface DiscussionGradeInput {
  item: AcademicDiscussionItem;
  responseText: string;
  timeUsedMs?: number;
}

/** Input payload for grading a single Take an Interview question response. */
export interface InterviewGradeInput {
  item: InterviewItem;
  questionNumber: number;
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  durationMs: number;
  silenceRatio?: number;
  transcriptOnly?: boolean;
}

/** Objective item key context passed to the follow-up tutor when applicable. */
export interface TutorObjectiveKey {
  correctAnswer: string;
  explanation?: string;
  distractorRationales?: Record<string, string>;
}

/** Single prior turn in a tutor follow-up conversation. */
export interface TutorHistoryTurn {
  role: "user" | "assistant";
  text: string;
}

/** Input payload for the "Explain more" AI tutor (`BUILD.md` §8.6). */
export interface TutorQuestionInput {
  item: Item;
  question: string;
  learnerAnswer?: string;
  gradeResult?: GradeResult;
  objectiveKey?: TutorObjectiveKey;
  history?: TutorHistoryTurn[];
}

/** Response returned by `Grader.explain`. */
export interface TutorAnswer {
  answer: string;
  suggestReportItem: boolean;
  model: string;
  promptVersion: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
}

/** Graded result paired with execution audit metadata (`BUILD.md` §8.2). */
export interface GradeExecutionResult {
  result: GradeResult;
  model: string;
  promptVersion: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  rawResponse: string;
}

/** Common interface implemented by `GeminiGrader` and `FakeGrader`. */
export interface Grader {
  gradeEmail(input: EmailGradeInput): Promise<GradeExecutionResult>;
  gradeDiscussion(input: DiscussionGradeInput): Promise<GradeExecutionResult>;
  gradeInterviewAnswer(input: InterviewGradeInput): Promise<GradeExecutionResult>;
  explain(input: TutorQuestionInput): Promise<TutorAnswer>;
}

/** Context passed to grader factories or prompt builders. */
export interface GraderRuntimeContext {
  graderConfig: GraderConfig;
  scoringConfig: ScoringConfig;
  anchors?: AnchorItem[];
}

/** Parts hashed to produce a deterministic grade cache key. */
export interface GradeCacheKeyParts {
  promptVersion: string;
  model: string;
  itemId: string;
  itemVersion: number;
  payloadHash: string;
}

function fnv1a32(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/**
 * Pure deterministic 128-bit FNV-1a-style string digest (framework-free, no `node:crypto`).
 */
export function hashStringDeterministic(value: string): string {
  const h1 = fnv1a32(value, 0x811c9dc5);
  const h2 = fnv1a32(`\u0001${value}`, 0x9e3779b9);
  const h3 = fnv1a32(`${value}\u0002`, 0x85ebca6b);
  const h4 = fnv1a32(`${value.length}:${value}`, 0xc2b2ae35);
  return `${h1}${h2}${h3}${h4}`;
}

/**
 * Compute a deterministic cache key for constructed-response grades (`BUILD.md` §8.2).
 */
export function computeGradeCacheKey(parts: GradeCacheKeyParts): string {
  const canonical = [
    parts.promptVersion,
    parts.model,
    parts.itemId,
    String(parts.itemVersion),
    parts.payloadHash,
  ].join("\u001f");
  const digest = hashStringDeterministic(canonical);
  return `grade:${parts.promptVersion}:${parts.itemId}:v${parts.itemVersion}:${digest}`;
}
