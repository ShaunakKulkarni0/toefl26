import type { Document, LineCounter } from "yaml";
import {
  AcademicDiscussionItemSchema,
  AcademicPassageItemSchema,
  BlueprintConfigSchema,
  BuildASentenceItemSchema,
  CompleteTheWordsItemSchema,
  DailyLifeItemSchema,
  DifficultyConfigSchema,
  GraderConfigSchema,
  InterviewItemSchema,
  ItemSchema,
  MockDefinitionSchema,
  ScoringConfigSchema,
  TASK_TYPES,
  TASK_TYPE_PREFIX,
  WriteEmailItemSchema,
  type AcademicPassageItem,
  type BlueprintConfig,
  type BuildASentenceItem,
  type CompleteTheWordsItem,
  type DailyLifeItem,
  type DifficultyConfig,
  type GraderConfig,
  type InterviewItem,
  type Item,
  type McqOptionKey,
  type McqQuestion,
  type MockDefinition,
  type ReadingCompositionSlot,
  type ScoringConfig,
  type TaskType,
} from "../schemas";
import { countUnwrappedWords, countWords, parseCtwText, splitSentences } from "./content_autogap";
import { parseAndValidateYaml, resolveYamlPathLine, type ValidationIssue } from "./content_parser";

/** Raw YAML file payload passed into pure validation functions. */
export interface RawYamlFile {
  filePath: string;
  content: string;
}

/** Complete unparsed content bank loaded from disk or test fixtures. */
export interface RawContentBank {
  blueprint?: RawYamlFile;
  scoring?: RawYamlFile;
  difficulty?: RawYamlFile;
  grader?: RawYamlFile;
  items: RawYamlFile[];
  mocks: RawYamlFile[];
}

/** Validated item paired with source metadata for line-level diagnostics. */
export interface ValidatedItemRecord {
  item: Item;
  filePath: string;
  doc: Document.Parsed;
  lineCounter: LineCounter;
}

/** Validated mock paired with source metadata. */
export interface ValidatedMockRecord {
  mock: MockDefinition;
  filePath: string;
  doc: Document.Parsed;
  lineCounter: LineCounter;
}

/** Bank coverage counts indexed by task type and difficulty 1..5. */
export type CoverageMatrix = Record<TaskType, Record<1 | 2 | 3 | 4 | 5, number>>;

/** Answer distribution per MCQ task type. */
export type AnswerBalanceMap = Record<
  "daily_life" | "academic_passage",
  Record<McqOptionKey, number>
>;

/** Full output returned by `validateContentBank`. */
export interface ContentValidationReport {
  issues: ValidationIssue[];
  errorCount: number;
  warningCount: number;
  configs: {
    blueprint: BlueprintConfig | null;
    scoring: ScoringConfig | null;
    difficulty: DifficultyConfig | null;
    grader: GraderConfig | null;
  };
  items: ValidatedItemRecord[];
  mocks: ValidatedMockRecord[];
  coverage: CoverageMatrix;
  coverageGaps: string[];
  answerBalance: AnswerBalanceMap;
}

const ITEM_SCHEMA_BY_TYPE: Record<TaskType, typeof ItemSchema> = {
  complete_the_words: CompleteTheWordsItemSchema as unknown as typeof ItemSchema,
  daily_life: DailyLifeItemSchema as unknown as typeof ItemSchema,
  academic_passage: AcademicPassageItemSchema as unknown as typeof ItemSchema,
  build_a_sentence: BuildASentenceItemSchema as unknown as typeof ItemSchema,
  write_email: WriteEmailItemSchema as unknown as typeof ItemSchema,
  academic_discussion: AcademicDiscussionItemSchema as unknown as typeof ItemSchema,
  interview: InterviewItemSchema as unknown as typeof ItemSchema,
};

function basenameNoExt(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  const name = parts[parts.length - 1] ?? "";
  return name.replace(/\.ya?ml$/i, "");
}

function emptyCoverageMatrix(): CoverageMatrix {
  const matrix = {} as CoverageMatrix;
  for (const type of TASK_TYPES) {
    matrix[type] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  }
  return matrix;
}

/** Compute stimulus word count for a Read in Daily Life item. */
export function computeDailyLifeWordCount(item: DailyLifeItem): number {
  const r = item.stimulus.render;
  const parts: string[] = [];
  if (r.title) parts.push(r.title);
  if (r.subtitle) parts.push(r.subtitle);
  if (r.from) parts.push(r.from);
  if (r.to) parts.push(r.to);
  if (r.subject) parts.push(r.subject);
  if (r.date) parts.push(r.date);
  if (r.body) parts.push(r.body);
  if (r.bullets) parts.push(...r.bullets);
  if (r.footer) parts.push(r.footer);
  if (r.messages) {
    for (const msg of r.messages) {
      parts.push(msg.from, msg.text);
    }
  }
  if (r.headers) parts.push(...r.headers);
  if (r.rows) {
    for (const row of r.rows) {
      parts.push(...row);
    }
  }
  if (r.sections) {
    for (const sec of r.sections) {
      parts.push(sec.heading);
      for (const entry of sec.items) {
        parts.push(entry.name);
        if (entry.detail) parts.push(entry.detail);
        if (entry.price) parts.push(entry.price);
      }
    }
  }
  if (r.fields) {
    for (const field of r.fields) {
      parts.push(field.label, field.value);
    }
  }
  return countWords(parts.join(" "));
}

