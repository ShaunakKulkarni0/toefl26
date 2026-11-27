import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { GoogleGenAI } from "@google/genai";
import YAML from "yaml";
import {
  TASK_TYPE_PREFIX,
  TASK_TYPE_SUBDIR,
  validateContentBank,
  type CefrLevel,
  type Item,
  type TaskType,
  type ValidationIssue,
} from "@/core";
import { loadRawContentBankFromDisk } from "@/core/content/content_fs";

const DRAFT_ID_REGEX = /^[a-z]{3}-\d{4}$/;

/** Summary metadata and validation diagnostics for a draft YAML file under `content/drafts/`. */
export interface DraftItemEntry {
  id: string;
  filePath: string;
  taskType: TaskType | null;
  difficulty: number | null;
  subject: string | null;
  yaml: string;
  item: Item | null;
  issues: ValidationIssue[];
}

/** Input parameters for generating an unreviewed draft item. */
export interface GenerateDraftInput {
  taskType: TaskType;
  difficulty: 1 | 2 | 3 | 4 | 5;
  subject?: string;
  rootDir?: string;
}

/** Result returned after generating or saving a draft item. */
export interface DraftOperationResult {
  id: string;
  filePath: string;
  yaml: string;
  item: Item;
  issues: ValidationIssue[];
}

function assertValidDraftId(id: string): string {
  const trimmed = id.trim();
  if (!DRAFT_ID_REGEX.test(trimmed)) {
    throw new Error(`Invalid draft ID "${id}". Expected <prefix>-<4-digits>.`);
  }
  return trimmed;
}

function difficultyToCefr(difficulty: 1 | 2 | 3 | 4 | 5): CefrLevel {
  if (difficulty === 1) return "B1";
  if (difficulty === 2) return "B2";
  if (difficulty <= 4) return "C1";
  return "C2";
}

function collectHighestNumericSuffix(dirPath: string, prefix: string): number {
  if (!existsSync(dirPath)) return 0;
  let max = 0;
  const matcher = new RegExp(`^${prefix}-(\\d+)\\.ya?ml$`, "i");
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      max = Math.max(max, collectHighestNumericSuffix(full, prefix));
    } else if (entry.isFile()) {
      const m = entry.name.match(matcher);
      if (m?.[1]) {
        max = Math.max(max, Number.parseInt(m[1], 10));
      }
    }
  }
  return max;
}

function allocateNextItemId(taskType: TaskType, rootDir: string): string {
  const prefix = TASK_TYPE_PREFIX[taskType];
  const maxItems = collectHighestNumericSuffix(join(rootDir, "content/items"), prefix);
  const maxDrafts = collectHighestNumericSuffix(join(rootDir, "content/drafts"), prefix);
  const nextNum = Math.max(maxItems, maxDrafts) + 1;
  return `${prefix}-${String(nextNum).padStart(4, "0")}`;
}

