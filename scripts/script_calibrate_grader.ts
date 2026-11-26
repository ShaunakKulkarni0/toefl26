import { createLogger } from "../src/core/logging/logger_structured";

const logger = createLogger("grader:calibrate");

function main(): void {
  logger.info(
    "Grader calibration is scheduled for Milestone M4 once GeminiGrader and content/anchors/ are implemented.",
  );
}

main();
