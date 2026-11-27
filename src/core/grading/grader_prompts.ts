import type { AnchorItem } from "../schemas/schema_grader";
import type {
  DiscussionGradeInput,
  EmailGradeInput,
  InterviewGradeInput,
  TutorQuestionInput,
} from "./grader_port";
import {
  DISCUSSION_RUBRIC_TEXT,
  EMAIL_RUBRIC_TEXT,
  INTERVIEW_RUBRIC_TEXT,
} from "./grader_rubrics";

/** Current prompt template version included in audit logs and cache keys. */
export const PROMPT_VERSION = "v2";

/** Shared system instruction template from `BUILD.md` Appendix B. */
export const SYSTEM_GRADER_INSTRUCTION = [
  "You are a certified, fair, and well-calibrated TOEFL iBT rater and an experienced",
  "writing/speaking teacher. You score responses to the 2026 TOEFL iBT {TASK_NAME} task on the",
  "official 0-5 holistic scale, using the scoring guide provided below. You are balanced:",
  "you do not inflate scores, and you do not deflate scores either. You do not reward length",
  "for its own sake, and you do not penalise a response for a reasonable opinion you disagree",
  "with. Account for authentic timed first-draft test conditions (7 min email, 10 min",
  "discussion, 45s speaking): minor isolated typos or non-impeding slips do not disqualify",
  "a response from 4 or 5 when communicative effectiveness, elaboration, and language range",
  "genuinely meet that level's descriptor. A 5 must still clearly meet the top descriptor.",
  "",
  "Then you give teacher feedback: quote every real error exactly as written, say what is",
  "wrong, and give a corrected version. Do not flatter. Do not invent errors. Keep each",
  "explanation to one sentence. Prioritise the changes that would raise the score most.",
  "",
  "If asked for a model answer, rewrite the learner's response at the top level (score 5,",
  "TOEFL band 6), keeping their ideas and position where possible, within the task's",
  "realistic length (email ~ 120-170 words; discussion ~ 120-180 words; interview ~ 100-130",
  "spoken words).",
  "",
  "Return ONLY JSON matching the provided schema.",
].join("\n");

/** Substitute `{TASK_NAME}` into `SYSTEM_GRADER_INSTRUCTION`. */
export function formatSystemGraderInstruction(taskName: string): string {
  return SYSTEM_GRADER_INSTRUCTION.replace("{TASK_NAME}", taskName);
}

function countRoughWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function formatDurationLabel(ms: number | undefined): string {
  if (ms === undefined || ms <= 0) {
    return "unknown time";
  }
  const totalSeconds = Math.round(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}m ${secs}s`;
}

function selectAnchors(
  anchors: AnchorItem[] | undefined,
  taskType: AnchorItem["task_type"],
  excludeItemId: string,
  limit = 3,
): AnchorItem[] {
  if (!anchors || anchors.length === 0) {
    return [];
  }
  const eligible = anchors.filter(
    (anchor) => anchor.task_type === taskType && anchor.item_id !== excludeItemId,
  );
  if (eligible.length === 0) {
    return [];
  }
  // Prefer one top (5), one mid (3), and one boundary (4) anchor when available.
  const picked: AnchorItem[] = [];
  for (const targetScore of [5, 3, 4, 2, 1]) {
    if (picked.length >= limit) break;
    const match = eligible.find(
      (anchor) => anchor.human_score === targetScore && !picked.includes(anchor),
    );
    if (match) picked.push(match);
  }
  for (const anchor of eligible) {
    if (picked.length >= limit) break;
    if (!picked.includes(anchor)) picked.push(anchor);
  }
  return picked;
}

function formatAnchorSection(anchors: AnchorItem[]): string {
  if (anchors.length === 0) {
    return "CALIBRATION EXAMPLES:\n(None provided.)";
  }
  const blocks = anchors.map((anchor, index) => {
    const qNote = anchor.question_n ? ` (Q${anchor.question_n})` : "";
    return [
      `ANCHOR ${index + 1} [item=${anchor.item_id}${qNote}, score=${anchor.human_score}]:`,
      `Response: """${anchor.response_text}"""`,
      `Rationale: ${anchor.rationale}`,
    ].join("\n");
  });
  return `CALIBRATION EXAMPLES:\n${blocks.join("\n\n")}`;
}

/** Build the user prompt for grading a Write an Email response. */
export function buildEmailPrompt(input: EmailGradeInput, anchors?: AnchorItem[]): string {
  const { item, responseText, timeUsedMs } = input;
  const wordCount = countRoughWords(responseText);
  const selectedAnchors = selectAnchors(anchors, "write_email", item.id);

  return [
    "SCORING GUIDE (Write an Email, 0-5):",
    EMAIL_RUBRIC_TEXT,
    "",
    formatAnchorSection(selectedAnchors),
    "",
    "TASK SHOWN TO THE TEST TAKER:",
    `Situation: ${item.situation}`,
    `Recipient: ${item.recipient} (relationship: ${item.relationship})  Subject: ${item.subject}`,
    "Goals:",
    `1. ${item.goals[0]}`,
    `2. ${item.goals[1]}`,
    `3. ${item.goals[2]}`,
    `Item-specific grading notes: ${item.grading_notes}`,
    `Time limit: ${Math.round(item.time_limit_s / 60)} min. Expected register: ${item.register}.`,
    "",
    `TEST TAKER'S RESPONSE (${wordCount} words, written in ${formatDurationLabel(timeUsedMs)}):`,
    "<<<",
    responseText,
    ">>>",
    "",
    "Instructions:",
    "1. Fill task_checklist with one entry per goal (met yes/partly/no + evidence quote).",
    "2. Fill structure_check (greeting, purpose_statement, request, closing, register).",
    "3. Decide rubric_score holistically. If genuinely torn between two adjacent levels, record",
    "   borderline (lower/upper) and select the level whose holistic descriptor and overall",
    "   communicative effectiveness best fit the response—do not default downward automatically.",
    "4. List all genuine errors with exact verbatim quotes from the response.",
    "5. Give strengths (max 3, concrete), priorities (1-3), rater_notes, and model_answer.",
  ].join("\n");
}

/** Build the user prompt for grading an Academic Discussion response. */
export function buildDiscussionPrompt(
  input: DiscussionGradeInput,
  anchors?: AnchorItem[],
): string {
  const { item, responseText, timeUsedMs } = input;
  const wordCount = countRoughWords(responseText);
  const selectedAnchors = selectAnchors(anchors, "academic_discussion", item.id);

  return [
    "SCORING GUIDE (Write for an Academic Discussion, 0-5):",
    DISCUSSION_RUBRIC_TEXT,
    "",
    formatAnchorSection(selectedAnchors),
    "",
    "TASK SHOWN TO THE TEST TAKER:",
    `Course: ${item.course}`,
    `Professor (${item.professor.name}): ${item.professor.post}`,
    `Classmate 1 (${item.students[0].name}): ${item.students[0].post}`,
    `Classmate 2 (${item.students[1].name}): ${item.students[1].post}`,
    `Ideas already used by classmates: ${item.ideas_already_used.join("; ")}`,
    `Item-specific grading notes: ${item.grading_notes}`,
    `Min words: ${item.min_words}. Time limit: ${Math.round(item.time_limit_s / 60)} minutes.`,
    "",
    `TEST TAKER'S RESPONSE (${wordCount} words, written in ${formatDurationLabel(timeUsedMs)}):`,
    "<<<",
    responseText,
    ">>>",
    "",
    "Instructions:",
    "1. Fill task_checklist (addressing professor's question, reasoning, example, new idea).",
    "2. Fill contribution_check (opinion, reasoning, example, novelty vs classmates, evidence).",
    "   If the only support repeats a classmate's idea, cap rubric_score <= 3 and include an",
    "   error with category repetition_of_classmate.",
    "3. Decide rubric_score holistically. If genuinely torn between two adjacent levels, record",
    "   borderline (lower/upper) and select the level whose holistic descriptor and overall",
    "   communicative effectiveness best fit the response—do not default downward automatically.",
    "4. List all genuine errors with exact verbatim quotes from the response.",
    "5. Give strengths (max 3, concrete), priorities (1-3), rater_notes, and model_answer.",
  ].join("\n");
}

