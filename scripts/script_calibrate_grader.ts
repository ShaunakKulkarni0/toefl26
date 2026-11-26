import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse as parseYaml } from "yaml";
import { validateContentBankFromDisk } from "../src/core/content/content_fs";
import { PROMPT_VERSION } from "../src/core/grading";
import { AnchorItemSchema, type AnchorItem } from "../src/core/schemas/schema_grader";
import type { Item } from "../src/core/schemas/schema_items";
import { createGrader, getGraderModeStatus } from "../src/server/grader/grader_factory";

interface AnchorCalibrationRow {
  anchor: AnchorItem;
  runs: number[];
  exactHits: number;
  adjacentHits: number;
  mae: number;
  variance: number;
}

function walkAnchorFiles(dirPath: string): string[] {
  if (!existsSync(dirPath)) {
    return [];
  }
  const files: string[] = [];
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkAnchorFiles(full));
    } else if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function loadAnchorsFromDisk(rootDir: string): AnchorItem[] {
  const anchorFiles = walkAnchorFiles(join(rootDir, "content/anchors"));
  return anchorFiles.map((filePath) => {
    const rawText = readFileSync(filePath, "utf8");
    const parsed: unknown = parseYaml(rawText);
    const result = AnchorItemSchema.safeParse(parsed);
    if (!result.success) {
      const rel = relative(rootDir, filePath);
      const issues = result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      throw new Error(`Invalid anchor YAML ${rel}: ${issues}`);
    }
    return result.data;
  });
}

function computeVariance(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  return values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
}

async function runCalibration(): Promise<void> {
  const rootDir = process.cwd();
  const report = validateContentBankFromDisk(rootDir);
  const graderConfig = report.configs.grader;
  const scoringConfig = report.configs.scoring;
  if (!graderConfig || !scoringConfig) {
    throw new Error("Missing config/grader.yaml or config/scoring.yaml.");
  }

  const itemById = new Map<string, Item>(
    report.items.map((record) => [record.item.id, record.item]),
  );
  const anchors = loadAnchorsFromDisk(rootDir);
  const grader = createGrader(graderConfig, scoringConfig, anchors);
  const status = getGraderModeStatus();
  const runsPerAnchor = 3;

  const rows: AnchorCalibrationRow[] = [];

  for (const anchor of anchors) {
    const item = itemById.get(anchor.item_id);
    if (!item) {
      throw new Error(`Anchor ${anchor.id} references unknown item_id "${anchor.item_id}".`);
    }

    const runScores: number[] = [];
    for (let i = 0; i < runsPerAnchor; i++) {
      if (anchor.task_type === "write_email" && item.type === "write_email") {
        const res = await grader.gradeEmail({ item, responseText: anchor.response_text });
        runScores.push(res.result.rubric_score);
      } else if (
        anchor.task_type === "academic_discussion" &&
        item.type === "academic_discussion"
      ) {
        const res = await grader.gradeDiscussion({ item, responseText: anchor.response_text });
        runScores.push(res.result.rubric_score);
      } else if (anchor.task_type === "interview" && item.type === "interview") {
        const res = await grader.gradeInterviewAnswer({
          item,
          questionNumber: anchor.question_n ?? 1,
          transcript: anchor.response_text,
          durationMs: 45_000,
          transcriptOnly: true,
        });
        runScores.push(res.result.rubric_score);
      } else {
        throw new Error(
          `Anchor ${anchor.id} task_type "${anchor.task_type}" does not match item type "${item.type}".`,
        );
      }
    }

    const exactHits = runScores.filter((s) => s === anchor.human_score).length;
    const adjacentHits = runScores.filter((s) => Math.abs(s - anchor.human_score) <= 1).length;
    const mae =
      runScores.reduce((acc, s) => acc + Math.abs(s - anchor.human_score), 0) / runScores.length;
    const variance = computeVariance(runScores);

    rows.push({ anchor, runs: runScores, exactHits, adjacentHits, mae, variance });
  }

  const totalRuns = rows.length * runsPerAnchor;
  const totalExact = rows.reduce((acc, r) => acc + r.exactHits, 0);
  const totalAdjacent = rows.reduce((acc, r) => acc + r.adjacentHits, 0);
  const exactPct = totalRuns > 0 ? (totalExact / totalRuns) * 100 : 0;
  const adjacentPct = totalRuns > 0 ? (totalAdjacent / totalRuns) * 100 : 0;
  const overallMae = rows.length > 0 ? rows.reduce((acc, r) => acc + r.mae, 0) / rows.length : 0;
  const meanVariance =
    rows.length > 0 ? rows.reduce((acc, r) => acc + r.variance, 0) / rows.length : 0;

  const lines: string[] = [
    "# AI Grader Calibration Report",
    "",
    `- Generated at: ${new Date().toISOString()}`,
    `- Grader mode: \`${status.mode}\` (\`${status.model}\`)`,
    `- Prompt version: \`${PROMPT_VERSION}\` (config: \`${graderConfig.prompt_version}\`)`,
    `- Anchors evaluated: ${rows.length} (N=${runsPerAnchor} runs per anchor, ${totalRuns} total runs)`,
    "",
    "## Summary Metrics vs Targets",
    "",
    "| Metric | Observed | Target (`BUILD.md` §8.5) | Status |",
    "| --- | --- | --- | --- |",
    `| Exact agreement | ${exactPct.toFixed(1)}% | >= 65.0% | ${exactPct >= 65 ? "PASS" : "BELOW TARGET"} |`,
    `| Adjacent (±1) agreement | ${adjacentPct.toFixed(1)}% | >= 95.0% | ${adjacentPct >= 95 ? "PASS" : "BELOW TARGET"} |`,
    `| Mean absolute error (MAE) | ${overallMae.toFixed(3)} | - | - |`,
    `| Mean run variance | ${meanVariance.toFixed(3)} | <= 0.500 | ${meanVariance <= 0.5 ? "PASS" : "BELOW TARGET"} |`,
    "",
  ];

  if (rows.length === 0) {
    lines.push("No anchor files found under `content/anchors/`.");
  } else {
    lines.push(
      "## Per-Anchor Results",
      "",
      "| Anchor ID | Task Type | Item ID | Human | Runs | MAE | Variance |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      ...rows.map(
        (row) =>
          `| \`${row.anchor.id}\` | ${row.anchor.task_type} | \`${row.anchor.item_id}\` | ${row.anchor.human_score} | ${row.runs.join(", ")} | ${row.mae.toFixed(2)} | ${row.variance.toFixed(3)} |`,
      ),
    );
  }

  const docsDir = join(rootDir, "docs");
  mkdirSync(docsDir, { recursive: true });
  const outPath = join(docsDir, "grading-calibration.md");
  writeFileSync(outPath, `${lines.join("\n")}\n`, "utf8");

  console.log(
    `Calibration complete (${rows.length} anchors, mode=${status.mode}): ` +
      `exact=${exactPct.toFixed(1)}%, adjacent=${adjacentPct.toFixed(1)}%, ` +
      `MAE=${overallMae.toFixed(3)}, variance=${meanVariance.toFixed(3)} -> docs/grading-calibration.md`,
  );
}

runCalibration().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