function validateMcqQuestions(
  questions: readonly McqQuestion[],
  filePath: string,
  doc: Document.Parsed,
  lineCounter: LineCounter,
  issues: ValidationIssue[],
): void {
  const optionKeys: McqOptionKey[] = ["A", "B", "C", "D"];
  questions.forEach((question, qIdx) => {
    const qLine = resolveYamlPathLine(doc, lineCounter, ["questions", qIdx]);
    if (!optionKeys.includes(question.answer)) {
      issues.push({
        severity: "error",
        file: filePath,
        line: qLine,
        code: "mcq_invalid_answer_key",
        message: `Question ${question.id}: answer "${question.answer}" is not A/B/C/D.`,
      });
    }
    for (const key of optionKeys) {
      if (key !== question.answer && !question.distractor_rationale[key]) {
        issues.push({
          severity: "error",
          file: filePath,
          line: qLine,
          code: "mcq_missing_distractor_rationale",
          message: `Question ${question.id}: missing distractor_rationale for option ${key}.`,
        });
      }
    }
  });
}

function validateCompleteTheWords(
  item: CompleteTheWordsItem,
  filePath: string,
  doc: Document.Parsed,
  lineCounter: LineCounter,
  issues: ValidationIssue[],
): void {
  const textLine = resolveYamlPathLine(doc, lineCounter, ["text"]);
  const parsed = parseCtwText(item.text);

  if (parsed.gaps.length !== 10) {
    issues.push({
      severity: "error",
      file: filePath,
      line: textLine,
      code: "ctw_gap_count",
      message: `Complete the Words requires exactly 10 gaps, found ${parsed.gaps.length}.`,
    });
  }

  const rawSentences = splitSentences(item.text);
  const firstRawSentence = rawSentences[0] ?? "";
  if (/\[\[/.test(firstRawSentence)) {
    issues.push({
      severity: "error",
      file: filePath,
      line: textLine,
      code: "ctw_gap_in_first_sentence",
      message: "The first sentence of a Complete the Words item must remain fully intact.",
    });
  }

  const wordCount = countUnwrappedWords(item.text);
  if (wordCount < 50 || wordCount > 130) {
    issues.push({
      severity: "error",
      file: filePath,
      line: textLine,
      code: "ctw_word_count_out_of_bounds",
      message: `CtW word count ${wordCount} is outside hard bounds [50, 130].`,
    });
  } else if (wordCount < 60 || wordCount > 110) {
    issues.push({
      severity: "warning",
      file: filePath,
      line: textLine,
      code: "ctw_word_count_suboptimal",
      message: `CtW word count ${wordCount} is outside target range [60, 110] (ideal 70-100).`,
    });
  }

  for (const gap of parsed.gaps) {
    if (gap.word.length <= 1) {
      issues.push({
        severity: "error",
        file: filePath,
        line: textLine,
        code: "ctw_single_letter_gap",
        message: `Gap #${gap.index} ("${gap.word}") cannot be a 1-letter word.`,
      });
    }
    if (/\d/.test(gap.word)) {
      issues.push({
        severity: "warning",
        file: filePath,
        line: textLine,
        code: "ctw_numeric_gap",
        message: `Gap #${gap.index} ("${gap.word}") contains digits; avoid numeric gaps.`,
      });
    }
    if (gap.word.includes("-")) {
      issues.push({
        severity: "warning",
        file: filePath,
        line: textLine,
        code: "ctw_hyphenated_gap",
        message: `Gap #${gap.index} ("${gap.word}") is hyphenated; avoid hyphenated compounds.`,
      });
    }
  }

  // Check mid-sentence capitalization and alternating spacing per sentence
  for (let sIdx = 1; sIdx < rawSentences.length; sIdx += 1) {
    const sentence = rawSentences[sIdx] ?? "";
    const tokens = sentence.split(/\s+/);
    const gappedEligibleIndices: number[] = [];
    let eligibleCounter = 0;

    tokens.forEach((tok, tokIdx) => {
      const clean = tok.replace(/^[^A-Za-z0-9\[]+|[^A-Za-z0-9\]]+$/g, "");
      const isGapped = /\[\[([^\]]+)\]\]/.test(clean);
      const unwrapped = clean.replace(/\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g, "$1");
      if (isGapped && tokIdx > 0 && /^[A-Z]/.test(unwrapped)) {
        issues.push({
          severity: "warning",
          file: filePath,
          line: textLine,
          code: "ctw_capitalized_gap",
          message: `Mid-sentence capitalized word "${unwrapped}" is gapped (likely proper noun).`,
        });
      }
      if (/^[A-Za-z]{2,}$/.test(unwrapped) && (tokIdx === 0 || !/^[A-Z]/.test(unwrapped))) {
        if (isGapped) {
          gappedEligibleIndices.push(eligibleCounter);
        }
        eligibleCounter += 1;
      }
    });

    for (let i = 1; i < gappedEligibleIndices.length; i += 1) {
      const prev = gappedEligibleIndices[i - 1] ?? 0;
      const curr = gappedEligibleIndices[i] ?? 0;
      if (curr - prev === 1) {
        issues.push({
          severity: "warning",
          file: filePath,
          line: textLine,
          code: "ctw_non_alternating_gaps",
          message: `Sentence ${sIdx + 1} has adjacent gapped words; expected alternating pattern.`,
        });
        break;
      }
    }
  }
}

function validateDailyLife(
  item: DailyLifeItem,
  filePath: string,
  doc: Document.Parsed,
  lineCounter: LineCounter,
  issues: ValidationIssue[],
): void {
  const expectedQs = item.variant === "short" ? 2 : 3;
  if (item.questions.length !== expectedQs) {
    issues.push({
      severity: "error",
      file: filePath,
      line: resolveYamlPathLine(doc, lineCounter, ["questions"]),
      code: "rdl_question_count_mismatch",
      message: `Variant "${item.variant}" requires ${expectedQs} questions, found ${item.questions.length}.`,
    });
  }

  const actualWords = computeDailyLifeWordCount(item);
  const declaredWords = item.stimulus.word_count;
  if (actualWords > 0 && Math.abs(actualWords - declaredWords) / actualWords > 0.1) {
    issues.push({
      severity: "error",
      file: filePath,
      line: resolveYamlPathLine(doc, lineCounter, ["stimulus", "word_count"]),
      code: "rdl_word_count_mismatch",
      message: `Declared word_count (${declaredWords}) differs by >10% from computed count (${actualWords}).`,
    });
  }

  validateMcqQuestions(item.questions, filePath, doc, lineCounter, issues);
}

function estimateTargetParagraph(
  question: McqQuestion,
  paragraphs: readonly string[],
): number | null {
  const explicitMatch = question.stem.match(/paragraph\s+(\d+)/i);
  if (explicitMatch && explicitMatch[1]) {
    const idx = Number.parseInt(explicitMatch[1], 10) - 1;
    if (idx >= 0 && idx < paragraphs.length) {
      return idx;
    }
  }

  if (question.highlight) {
    const needle = question.highlight.start_phrase;
    const foundIdx = paragraphs.findIndex((p) => p.includes(needle));
    if (foundIdx >= 0) {
      return foundIdx;
    }
  }

  const answerText = question.options[question.answer];
  const keywords = `${question.stem} ${answerText}`
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 5);
  if (keywords.length === 0) {
    return null;
  }

  let bestIdx: number | null = null;
  let bestHits = 0;
  paragraphs.forEach((p, idx) => {
    const lowerP = p.toLowerCase();
    let hits = 0;
    for (const kw of keywords) {
      if (lowerP.includes(kw)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestIdx = idx;
    }
  });
  return bestHits > 0 ? bestIdx : null;
}

function validateAcademicPassage(
  item: AcademicPassageItem,
  filePath: string,
  doc: Document.Parsed,
  lineCounter: LineCounter,
  issues: ValidationIssue[],
): void {
  const passageLine = resolveYamlPathLine(doc, lineCounter, ["passage"]);
  const words = countWords(item.passage);
  if (words < 150 || words > 260) {
    issues.push({
      severity: "error",
      file: filePath,
      line: passageLine,
      code: "rap_word_count_out_of_bounds",
      message: `Academic Passage word count ${words} is outside allowed bounds [150, 260].`,
    });
  }

  if (item.questions.length !== 5) {
    issues.push({
      severity: "warning",
      file: filePath,
      line: resolveYamlPathLine(doc, lineCounter, ["questions"]),
      code: "rap_non_standard_question_count",
      message: `Academic Passage has ${item.questions.length} questions (5 expected for mocks).`,
    });
  }

  const mainIdeaCount = item.questions.filter((q) => q.subtype === "main_idea").length;
  if (mainIdeaCount > 1) {
    issues.push({
      severity: "error",
      file: filePath,
      line: resolveYamlPathLine(doc, lineCounter, ["questions"]),
      code: "rap_multiple_main_idea",
      message: `Academic Passage allows at most 1 main_idea question, found ${mainIdeaCount}.`,
    });
  }

  item.questions.forEach((q, qIdx) => {
    if (q.highlight) {
      const startIdx = item.passage.indexOf(q.highlight.start_phrase);
      const endIdx = item.passage.indexOf(q.highlight.end_phrase, Math.max(0, startIdx));
      if (startIdx < 0 || endIdx < 0) {
        issues.push({
          severity: "error",
          file: filePath,
          line: resolveYamlPathLine(doc, lineCounter, ["questions", qIdx, "highlight"]),
          code: "rap_highlight_not_found",
          message: `Question ${q.id}: highlight span not found verbatim in passage.`,
        });
      }
    }
  });

  // Warn if q2..qN follow passage order monotonically
  const paragraphs = item.passage
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (paragraphs.length >= 2 && item.questions.length >= 3) {
    const targeted = item.questions
      .slice(1)
      .map((q) => estimateTargetParagraph(q, paragraphs))
      .filter((idx): idx is number => idx !== null);

    if (targeted.length >= 3) {
      let nonDecreasing = true;
      for (let i = 1; i < targeted.length; i += 1) {
        if ((targeted[i] ?? 0) < (targeted[i - 1] ?? 0)) {
          nonDecreasing = false;
          break;
        }
      }
      const firstP = targeted[0] ?? 0;
      const lastP = targeted[targeted.length - 1] ?? 0;
      if (nonDecreasing && lastP > firstP) {
        issues.push({
          severity: "warning",
          file: filePath,
          line: resolveYamlPathLine(doc, lineCounter, ["questions"]),
          code: "rap_ascending_question_order",
          message: `Questions q2-q${item.questions.length} appear to follow passage paragraph order (${targeted.map((p) => p + 1).join(" -> ")}); shuffle question order.`,
        });
      }
    }
  }

  validateMcqQuestions(item.questions, filePath, doc, lineCounter, issues);
}

function multisetKey(items: readonly string[]): string {
  return [...items].sort().join("\u0000");
}

function validateBuildASentence(
  item: BuildASentenceItem,
  filePath: string,
  doc: Document.Parsed,
  lineCounter: LineCounter,
  issues: ValidationIssue[],
): void {
  const slotCount = item.template.filter((entry) => entry === "_").length;
  if (slotCount !== item.answer.length) {
    issues.push({
      severity: "error",
      file: filePath,
      line: resolveYamlPathLine(doc, lineCounter, ["answer"]),
      code: "bas_slot_count_mismatch",
      message: `Template has ${slotCount} "_" slots, but answer has ${item.answer.length} chunks.`,
    });
  }

  const combinedExpected = [...item.answer, ...item.distractors];
  if (multisetKey(item.chunks) !== multisetKey(combinedExpected)) {
    issues.push({
      severity: "error",
      file: filePath,
      line: resolveYamlPathLine(doc, lineCounter, ["chunks"]),
      code: "bas_chunk_multiset_mismatch",
      message: "chunks must equal answer union distractors as a multiset.",
    });
  }

  const answerKey = multisetKey(item.answer);
  item.alternate_answers.forEach((alt, idx) => {
    if (multisetKey(alt) !== answerKey) {
      issues.push({
        severity: "error",
        file: filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["alternate_answers", idx]),
        code: "bas_alternate_multiset_mismatch",
        message: `alternate_answers[${idx}] must use the exact same chunk multiset as answer.`,
      });
    }
  });

  if (item.distractors.length > 2 || (item.distractors.length === 2 && item.difficulty < 5)) {
    issues.push({
      severity: "warning",
      file: filePath,
      line: resolveYamlPathLine(doc, lineCounter, ["distractors"]),
      code: "bas_distractor_count",
      message: `Expected 0 distractors (authentic 2026 format) or 1 legacy distractor, found ${item.distractors.length}.`,
    });
  }
}

