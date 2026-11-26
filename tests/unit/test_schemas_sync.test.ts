import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildAllJsonSchemas } from "@/core/schemas/schema_export";

describe("schemas sync", () => {
  it("matches every schemas/*.schema.json file on disk with buildAllJsonSchemas()", () => {
    const schemasDir = join(process.cwd(), "schemas");
    const diskFiles = readdirSync(schemasDir)
      .filter((name) => name.endsWith(".schema.json"))
      .sort();

    const generated = buildAllJsonSchemas();
    const generatedFilenames = generated.map((entry) => entry.filename).sort();

    expect(diskFiles).toEqual(generatedFilenames);

    for (const entry of generated) {
      const diskContent = readFileSync(join(schemasDir, entry.filename), "utf8");
      expect(diskContent, `${entry.filename} is out of sync with Zod schemas`).toBe(entry.json);
    }
  });
});