function buildOfflineDraftObject(
  id: string,
  taskType: TaskType,
  difficulty: 1 | 2 | 3 | 4 | 5,
  subjectRaw?: string,
): Record<string, unknown> {
  const cefr = difficultyToCefr(difficulty);
  const today = new Date().toISOString().slice(0, 10);
  const subject =
    subjectRaw && subjectRaw.trim().length > 0
      ? subjectRaw
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, "_")
      : "urban_hydrology";
  const subjectLabel = subject.replace(/_/g, " ");

  const base = {
    id,
    type: taskType,
    version: 1,
    difficulty,
    cefr,
    topic: { domain: "academic" as const, subject },
    source: "llm_generated" as const,
    reviewed: false,
    author: "llm" as const,
    created: today,
  };

  switch (taskType) {
    case "complete_the_words":
      return {
        ...base,
        tags: ["ctw_content_word", "ctw_morphology", "ctw_function_word", "ctw_preposition"],
        title: null,
        text:
          `Municipal engineers study ${subjectLabel} carefully before expanding regional water ` +
          "infrastructure networks. When [[seasonal]] storms [[deliver]] heavy [[rainfall]], " +
          "permeable [[pavements]] absorb [[excess]] runoff [[before]] local [[channels]] overflow " +
          "[[along]] crowded [[urban]] streets [[across]] low neighborhoods. Careful sensor " +
          "monitoring helps city crews maintain retention basins smoothly throughout every season.",
        gap_tags: {
          0: ["ctw_morphology"],
          1: ["ctw_content_word"],
          2: ["ctw_content_word"],
          3: ["ctw_inflection"],
          4: ["ctw_content_word"],
          5: ["ctw_preposition"],
          6: ["ctw_inflection"],
          7: ["ctw_preposition"],
          8: ["ctw_content_word"],
          9: ["ctw_preposition"],
        },
      };

    case "daily_life":
      return {
        ...base,
        topic: { domain: "campus", subject },
        tags: ["purpose", "detail", "trap_updated_information"],
        variant: "short",
        time_limit_s: 90,
        stimulus: {
          genre: "notice",
          render: {
            title: `Workshop Update: ${subjectLabel}`,
            subtitle: "Academic Support Center",
            body:
              "Due to room repairs in Hall B, Thursday's peer review seminar will meet in " +
              "Library Room 305 from 3:00 PM to 4:30 PM. Printed handouts are no longer passed " +
              "out at the door; download worksheets beforehand.",
            footer: "Questions? Email support@oakridge.edu",
          },
          word_count: 49,
        },
        questions: [
          {
            id: "q1",
            subtype: "detail",
            stem: "Where will Thursday's seminar take place?",
            options: {
              A: "In Hall B",
              B: "In Library Room 305",
              C: "At the main support lobby",
              D: "Online via recorded video only",
            },
            answer: "B",
            explanation: "Room repairs moved the session from Hall B to Library Room 305.",
            distractor_rationale: {
              A: "Hall B is closed for room repairs.",
              C: "The support lobby is not listed as a meeting room.",
              D: "It remains an in-person seminar in Room 305.",
            },
            tags: ["detail", "trap_updated_information"],
          },
          {
            id: "q2",
            subtype: "next_action",
            stem: "What should participants do before arriving?",
            options: {
              A: "Wait for printed handouts at the door",
              B: "Reserve a laptop inside Hall B",
              C: "Download seminar worksheets in advance",
              D: "Arrive after 4:30 PM",
            },
            answer: "C",
            explanation: "Printed handouts are discontinued; attendees download worksheets ahead.",
            distractor_rationale: {
              A: "Printed handouts are no longer provided at the door.",
              B: "Hall B is under repair and laptops are not mentioned.",
              D: "4:30 PM is the end time of the session.",
            },
            tags: ["next_action"],
          },
        ],
      };

    case "academic_passage":
      return {
        ...base,
        tags: ["main_idea", "detail", "vocabulary_in_context", "inference", "negative_factual"],
        title: `Systems Perspectives on ${subjectLabel}`,
        passage:
          `Researchers investigating ${subjectLabel} increasingly combine long-term field ` +
          "measurements with controlled laboratory trials to test competing hypotheses cleanly. " +
          "Earlier descriptive surveys often recorded visible surface patterns while missing " +
          "subtle chemical feedback loops unfolding below ground. By deploying continuous " +
          "sensors across representative stations, modern teams capture rapid shifts during brief " +
          "weather anomalies that annual sampling visits formerly overlooked.\n\n" +
          "Midway through multi-year projects, analysts compare spatial datasets against historical " +
          "baselines preserved in university archives. Even modest variations in baseline calibration " +
          "can alter model projections markedly, prompting teams to verify instrument sensitivity " +
          "before publishing regional forecasts.\n\n" +
          "Ultimately, integrating automated sensor feeds with archival verification empowers " +
          "municipal planners to weigh protective interventions realistically. Rather than relying " +
          "on single-season snapshots, decision makers gain reliable evidence showing how resilient " +
          "systems respond under sustained pressure.",
        questions: [
          {
            id: "q1",
            subtype: "main_idea",
            stem: "What is the main focus of the passage?",
            highlight: null,
            options: {
              A: "Why field researchers no longer maintain historical university archives",
              B: "How combining continuous sensors with archival records improves scientific forecasts",
              C: "Why brief weather anomalies prevent laboratory trials from succeeding",
              D: "How planners replaced all field stations with annual visits",
            },
            answer: "B",
            explanation:
              "The passage traces how continuous sensors plus archival calibration improve predictions and planning.",
            distractor_rationale: {
              A: "Analysts actively compare sensor data against university archives.",
              C: "Continuous sensors successfully capture brief anomalies.",
              D: "Continuous monitoring improves upon annual visits rather than discarding stations.",
            },
            tags: ["main_idea"],
          },
          {
            id: "q2",
            subtype: "detail",
            stem: "According to paragraph 3, how do planners benefit from combined sensor and archival data?",
            highlight: null,
            options: {
              A: "They avoid funding any protective municipal interventions.",
              B: "They rely solely on quick single-season snapshots.",
              C: "They evaluate resilience using multi-year evidence rather than isolated snapshots.",
              D: "They eliminate the need to calibrate electronic instruments.",
            },
            answer: "C",
            explanation:
              "Paragraph 3 states integrated evidence replaces single-season snapshots so planners weigh resilience realistically.",
            distractor_rationale: {
              A: "The data helps weigh protective interventions, not eliminate them.",
              B: "It moves away from single-season snapshots.",
              D: "Paragraph 2 highlights checking instrument sensitivity.",
            },
            tags: ["detail"],
          },
          {
            id: "q3",
            subtype: "vocabulary_in_context",
            stem: 'The word "capturing" or "capture" in paragraph 1 is closest in meaning to',
            highlight: {
              start_phrase: "modern teams capture",
              end_phrase: "formerly overlooked.",
            },
            options: {
              A: "record",
              B: "delay",
              C: "conceal",
              D: "damage",
            },
            answer: "A",
            explanation:
              "Continuous sensors capture—detect and record—rapid shifts during short weather anomalies.",
            distractor_rationale: {
              B: "Sensors record events promptly rather than delaying them.",
              C: "Capturing uncovers shifts rather than concealing them.",
              D: "Sensors observe data without damaging anomalies.",
            },
            tags: ["vocabulary_in_context"],
          },
          {
            id: "q4",
            subtype: "negative_factual",
            stem: "According to paragraph 2, which factor can significantly shift model forecasts?",
            highlight: null,
            options: {
              A: "Only public budget votes",
              B: "Even small changes in baseline calibration",
              C: "Daily university library closures",
              D: "Removing all archive shelves",
            },
            answer: "B",
            explanation:
              "Paragraph 2 notes even modest variations in baseline calibration alter projections markedly.",
            distractor_rationale: {
              A: "Budget votes are not mentioned.",
              C: "Library closures are absent.",
              D: "Archives remain essential baselines.",
            },
            tags: ["detail"],
          },
          {
            id: "q5",
            subtype: "inference",
            stem: "Why did annual sampling visits fail to detect some short-term shifts according to paragraph 1?",
            highlight: null,
            options: {
              A: "Brief anomalies ended between widely spaced annual visits.",
              B: "Sensors shut down automatically during storms.",
              C: "Chemical loops only happened in laboratories.",
              D: "University archives forbade collecting field notes.",
            },
            answer: "A",
            explanation:
              "Infrequent annual visits missed rapid transient shifts that continuous sensors detect.",
            distractor_rationale: {
              B: "Continuous sensors successfully detect storm anomalies.",
              C: "Subsurface feedback loops unfolded in the field.",
              D: "No archival prohibition existed.",
            },
            tags: ["inference"],
          },
        ],
      };

    case "build_a_sentence":
      return {
        ...base,
        topic: { domain: "campus", subject },
        tags: ["bas_embedded_question"],
        speaker_a: {
          name: "Sam",
          line: `Did the coordinator post the updated schedule for ${subjectLabel}?`,
        },
        speaker_b: { name: "You" },
        template: ["Could", "you", "tell", "me", "_", "_", "_", "_", "_", "_", "."],
        chunks: ["posted", "be", "the", "when", "schedule", "will"],
        answer: ["when", "the", "schedule", "will", "be", "posted"],
        alternate_answers: [],
        distractors: [],
        explanation:
          "Embedded questions preserve subject-before-verb order ('when the schedule will be posted').",
      };

    case "write_email":
      return {
        ...base,
        topic: { domain: "campus", subject },
        tags: ["email_request"],
        situation:
          `You are preparing a presentation on ${subjectLabel} for next week's departmental ` +
          "symposium, and you need extended access to a shared seminar room plus confirmation of " +
          "projector compatibility. Write a polite email to the Academic Events Office requesting assistance.",
        category: "request",
        relationship: "institution",
        recipient: "Academic Events Coordinator",
        to: "events@oakridge.edu",
        subject: `Room Reservation and AV Check for ${subjectLabel} Presentation`,
        goals: [
          "State the date, room, and presentation topic clearly.",
          "Explain why you need 30 extra minutes beforehand to verify projector cables.",
          "Ask the coordinator to confirm availability and technical support options.",
        ],
        register: "formal",
        time_limit_s: 420,
        model_answers: [],
        grading_notes:
          "Expect courteous institutional tone covering all 3 goals clearly in 120-150 words.",
      };

    case "academic_discussion":
      return {
        ...base,
        tags: ["acd_policy"],
        course: `Seminar in ${subjectLabel}`,
        professor: {
          name: "Dr. Morales",
          post:
            `This week our seminar examines local policy choices surrounding ${subjectLabel}. ` +
            "Should municipalities prioritize long-term infrastructure upgrades or faster short-term " +
            "pilot programs? Explain your perspective and engage with your classmates' points.",
        },
        students: [
          {
            name: "Elena",
            post:
              "Rapid pilot programs let cities test practical designs in one neighborhood before " +
              "committing multi-year funds, helping officials spot flaws early.",
          },
          {
            name: "David",
            post:
              "Temporary pilots often leave poorer districts behind and stall once initial grants " +
              "expire; durable foundational upgrades deliver reliable long-term equity.",
          },
        ],
        min_words: 100,
        time_limit_s: 600,
        ideas_already_used: [
          "Low-cost pilots test ideas rapidly before big budgets (Elena).",
          "Permanent infrastructure avoids uneven short-lived pilot coverage (David).",
        ],
        grading_notes:
          "Reward original arguments beyond Elena's speed/testing and David's durability/equity points.",
      };

    case "interview":
      return {
        ...base,
        topic: { domain: "daily_life", subject },
        tags: ["int_personal", "int_experience", "int_opinion", "int_societal"],
        scenario:
          `You are joining a short study conversation on everyday perspectives regarding ${subjectLabel}. ` +
          "You will answer four connected questions, each within 45 seconds.",
        interviewer: { name: "Ms. Rivera" },
        questions: [
          {
            n: 1,
            function: "personal",
            text: `How frequently do you engage with topics or activities related to ${subjectLabel} right now?`,
          },
          {
            n: 2,
            function: "experience",
            text: `Could you share one memorable experience you had involving ${subjectLabel}?`,
          },
          {
            n: 3,
            function: "opinion",
            text: `What do you think matters most when communities plan improvements in ${subjectLabel}?`,
          },
          {
            n: 4,
            function: "societal",
            text: `Over the next decade, how might developments in ${subjectLabel} reshape everyday life?`,
          },
        ],
        response_time_s: 45,
        grading_notes:
          "Evaluate clear Q1-Q4 tense and functional progression with concrete support in 45s per turn.",
      };
  }
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:ya?ml)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1] ? fenced[1].trim() : trimmed;
}