function validateInterview(
  item: InterviewItem,
  filePath: string,
  doc: Document.Parsed,
  lineCounter: LineCounter,
  issues: ValidationIssue[],
): void {
  item.questions.forEach((q, idx) => {
    const qLine = resolveYamlPathLine(doc, lineCounter, ["questions", idx]);
    if (q.n !== idx + 1) {
      issues.push({
        severity: "error",
        file: filePath,
        line: qLine,
        code: "int_question_numbering",
        message: `Question at index ${idx} must have n: ${idx + 1}, found ${q.n}.`,
      });
    }
    if (q.audio !== undefined && q.audio !== null) {
      issues.push({
        severity: "error",
        file: filePath,
        line: qLine,
        code: "int_audio_not_supported_v1",
        message: "Interview question audio field must be null or omitted in v1.",
      });
    }
  });

  const expectedOrder: Array<readonly string[]> = [
    ["personal"],
    ["experience"],
    ["opinion"],
    ["societal", "hypothetical", "prediction"],
  ];

  item.questions.forEach((q, idx) => {
    const allowed = expectedOrder[idx] ?? [];
    if (!allowed.includes(q.function)) {
      issues.push({
        severity: "error",
        file: filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["questions", idx, "function"]),
        code: "int_function_progression",
        message: `Question ${q.n} function "${q.function}" violates progression (expected ${allowed.join("/")}).`,
      });
    }
  });
}

