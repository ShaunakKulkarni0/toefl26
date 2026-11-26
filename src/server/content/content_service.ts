import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  buildContentIndex,
  type ContentIndex,
  type ContentValidationReport,
  type TaskType,
} from "@/core";
import { validateContentBankFromDisk } from "@/core/content/content_fs";

/** Loaded content bank, validation health report, and strategy markdown guides. */
export interface LoadedServerContent {
  index: ContentIndex;
  report: ContentValidationReport;
  strategies: Record<TaskType, string>;
}

const STRATEGY_FILENAMES: Record<TaskType, string> = {
  complete_the_words: "complete_the_words.md",
  daily_life: "daily_life.md",
  academic_passage: "academic_passage.md",
  build_a_sentence: "build_a_sentence.md",
  write_email: "write_email.md",
  academic_discussion: "academic_discussion.md",
  interview: "interview.md",
};

/**
 * Load and index YAML content, configs, mocks, and Markdown strategy guides from disk.
 */
export function loadServerContent(rootDir = resolve(process.cwd())): LoadedServerContent {
  const report = validateContentBankFromDisk(rootDir);
  const index = buildContentIndex(report);

  const strategies = {} as Record<TaskType, string>;
  for (const [taskType, filename] of Object.entries(STRATEGY_FILENAMES) as Array<
    [TaskType, string]
  >) {
    const filePath = join(rootDir, "content/strategies", filename);
    strategies[taskType] = existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
  }

  return { index, report, strategies };
}