async function generateYamlWithGemini(
  id: string,
  taskType: TaskType,
  difficulty: 1 | 2 | 3 | 4 | 5,
  subject: string | undefined,
  rootDir: string,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const templatePath = join(rootDir, "docs/content-generation", `${taskType}.md`);
  const templateText = existsSync(templatePath) ? readFileSync(templatePath, "utf8") : "";
  const cefr = difficultyToCefr(difficulty);
  const prompt = [
    `Generate one ORIGINAL TOEFL iBT 2026 item as valid raw YAML ONLY (no markdown fences).`,
    `Required metadata: id="${id}", type="${taskType}", difficulty=${difficulty}, cefr="${cefr}",`,
    `source="llm_generated", reviewed=false, author="llm", created="${new Date().toISOString().slice(0, 10)}"` +
      (subject ? `, topic.subject="${subject}"` : "") +
      ".",
    templateText ? `\nFollow this template carefully:\n${templateText}` : "",
  ].join("\n");

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const resp = await ai.models.generateContent({
    model,
    contents: prompt,
  });
  const text = resp.text ?? "";
  if (!text.trim()) {
    throw new Error("Gemini returned an empty draft response.");
  }
  return stripMarkdownFences(text);
}

function validateSingleDraftAgainstBank(
  filePath: string,
  yamlText: string,
  rootDir: string,
): { item: Item; issues: ValidationIssue[]; errors: ValidationIssue[] } {
  const bank = loadRawContentBankFromDisk(rootDir);
  const filteredItems = bank.items.filter((f) => f.filePath !== filePath);
  filteredItems.push({ filePath, content: yamlText });
  const report = validateContentBank({ ...bank, items: filteredItems });

  const fileIssues = report.issues.filter((i) => i.file === filePath);
  const errors = fileIssues.filter((i) => i.severity === "error");
  const parsedItem = report.items.find((r) => r.filePath === filePath)?.item ?? null;

  if (errors.length > 0 || !parsedItem) {
    const firstMsg = errors[0]?.message ?? "Draft YAML failed validation.";
    throw new Error(`${firstMsg}`);
  }

  return { item: parsedItem, issues: fileIssues, errors };
}