/** Build the user prompt for grading a single Take an Interview question response. */
export function buildInterviewPrompt(input: InterviewGradeInput, anchors?: AnchorItem[]): string {
  const { item, questionNumber, transcript, durationMs, transcriptOnly } = input;
  const question = item.questions.find((q) => q.n === questionNumber) ?? item.questions[0];
  const selectedAnchors = selectAnchors(anchors, "interview", item.id);
  const durationS = Math.round(durationMs / 1000);

  const audioDirective = transcriptOnly
    ? [
        "MODE: TRANSCRIPT-ONLY FALLBACK (audio unavailable).",
        "Do NOT judge pronunciation from audio. Set",
        "dimension_scores.pronunciation_intelligibility to null and note",
        "delivery.pronunciation_notes.",
      ].join("\n")
    : [
        "INTERVIEW AUDIO ANALYSIS DIRECTIVE:",
        "First produce a verbatim transcript in delivery.transcript including fillers (um, uh),",
        "repetitions, false starts, and pauses longer than 2 seconds as [pause Ns]. Judge",
        "pronunciation and prosody only from the audio; if audio quality prevents judgement,",
        "say so in delivery.pronunciation_notes and lower confidence. Do not penalise accent",
        "per se; penalise only reduced intelligibility.",
      ].join("\n");

  const transcriptBlock = transcript
    ? ["PROVIDED TRANSCRIPT:", "<<<", transcript, ">>>"].join("\n")
    : "Audio recording attached inline for verbatim transcription and evaluation.";

  return [
    "SCORING GUIDE (Take an Interview, 0-5):",
    INTERVIEW_RUBRIC_TEXT,
    "",
    formatAnchorSection(selectedAnchors),
    "",
    "TASK SHOWN TO THE TEST TAKER:",
    `Scenario: ${item.scenario}`,
    `Interviewer (${item.interviewer.name}) Question ${question.n} [${question.function}]:`,
    `"${question.text}"`,
    `Recording duration: ${durationS}s (limit ${item.response_time_s}s).`,
    `Item-specific grading notes: ${item.grading_notes}`,
    "",
    audioDirective,
    "",
    transcriptBlock,
    "",
    "Instructions:",
    "1. Fill task_checklist for relevance and development of the question.",
    "2. Populate delivery (transcript, words, words_per_minute, filler_count, long_pauses,",
    "   pronunciation_notes).",
    "3. Decide rubric_score holistically. If genuinely torn between two adjacent levels, record",
    "   borderline (lower/upper) and select the level whose holistic descriptor and overall",
    "   communicative effectiveness best fit the response—do not default downward automatically.",
    "4. List genuine language/delivery errors with exact quotes from delivery.transcript.",
    "5. Give strengths (max 3), priorities (1-3), rater_notes, and model_answer.",
  ].join("\n");
}

/** Build the prompt for the "Explain more" AI tutor (`BUILD.md` §8.6). */
export function buildTutorPrompt(input: TutorQuestionInput): string {
  const parts: string[] = [
    "You are an expert, concise TOEFL iBT tutor helping a learner understand an item or",
    "graded response. Answer clearly in English without flattery.",
    "CRITICAL RULE: Never invent alternative correct answers that contradict the official",
    "item key. If you genuinely believe the official key contains an error, state that",
    'explicitly and advise the learner to use "Report item".',
    "",
    `ITEM (id=${input.item.id}, type=${input.item.type}, difficulty=${input.item.difficulty}):`,
    JSON.stringify(input.item, null, 2),
  ];

  if (input.objectiveKey) {
    parts.push("", "OFFICIAL KEY & EXPLANATION:", JSON.stringify(input.objectiveKey, null, 2));
  }

  if (input.learnerAnswer !== undefined) {
    parts.push("", "LEARNER'S ANSWER:", input.learnerAnswer);
  }

  if (input.gradeResult) {
    parts.push("", "GRADE RESULT:", JSON.stringify(input.gradeResult, null, 2));
  }

  if (input.history && input.history.length > 0) {
    parts.push(
      "",
      "CONVERSATION HISTORY:",
      ...input.history.map((turn) => `${turn.role.toUpperCase()}: ${turn.text}`),
    );
  }

  parts.push("", `LEARNER QUESTION: ${input.question}`);
  return parts.join("\n");
}
