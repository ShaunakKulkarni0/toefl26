import { resolve } from "node:path";
import { validateContentBankFromDisk } from "../src/core/content/content_fs";
import { createLogger } from "../src/core/logging/logger_structured";
import { TASK_TYPES } from "../src/core/schemas";

const logger = createLogger("content:validate");

function main(): void {
  const isPrestart = process.argv.includes("--prestart");
  const rootDir = resolve(process.cwd());
  const report = validateContentBankFromDisk(rootDir);

  for (const issue of report.issues) {
    const formatted = `${issue.file}:${issue.line} [${issue.code}] ${issue.message}`;
    if (issue.severity === "error") {
      console.error(`ERROR ${formatted}`);
    } else {
      console.warn(`WARN  ${formatted}`);
    }
  }

  if (!isPrestart) {
    console.info("\n--- Bank Coverage (type x difficulty 1..5) ---");
    for (const type of TASK_TYPES) {
      const c = report.coverage[type];
      const total = c[1] + c[2] + c[3] + c[4] + c[5];
      console.info(
        `${type.padEnd(20)} d1=${c[1]} d2=${c[2]} d3=${c[3]} d4=${c[4]} d5=${c[5]} total=${total}`,
      );
    }

    console.info("\n--- MCQ Answer Position Balance ---");
    for (const mcqType of ["daily_life", "academic_passage"] as const) {
      const b = report.answerBalance[mcqType];
      console.info(`${mcqType.padEnd(20)} A=${b.A} B=${b.B} C=${b.C} D=${b.D}`);
    }

    if (report.coverageGaps.length > 0) {
      console.info("\n--- Coverage Gaps ---");
      for (const gap of report.coverageGaps) {
        console.info(`- ${gap}`);
      }
    }
  }

  logger.info("Validation summary", {
    items: report.items.length,
    mocks: report.mocks.length,
    errors: report.errorCount,
    warnings: report.warningCount,
  });

  if (report.errorCount > 0) {
    if (isPrestart) {
      const configInvalid =
        !report.configs.blueprint ||
        !report.configs.scoring ||
        !report.configs.difficulty ||
        !report.configs.grader;
      if (configInvalid) {
        logger.error("Fatal config validation errors detected during prestart.");
        process.exit(1);
      }
      logger.warn("Some content files failed validation and will be skipped in dev.");
      return;
    }
    process.exit(1);
  }
}

main();