function validateReadingComposition(
  moduleIds: readonly string[],
  slots: readonly ReadingCompositionSlot[],
  itemMap: ReadonlyMap<string, ValidatedItemRecord>,
  mockFile: string,
  doc: Document.Parsed,
  lineCounter: LineCounter,
  modulePath: string[],
  issues: ValidationIssue[],
): void {
  const expectedTotal = slots.reduce((sum, slot) => sum + slot.count, 0);
  const line = resolveYamlPathLine(doc, lineCounter, modulePath);
  if (moduleIds.length !== expectedTotal) {
    issues.push({
      severity: "error",
      file: mockFile,
      line,
      code: "mock_module_count_mismatch",
      message: `${modulePath.join(".")} has ${moduleIds.length} items, blueprint expects ${expectedTotal}.`,
    });
    return;
  }

  // Match each blueprint slot against available items in moduleIds
  const remaining = [...moduleIds];
  for (const slot of slots) {
    let matched = 0;
    for (let i = remaining.length - 1; i >= 0 && matched < slot.count; i -= 1) {
      const id = remaining[i] ?? "";
      const record = itemMap.get(id);
      if (!record) continue;
      const item = record.item;
      if (item.type !== slot.type) continue;
      if (item.type === "daily_life" && slot.variants && !slot.variants.includes(item.variant)) {
        continue;
      }
      if (
        item.type === "academic_passage" &&
        slot.questions &&
        item.questions.length !== slot.questions
      ) {
        continue;
      }
      remaining.splice(i, 1);
      matched += 1;
    }
    if (matched < slot.count) {
      issues.push({
        severity: "error",
        file: mockFile,
        line,
        code: "mock_blueprint_slot_unfilled",
        message: `${modulePath.join(".")} is missing ${slot.count - matched} item(s) matching ${slot.type}${slot.variants ? ` (${slot.variants.join("/")})` : ""}.`,
      });
    }
  }
}

