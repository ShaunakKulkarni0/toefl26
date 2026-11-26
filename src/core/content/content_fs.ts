import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  validateContentBank,
  type ContentValidationReport,
  type RawContentBank,
  type RawYamlFile,
} from "./content_validator";

function walkYamlFiles(dirPath: string, rootDir: string): RawYamlFile[] {
  if (!existsSync(dirPath)) {
    return [];
  }
  const results: RawYamlFile[] = [];
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkYamlFiles(full, rootDir));
    } else if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) {
      results.push({
        filePath: relative(rootDir, full).replace(/\\/g, "/"),
        content: readFileSync(full, "utf8"),
      });
    }
  }
  return results;
}

function readOptionalYaml(rootDir: string, relPath: string): RawYamlFile | undefined {
  const full = join(rootDir, relPath);
  if (!existsSync(full)) {
    return undefined;
  }
  return {
    filePath: relPath,
    content: readFileSync(full, "utf8"),
  };
}

/**
 * Load all YAML configs, items, and mocks from `rootDir` into memory.
 */
export function loadRawContentBankFromDisk(rootDir: string): RawContentBank {
  return {
    blueprint: readOptionalYaml(rootDir, "config/blueprint.yaml"),
    scoring: readOptionalYaml(rootDir, "config/scoring.yaml"),
    difficulty: readOptionalYaml(rootDir, "config/difficulty.yaml"),
    grader: readOptionalYaml(rootDir, "config/grader.yaml"),
    items: [
      ...walkYamlFiles(join(rootDir, "content/items"), rootDir),
      ...walkYamlFiles(join(rootDir, "content/drafts"), rootDir),
    ],
    mocks: walkYamlFiles(join(rootDir, "content/mocks"), rootDir),
  };
}

/**
 * Load and validate the entire content bank rooted at `rootDir`.
 */
export function validateContentBankFromDisk(rootDir: string): ContentValidationReport {
  const raw = loadRawContentBankFromDisk(rootDir);
  return validateContentBank(raw);
}
