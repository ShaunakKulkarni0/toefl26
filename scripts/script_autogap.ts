import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { stringify } from "yaml";
import { proposeCtwGaps } from "../src/core/content/content_autogap";

function main(): void {
  const targetArg = process.argv[2];
  if (!targetArg) {
    console.error("Usage: npm run content:autogap -- <plain-paragraph-file>");
    process.exit(1);
  }

  const rawText = readFileSync(resolve(process.cwd(), targetArg), "utf8").trim();
  const proposed = proposeCtwGaps(rawText, 10);
  const today = new Date().toISOString().slice(0, 10);

  const doc = {
    id: "ctw-0000",
    type: "complete_the_words",
    version: 1,
    difficulty: 3,
    cefr: "C1",
    topic: { domain: "academic", subject: "replace_subject" },
    tags: ["ctw_content_word", "ctw_function_word"],
    source: "original",
    reviewed: false,
    author: "human",
    created: today,
    title: null,
    text: proposed.annotatedText,
  };

  process.stdout.write(stringify(doc, { lineWidth: 95 }));
  if (proposed.gapCount !== 10) {
    console.error(
      `Warning: proposed ${proposed.gapCount} gaps (expected 10; paragraph words=${proposed.wordCount}).`,
    );
  }
}

main();