function checkDifficultyBand(
  ids: readonly string[],
  itemMap: ReadonlyMap<string, ValidatedItemRecord>,
  minMean: number,
  maxMean: number,
  label: string,
  mockFile: string,
  line: number,
  issues: ValidationIssue[],
): void {
  const diffs = ids
    .map((id) => itemMap.get(id)?.item.difficulty)
    .filter((d): d is 1 | 2 | 3 | 4 | 5 => d !== undefined);
  if (diffs.length === 0) return;
  const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  if (mean < minMean || mean > maxMean) {
    issues.push({
      severity: "warning",
      file: mockFile,
      line,
      code: "mock_difficulty_band_warning",
      message: `${label} mean difficulty ${mean.toFixed(2)} is outside recommended [${minMean}, ${maxMean}].`,
    });
  }
}

function extractItemComparisonText(item: Item): string {
  switch (item.type) {
    case "complete_the_words":
      return parseCtwText(item.text).plainText;
    case "daily_life":
      return [
        item.stimulus.render.title ?? "",
        item.stimulus.render.body ?? "",
        ...(item.stimulus.render.messages?.map((m) => m.text) ?? []),
      ].join(" ");
    case "academic_passage":
      return `${item.title} ${item.passage}`;
    case "build_a_sentence":
      return `${item.speaker_a.line} ${item.template.join(" ")} ${item.answer.join(" ")}`;
    case "write_email":
      return `${item.situation} ${item.goals.join(" ")}`;
    case "academic_discussion":
      return `${item.professor.post} ${item.students.map((s) => s.post).join(" ")}`;
    case "interview":
      return `${item.scenario} ${item.questions.map((q) => q.text).join(" ")}`;
  }
}

function buildShingles(text: string, size = 5): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length < size) {
    return new Set(tokens.length > 0 ? [tokens.join(" ")] : []);
  }
  const shingles = new Set<string>();
  for (let i = 0; i <= tokens.length - size; i += 1) {
    shingles.add(tokens.slice(i, i + size).join(" "));
  }
  return shingles;
}

function jaccardSimilarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const val of a) {
    if (b.has(val)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Validate all configs, items, mocks, coverage, near-duplicates, and answer balance
 * across a raw YAML content bank without touching the filesystem.
 */
export function validateContentBank(bank: RawContentBank): ContentValidationReport {
  const issues: ValidationIssue[] = [];

  const blueprintParsed = bank.blueprint
    ? parseAndValidateYaml(bank.blueprint.content, bank.blueprint.filePath, BlueprintConfigSchema)
    : null;
  const scoringParsed = bank.scoring
    ? parseAndValidateYaml(bank.scoring.content, bank.scoring.filePath, ScoringConfigSchema)
    : null;
  const difficultyParsed = bank.difficulty
    ? parseAndValidateYaml(
        bank.difficulty.content,
        bank.difficulty.filePath,
        DifficultyConfigSchema,
      )
    : null;
  const graderParsed = bank.grader
    ? parseAndValidateYaml(bank.grader.content, bank.grader.filePath, GraderConfigSchema)
    : null;

  for (const parsed of [blueprintParsed, scoringParsed, difficultyParsed, graderParsed]) {
    if (parsed) issues.push(...parsed.issues);
  }

  const blueprint = blueprintParsed?.data ?? null;
  const scoring = scoringParsed?.data ?? null;
  const difficulty = difficultyParsed?.data ?? null;
  const grader = graderParsed?.data ?? null;

  const items: ValidatedItemRecord[] = [];
  const seenIds = new Map<string, string>();

  for (const rawFile of bank.items) {
    const parsed = parseAndValidateYaml(rawFile.content, rawFile.filePath, ItemSchema);
    if (parsed.issues.length > 0 || !parsed.data || !parsed.doc) {
      issues.push(...parsed.issues);
      continue;
    }

    const item = parsed.data;
    const { doc, lineCounter } = parsed;

    // Re-validate strict schema matching the discriminator explicitly
    const strictCheck = ITEM_SCHEMA_BY_TYPE[item.type].safeParse(item);
    if (!strictCheck.success) {
      for (const zIssue of strictCheck.error.issues) {
        issues.push({
          severity: "error",
          file: rawFile.filePath,
          line: resolveYamlPathLine(doc, lineCounter, zIssue.path),
          code: "schema_validation_error",
          message: `${zIssue.path.join(".")}: ${zIssue.message}`,
        });
      }
      continue;
    }

    const expectedPrefix = TASK_TYPE_PREFIX[item.type];
    if (!item.id.startsWith(`${expectedPrefix}-`)) {
      issues.push({
        severity: "error",
        file: rawFile.filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["id"]),
        code: "item_id_prefix_mismatch",
        message: `Item type "${item.type}" requires ID prefix "${expectedPrefix}-", found "${item.id}".`,
      });
    }

    const fileBase = basenameNoExt(rawFile.filePath);
    if (fileBase !== item.id) {
      issues.push({
        severity: "error",
        file: rawFile.filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["id"]),
        code: "filename_id_mismatch",
        message: `Filename "${fileBase}.yaml" must match item id "${item.id}".`,
      });
    }

    const prevFile = seenIds.get(item.id);
    if (prevFile) {
      issues.push({
        severity: "error",
        file: rawFile.filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["id"]),
        code: "duplicate_item_id",
        message: `Duplicate item id "${item.id}" (already defined in ${prevFile}).`,
      });
    } else {
      seenIds.set(item.id, rawFile.filePath);
    }

    switch (item.type) {
      case "complete_the_words":
        validateCompleteTheWords(item, rawFile.filePath, doc, lineCounter, issues);
        break;
      case "daily_life":
        validateDailyLife(item, rawFile.filePath, doc, lineCounter, issues);
        break;
      case "academic_passage":
        validateAcademicPassage(item, rawFile.filePath, doc, lineCounter, issues);
        break;
      case "build_a_sentence":
        validateBuildASentence(item, rawFile.filePath, doc, lineCounter, issues);
        break;
      case "write_email":
      case "academic_discussion":
        break;
      case "interview":
        validateInterview(item, rawFile.filePath, doc, lineCounter, issues);
        break;
    }

    items.push({ item, filePath: rawFile.filePath, doc, lineCounter });
  }

  const itemMap = new Map(items.map((rec) => [rec.item.id, rec]));
  const mocks: ValidatedMockRecord[] = [];
  const seenMockIds = new Map<string, string>();

  for (const rawMock of bank.mocks) {
    const parsed = parseAndValidateYaml(rawMock.content, rawMock.filePath, MockDefinitionSchema);
    if (parsed.issues.length > 0 || !parsed.data || !parsed.doc) {
      issues.push(...parsed.issues);
      continue;
    }

    const mock = parsed.data;
    const { doc, lineCounter } = parsed;

    const fileBase = basenameNoExt(rawMock.filePath);
    if (fileBase !== mock.id) {
      issues.push({
        severity: "error",
        file: rawMock.filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["id"]),
        code: "mock_filename_id_mismatch",
        message: `Mock filename "${fileBase}.yaml" must match mock id "${mock.id}".`,
      });
    }

    const prevMock = seenMockIds.get(mock.id);
    if (prevMock) {
      issues.push({
        severity: "error",
        file: rawMock.filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["id"]),
        code: "duplicate_mock_id",
        message: `Duplicate mock id "${mock.id}" (already defined in ${prevMock}).`,
      });
    } else {
      seenMockIds.set(mock.id, rawMock.filePath);
    }

    if (blueprint && mock.blueprint !== blueprint.id) {
      issues.push({
        severity: "error",
        file: rawMock.filePath,
        line: resolveYamlPathLine(doc, lineCounter, ["blueprint"]),
        code: "mock_unknown_blueprint",
        message: `Mock references blueprint "${mock.blueprint}", active blueprint is "${blueprint.id}".`,
      });
    }

    if (mock.kind === "fixed") {
      const checkRef = (
        id: string,
        expectedType: TaskType,
        path: Array<string | number>,
      ): void => {
        const rec = itemMap.get(id);
        const line = resolveYamlPathLine(doc, lineCounter, path);
        if (!rec) {
          issues.push({
            severity: "error",
            file: rawMock.filePath,
            line,
            code: "mock_missing_item",
            message: `Referenced item "${id}" does not exist or failed validation.`,
          });
          return;
        }
        if (!rec.item.reviewed) {
          issues.push({
            severity: "error",
            file: rawMock.filePath,
            line,
            code: "mock_unreviewed_item",
            message: `Referenced item "${id}" has reviewed: false and cannot enter a mock.`,
          });
        }
        if (rec.item.type !== expectedType) {
          issues.push({
            severity: "error",
            file: rawMock.filePath,
            line,
            code: "mock_wrong_item_type",
            message: `Referenced item "${id}" has type "${rec.item.type}", expected "${expectedType}".`,
          });
        }
      };

      const allReferenced: Array<{ id: string; path: Array<string | number> }> = [];
      mock.sections.reading.router.forEach((id, i) =>
        allReferenced.push({ id, path: ["sections", "reading", "router", i] }),
      );
      mock.sections.reading.stage2_lower.forEach((id, i) =>
        allReferenced.push({ id, path: ["sections", "reading", "stage2_lower", i] }),
      );
      mock.sections.reading.stage2_upper.forEach((id, i) =>
        allReferenced.push({ id, path: ["sections", "reading", "stage2_upper", i] }),
      );
      mock.sections.writing.build_a_sentence.forEach((id, i) =>
        allReferenced.push({ id, path: ["sections", "writing", "build_a_sentence", i] }),
      );
      allReferenced.push({
        id: mock.sections.writing.email,
        path: ["sections", "writing", "email"],
      });
      allReferenced.push({
        id: mock.sections.writing.academic_discussion,
        path: ["sections", "writing", "academic_discussion"],
      });
      allReferenced.push({
        id: mock.sections.speaking.interview,
        path: ["sections", "speaking", "interview"],
      });

      const usedInMock = new Set<string>();
      for (const ref of allReferenced) {
        if (usedInMock.has(ref.id)) {
          issues.push({
            severity: "error",
            file: rawMock.filePath,
            line: resolveYamlPathLine(doc, lineCounter, ref.path),
            code: "mock_duplicate_item_reference",
            message: `Item "${ref.id}" is repeated within mock "${mock.id}".`,
          });
        }
        usedInMock.add(ref.id);
      }

      for (const id of mock.sections.reading.router) {
        const rec = itemMap.get(id);
        if (!rec) {
          checkRef(id, "complete_the_words", ["sections", "reading", "router"]);
        } else if (!rec.item.reviewed) {
          checkRef(id, rec.item.type, ["sections", "reading", "router"]);
        }
      }
      for (const id of mock.sections.reading.stage2_lower) {
        const rec = itemMap.get(id);
        if (!rec || !rec.item.reviewed) {
          checkRef(id, rec?.item.type ?? "complete_the_words", [
            "sections",
            "reading",
            "stage2_lower",
          ]);
        }
      }
      for (const id of mock.sections.reading.stage2_upper) {
        const rec = itemMap.get(id);
        if (!rec || !rec.item.reviewed) {
          checkRef(id, rec?.item.type ?? "complete_the_words", [
            "sections",
            "reading",
            "stage2_upper",
          ]);
        }
      }

      const readingAll = new Set([
        ...mock.sections.reading.router,
        ...mock.sections.reading.stage2_lower,
        ...mock.sections.reading.stage2_upper,
      ]);
      for (const unscoredId of mock.sections.reading.unscored) {
        if (!readingAll.has(unscoredId)) {
          issues.push({
            severity: "error",
            file: rawMock.filePath,
            line: resolveYamlPathLine(doc, lineCounter, ["sections", "reading", "unscored"]),
            code: "mock_unscored_not_in_reading",
            message: `Unscored item "${unscoredId}" is not in any Reading module of mock "${mock.id}".`,
          });
        }
      }

      mock.sections.writing.build_a_sentence.forEach((id, i) =>
        checkRef(id, "build_a_sentence", ["sections", "writing", "build_a_sentence", i]),
      );
      checkRef(mock.sections.writing.email, "write_email", ["sections", "writing", "email"]);
      checkRef(mock.sections.writing.academic_discussion, "academic_discussion", [
        "sections",
        "writing",
        "academic_discussion",
      ]);
      checkRef(mock.sections.speaking.interview, "interview", [
        "sections",
        "speaking",
        "interview",
      ]);

      if (blueprint) {
        validateReadingComposition(
          mock.sections.reading.router,
          blueprint.reading.modules.router.composition,
          itemMap,
          rawMock.filePath,
          doc,
          lineCounter,
          ["sections", "reading", "router"],
          issues,
        );
        validateReadingComposition(
          mock.sections.reading.stage2_lower,
          blueprint.reading.modules.stage2.composition,
          itemMap,
          rawMock.filePath,
          doc,
          lineCounter,
          ["sections", "reading", "stage2_lower"],
          issues,
        );
        validateReadingComposition(
          mock.sections.reading.stage2_upper,
          blueprint.reading.modules.stage2.composition,
          itemMap,
          rawMock.filePath,
          doc,
          lineCounter,
          ["sections", "reading", "stage2_upper"],
          issues,
        );

        const basCount =
          blueprint.writing.tasks.find((t) => t.type === "build_a_sentence")?.count ?? 10;
        if (mock.sections.writing.build_a_sentence.length !== basCount) {
          issues.push({
            severity: "error",
            file: rawMock.filePath,
            line: resolveYamlPathLine(doc, lineCounter, [
              "sections",
              "writing",
              "build_a_sentence",
            ]),
            code: "mock_bas_count_mismatch",
            message: `Mock has ${mock.sections.writing.build_a_sentence.length} BaS items, blueprint expects ${basCount}.`,
          });
        }
      }

      checkDifficultyBand(
        mock.sections.reading.router,
        itemMap,
        2.5,
        3.5,
        "reading.router",
        rawMock.filePath,
        resolveYamlPathLine(doc, lineCounter, ["sections", "reading", "router"]),
        issues,
      );
      checkDifficultyBand(
        mock.sections.reading.stage2_lower,
        itemMap,
        1.0,
        3.0,
        "reading.stage2_lower",
        rawMock.filePath,
        resolveYamlPathLine(doc, lineCounter, ["sections", "reading", "stage2_lower"]),
        issues,
      );
      checkDifficultyBand(
        mock.sections.reading.stage2_upper,
        itemMap,
        3.5,
        5.0,
        "reading.stage2_upper",
        rawMock.filePath,
        resolveYamlPathLine(doc, lineCounter, ["sections", "reading", "stage2_upper"]),
        issues,
      );
    }

    mocks.push({ mock, filePath: rawMock.filePath, doc, lineCounter });
  }

  // Coverage report & answer-position balance & near-duplicate scan
  const coverage = emptyCoverageMatrix();
  const answerBalance: AnswerBalanceMap = {
    daily_life: { A: 0, B: 0, C: 0, D: 0 },
    academic_passage: { A: 0, B: 0, C: 0, D: 0 },
  };
  const shinglesByType = new Map<
    TaskType,
    Array<{ id: string; filePath: string; shingles: Set<string> }>
  >();

  for (const rec of items) {
    const { item } = rec;
    const diff = item.difficulty as 1 | 2 | 3 | 4 | 5;
    coverage[item.type][diff] += 1;

    if (item.type === "daily_life" || item.type === "academic_passage") {
      for (const q of item.questions) {
        answerBalance[item.type][q.answer] += 1;
      }
    }

    const shingles = buildShingles(extractItemComparisonText(item));
    const bucket = shinglesByType.get(item.type) ?? [];
    for (const existing of bucket) {
      if (jaccardSimilarity(shingles, existing.shingles) > 0.9) {
        issues.push({
          severity: "warning",
          file: rec.filePath,
          line: 1,
          code: "near_duplicate_item",
          message: `Item "${item.id}" is >90% text-similar to "${existing.id}" (${existing.filePath}).`,
        });
      }
    }
    bucket.push({ id: item.id, filePath: rec.filePath, shingles });
    shinglesByType.set(item.type, bucket);
  }

  const coverageGaps: string[] = [];
  for (const type of TASK_TYPES) {
    const counts = coverage[type];
    const total = counts[1] + counts[2] + counts[3] + counts[4] + counts[5];
    if (total === 0) {
      coverageGaps.push(`${type}: 0 items in bank.`);
    }
  }

  for (const mcqType of ["daily_life", "academic_passage"] as const) {
    const dist = answerBalance[mcqType];
    const total = dist.A + dist.B + dist.C + dist.D;
    if (total >= 8) {
      for (const key of ["A", "B", "C", "D"] as const) {
        const share = dist[key] / total;
        if (share > 0.35) {
          issues.push({
            severity: "warning",
            file: "content/items",
            line: 1,
            code: "answer_position_imbalance",
            message: `${mcqType} answer key "${key}" appears ${dist[key]}/${total} (${(share * 100).toFixed(1)}% > 35%).`,
          });
        }
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    issues,
    errorCount,
    warningCount,
    configs: { blueprint, scoring, difficulty, grader },
    items,
    mocks,
    coverage,
    coverageGaps,
    answerBalance,
  };
}
