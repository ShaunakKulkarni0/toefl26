import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createLogger } from "../src/core/logging/logger_structured";
import { buildAllJsonSchemas } from "../src/core/schemas/schema_export";

const logger = createLogger("schemas:export");

function main(): void {
  const rootDir = resolve(process.cwd());
  const outDir = join(rootDir, "schemas");
  mkdirSync(outDir, { recursive: true });

  const outputs = buildAllJsonSchemas();
  for (const output of outputs) {
    writeFileSync(join(outDir, output.filename), output.json, "utf8");
  }

  logger.info("Exported JSON schemas", { count: outputs.length, outDir });
}

main();