/** Generate an unreviewed draft YAML item into `content/drafts/<id>.yaml`. */
export async function generateDraftItem(input: GenerateDraftInput): Promise<DraftOperationResult> {
  const rootDir = resolve(input.rootDir ?? process.cwd());
  const id = allocateNextItemId(input.taskType, rootDir);
  const draftsDir = join(rootDir, "content/drafts");
  mkdirSync(draftsDir, { recursive: true });

  const relPath = `content/drafts/${id}.yaml`;
  const useGemini =
    process.env.GRADER_MODE?.trim().toLowerCase() === "gemini" &&
    Boolean(process.env.GEMINI_API_KEY?.trim());

  let parsedObj: Record<string, unknown>;
  if (useGemini) {
    const rawYaml = await generateYamlWithGemini(
      id,
      input.taskType,
      input.difficulty,
      input.subject,
      rootDir,
    );
    const parsed = YAML.parse(rawYaml) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Generated YAML did not parse as an object.");
    }
    parsedObj = parsed;
  } else {
    parsedObj = buildOfflineDraftObject(id, input.taskType, input.difficulty, input.subject);
  }

  // Enforce strict draft invariants regardless of model output
  parsedObj.id = id;
  parsedObj.type = input.taskType;
  parsedObj.difficulty = input.difficulty;
  parsedObj.source = "llm_generated";
  parsedObj.reviewed = false;
  parsedObj.author = "llm";
  if (!parsedObj.created) {
    parsedObj.created = new Date().toISOString().slice(0, 10);
  }

  const yamlText = YAML.stringify(parsedObj, { lineWidth: 96 });
  const { item, issues } = validateSingleDraftAgainstBank(relPath, yamlText, rootDir);
  writeFileSync(join(rootDir, relPath), yamlText, "utf8");

  return {
    id,
    filePath: relPath,
    yaml: yamlText,
    item,
    issues,
  };
}

