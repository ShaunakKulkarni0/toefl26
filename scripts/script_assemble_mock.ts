import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { stringify } from "yaml";
import { assembleAutoMock } from "../src/core/assembly/assembly_mock";
import { validateContentBankFromDisk } from "../src/core/content/content_fs";
import { createLogger } from "../src/core/logging/logger_structured";

const logger = createLogger("mock:assemble");

function parseArgs(argv: readonly string[]): {
  blueprintId: string;
  seed: number;
  outPath: string;
  autoId: string;
} {
  let blueprintId = "default";
  let seed = 42;
  let outPath = "content/mocks/auto-042.yaml";
  let autoId = "auto-standard";

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!value) continue;
    if (flag === "--blueprint") {
      blueprintId = value;
      i += 1;
    } else if (flag === "--seed") {
      seed = Number.parseInt(value, 10);
      i += 1;
    } else if (flag === "--out") {
      outPath = value;
      i += 1;
    } else if (flag === "--auto") {
      autoId = value;
      i += 1;
    }
  }

  return { blueprintId, seed, outPath, autoId };
}

function main(): void {
  const { blueprintId, seed, outPath, autoId } = parseArgs(process.argv.slice(2));
  const rootDir = resolve(process.cwd());
  const report = validateContentBankFromDisk(rootDir);

  const blueprint = report.configs.blueprint;
  if (!blueprint || blueprint.id !== blueprintId) {
    console.error(`Blueprint "${blueprintId}" not found or invalid.`);
    process.exit(1);
  }

  const autoDef = report.mocks.find((m) => m.mock.id === autoId && m.mock.kind === "auto")?.mock;
  if (!autoDef || autoDef.kind !== "auto") {
    console.error(`Auto mock definition "${autoId}" not found.`);
    process.exit(1);
  }

  const result = assembleAutoMock(
    autoDef,
    blueprint,
    report.items.map((r) => r.item),
    new Set(),
    seed,
  );

  const absOut = resolve(rootDir, outPath);
  const outFilenameId =
    absOut
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.ya?ml$/i, "") ?? result.mock.id;
  const outputMock = {
    ...result.mock,
    id: outFilenameId,
  };

  mkdirSync(dirname(absOut), { recursive: true });
  writeFileSync(absOut, stringify(outputMock, { lineWidth: 95 }), "utf8");

  logger.info("Assembled mock file", {
    outPath,
    seed: result.seed,
    relaxedConstraints: result.relaxedConstraints,
  });
}

main();
