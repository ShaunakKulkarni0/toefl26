import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { stringify } from "yaml";
import {
  TASK_TYPES,
  TASK_TYPE_PREFIX,
  TASK_TYPE_SUBDIR,
  type CefrLevel,
  type TaskType,
} from "../src/core/schemas";
import { createLogger } from "../src/core/logging/logger_structured";

const logger = createLogger("content:new");

const CEFR_BY_DIFFICULTY: Record<number, CefrLevel> = {
  1: "B1",
  2: "B2",
  3: "C1",
  4: "C1",
  5: "C2",
};

function parseArgs(argv: readonly string[]): { type: TaskType; difficulty: number } {
  let typeRaw: string | undefined;
  let diffRaw = "3";

  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--type" && argv[i + 1]) {
      typeRaw = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--difficulty" && argv[i + 1]) {
      diffRaw = argv[i + 1] ?? "3";
      i += 1;
    }
  }

  if (!typeRaw || !TASK_TYPES.includes(typeRaw as TaskType)) {
    console.error(
      `Usage: npm run content:new -- --type <${TASK_TYPES.join("|")}> [--difficulty 1..5]`,
    );
    process.exit(1);
  }

  const difficulty = Number.parseInt(diffRaw, 10);
  if (Number.isNaN(difficulty) || difficulty < 1 || difficulty > 5) {
    console.error("Difficulty must be an integer between 1 and 5.");
    process.exit(1);
  }

  return { type: typeRaw as TaskType, difficulty };
}

function nextItemId(dirPath: string, prefix: string): string {
  if (!existsSync(dirPath)) {
    return `${prefix}-0001`;
  }
  const files = readdirSync(dirPath);
  const regex = new RegExp(`^${prefix}-(\\d{4})\\.ya?ml$`);
  let maxNum = 0;
  for (const file of files) {
    const match = file.match(regex);
    if (match && match[1]) {
      maxNum = Math.max(maxNum, Number.parseInt(match[1], 10));
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}

function buildScaffold(id: string, type: TaskType, difficulty: number): Record<string, unknown> {
  const today = new Date().toISOString().slice(0, 10);
  const base = {
    id,
    type,
    version: 1,
    difficulty,
    cefr: CEFR_BY_DIFFICULTY[difficulty] ?? "C1",
    topic: { domain: "academic", subject: "replace_subject" },
    source: "original",
    reviewed: false,
    author: "human",
    created: today,
    notes: "Draft scaffolded via content:new",
  };

  switch (type) {
    case "complete_the_words":
      return {
        ...base,
        tags: ["ctw_content_word", "ctw_function_word"],
        title: null,
        text: "First sentence stays completely intact. Replace [[this]] second [[sentence]] with [[ten]] valid [[gaps]] in [[your]] final [[draft]] paragraph.",
      };
    case "daily_life":
      return {
        ...base,
        tags: ["detail", "purpose"],
        variant: "short",
        time_limit_s: 90,
        stimulus: {
          genre: "notice",
          render: { title: "Notice Title", body: "Replace with 15-70 word notice text." },
          word_count: 7,
        },
        questions: [
          {
            id: "q1",
            subtype: "purpose",
            stem: "Why was this notice posted?",
            options: { A: "Option A", B: "Option B", C: "Option C", D: "Option D" },
            answer: "A",
            explanation: "Explain why A is correct.",
            distractor_rationale: { B: "Wrong B", C: "Wrong C", D: "Wrong D" },
          },
          {
            id: "q2",
            subtype: "detail",
            stem: "What detail is stated in the notice?",
            options: { A: "Option A", B: "Option B", C: "Option C", D: "Option D" },
            answer: "B",
            explanation: "Explain why B is correct.",
            distractor_rationale: { A: "Wrong A", C: "Wrong C", D: "Wrong D" },
          },
        ],
      };
    case "academic_passage":
      return {
        ...base,
        tags: ["main_idea", "inference"],
        title: "Replace Passage Title",
        passage: "Replace with a 200-250 word expository passage in 2-3 paragraphs.",
        questions: [1, 2, 3, 4, 5].map((n) => ({
          id: `q${n}`,
          subtype: n === 1 ? "main_idea" : "detail",
          stem: `Question ${n} stem?`,
          options: { A: "Option A", B: "Option B", C: "Option C", D: "Option D" },
          answer: "A",
          explanation: "Explain why A is correct.",
          distractor_rationale: { B: "Wrong B", C: "Wrong C", D: "Wrong D" },
        })),
      };
    case "build_a_sentence":
      return {
        ...base,
        tags: ["bas_embedded_question"],
        speaker_a: { name: "Alex", line: "Prompt line from speaker A?" },
        speaker_b: { name: "You" },
        template: ["I think", "_", "_", "_", "today."],
        chunks: ["we", "can", "finish", "finishing"],
        answer: ["we", "can", "finish"],
        alternate_answers: [],
        distractors: ["finishing"],
        explanation: "Explain the target grammar rule.",
      };
    case "write_email":
      return {
        ...base,
        tags: ["email_request"],
        situation: "Describe the 60-90 word situation here.",
        category: "request",
        relationship: "professor",
        recipient: "Professor",
        to: "professor@university.edu",
        subject: "Replace subject",
        goals: ["Goal 1", "Goal 2", "Goal 3"],
        register: "formal",
        time_limit_s: 420,
        model_answers: [],
        grading_notes: "Describe what a score 5 response must include.",
      };
    case "academic_discussion":
      return {
        ...base,
        tags: ["acd_policy"],
        course: "Course Name",
        professor: { name: "Dr. Smith", post: "Professor discussion question?" },
        students: [
          { name: "Student A", post: "Student A viewpoint." },
          { name: "Student B", post: "Student B viewpoint." },
        ],
        min_words: 100,
        time_limit_s: 600,
        grading_notes: "Describe what a score 5 contribution requires.",
        ideas_already_used: ["Idea 1 (Student A)", "Idea 2 (Student B)"],
      };
    case "interview":
      return {
        ...base,
        tags: ["int_personal", "int_opinion"],
        scenario: "You have agreed to take part in a research study about ...",
        interviewer: { name: "Dr. Patel" },
        questions: [
          { n: 1, function: "personal", text: "Personal question?" },
          { n: 2, function: "experience", text: "Experience question?" },
          { n: 3, function: "opinion", text: "Opinion question?" },
          { n: 4, function: "societal", text: "Societal question?" },
        ],
        response_time_s: 45,
        grading_notes: "Describe what Q4 must address.",
      };
  }
}

function main(): void {
  const { type, difficulty } = parseArgs(process.argv.slice(2));
  const rootDir = resolve(process.cwd());
  const dirPath = join(rootDir, "content/items", TASK_TYPE_SUBDIR[type]);
  mkdirSync(dirPath, { recursive: true });

  const id = nextItemId(dirPath, TASK_TYPE_PREFIX[type]);
  const outFile = join(dirPath, `${id}.yaml`);
  const scaffold = buildScaffold(id, type, difficulty);
  writeFileSync(outFile, stringify(scaffold, { lineWidth: 95 }), "utf8");

  logger.info("Created item scaffold", { id, type, file: outFile });
}

main();