/** List all draft YAML files currently saved in `content/drafts/`. */
export function listDraftItems(rootDirRaw = process.cwd()): DraftItemEntry[] {
  const rootDir = resolve(rootDirRaw);
  const draftsDir = join(rootDir, "content/drafts");
  if (!existsSync(draftsDir)) {
    return [];
  }

  const bank = loadRawContentBankFromDisk(rootDir);
  const report = validateContentBank(bank);
  const issuesByFile = new Map<string, ValidationIssue[]>();
  for (const issue of report.issues) {
    const arr = issuesByFile.get(issue.file) ?? [];
    arr.push(issue);
    issuesByFile.set(issue.file, arr);
  }

  const validByFile = new Map<string, Item>();
  for (const rec of report.items) {
    validByFile.set(rec.filePath, rec.item);
  }

  const files = readdirSync(draftsDir)
    .filter((name) => /\.ya?ml$/i.test(name))
    .sort();

  return files.map((filename) => {
    const relPath = `content/drafts/${filename}`;
    const yamlText = readFileSync(join(draftsDir, filename), "utf8");
    const validItem = validByFile.get(relPath) ?? null;
    let fallbackObj: Record<string, unknown> | null = null;
    if (!validItem) {
      try {
        fallbackObj = YAML.parse(yamlText) as Record<string, unknown> | null;
      } catch {
        fallbackObj = null;
      }
    }
    const id = filename.replace(/\.ya?ml$/i, "");
    return {
      id,
      filePath: relPath,
      taskType: validItem?.type ?? (fallbackObj?.type as TaskType | undefined) ?? null,
      difficulty:
        validItem?.difficulty ??
        (typeof fallbackObj?.difficulty === "number" ? fallbackObj.difficulty : null),
      subject:
        validItem?.topic.subject ??
        (typeof (fallbackObj?.topic as { subject?: unknown } | undefined)?.subject === "string"
          ? String((fallbackObj?.topic as { subject: string }).subject)
          : null),
      yaml: yamlText,
      item: validItem,
      issues: issuesByFile.get(relPath) ?? [],
    };
  });
}

/** Validate and save updated YAML content for an existing draft file. */
export function updateDraftYaml(
  idRaw: string,
  yamlText: string,
  rootDirRaw = process.cwd(),
): DraftOperationResult {
  const id = assertValidDraftId(idRaw);
  const rootDir = resolve(rootDirRaw);
  const relPath = `content/drafts/${id}.yaml`;
  const absPath = join(rootDir, relPath);
  if (!existsSync(absPath)) {
    throw new Error(`Draft not found: ${id}`);
  }

  let rawObj: Record<string, unknown> | null = null;
  try {
    rawObj = YAML.parse(yamlText) as Record<string, unknown> | null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid YAML syntax.";
    throw new Error(`Invalid YAML syntax: ${msg}`);
  }
  if (!rawObj || typeof rawObj !== "object" || Array.isArray(rawObj)) {
    throw new Error("Draft YAML must parse as a mapping object.");
  }
  rawObj.id = id;
  const normalizedYaml = YAML.stringify(rawObj, { lineWidth: 96 });

  const { item, issues } = validateSingleDraftAgainstBank(relPath, normalizedYaml, rootDir);
  writeFileSync(absPath, normalizedYaml, "utf8");

  return {
    id,
    filePath: relPath,
    yaml: normalizedYaml,
    item,
    issues,
  };
}

/** Promote a validated draft from `content/drafts/` into `content/items/` with `reviewed: true`. */
export function approveDraftItem(idRaw: string, rootDirRaw = process.cwd()): DraftOperationResult {
  const id = assertValidDraftId(idRaw);
  const rootDir = resolve(rootDirRaw);
  const srcRel = `content/drafts/${id}.yaml`;
  const srcAbs = join(rootDir, srcRel);
  if (!existsSync(srcAbs)) {
    throw new Error(`Draft not found: ${id}`);
  }

  const yamlText = readFileSync(srcAbs, "utf8");
  const rawObj = YAML.parse(yamlText) as Record<string, unknown> | null;
  if (!rawObj || typeof rawObj !== "object") {
    throw new Error(`Invalid YAML object in ${srcRel}`);
  }
  rawObj.id = id;
  rawObj.reviewed = true;

  const taskType = rawObj.type as TaskType;
  const subdir = TASK_TYPE_SUBDIR[taskType];
  if (!subdir) {
    throw new Error(`Unknown task type "${String(rawObj.type)}" in draft ${id}.`);
  }

  const destRel = `content/items/${subdir}/${id}.yaml`;
  const destAbs = join(rootDir, destRel);
  mkdirSync(join(rootDir, "content/items", subdir), { recursive: true });

  const updatedYaml = YAML.stringify(rawObj, { lineWidth: 96 });

  // Validate against bank with srcRel replaced by destRel
  const bank = loadRawContentBankFromDisk(rootDir);
  const nextItems = bank.items.filter((f) => f.filePath !== srcRel && f.filePath !== destRel);
  nextItems.push({ filePath: destRel, content: updatedYaml });
  const report = validateContentBank({ ...bank, items: nextItems });
  const fileIssues = report.issues.filter((i) => i.file === destRel);
  const errors = fileIssues.filter((i) => i.severity === "error");
  const validatedItem = report.items.find((r) => r.filePath === destRel)?.item ?? null;
  if (errors.length > 0 || !validatedItem) {
    throw new Error(errors[0]?.message ?? `Failed to validate promoted item ${id}.`);
  }

  writeFileSync(destAbs, updatedYaml, "utf8");
  unlinkSync(srcAbs);

  return {
    id,
    filePath: destRel,
    yaml: updatedYaml,
    item: validatedItem,
    issues: fileIssues,
  };
}

/** Delete an unreviewed draft YAML file safely from `content/drafts/`. */
export function deleteDraftItem(idRaw: string, rootDirRaw = process.cwd()): boolean {
  const id = assertValidDraftId(idRaw);
  const rootDir = resolve(rootDirRaw);
  const absPath = join(rootDir, "content/drafts", `${id}.yaml`);
  if (!existsSync(absPath)) {
    return false;
  }
  unlinkSync(absPath);
  return true;
}
