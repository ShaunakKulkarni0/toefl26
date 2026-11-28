import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BAS_GRAMMAR_TARGETS, type FixedMockDefinition } from "@/core";
import { validateContentBankFromDisk } from "@/core/content/content_fs";
import {
  approveDraftItem,
  deleteDraftItem,
  generateDraftItem,
  listDraftItems,
  updateDraftYaml,
} from "@/server/content/content_generator";

describe("M7 full seed bank (§14.2) validation", () => {
  const rootDir = process.cwd();
  const report = validateContentBankFromDisk(rootDir);
  const items = report.items.map((r) => r.item);

  it("passes validation with zero errors and zero warnings across all items and mocks", () => {
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.coverageGaps).toEqual([]);
  });

  it("satisfies §14.2 item minimums, diversity, and >= 40% difficulty 4-5 ratio", () => {
    const ctw = items.filter((i) => i.type === "complete_the_words");
    const rdl = items.filter((i) => i.type === "daily_life");
    const rap = items.filter((i) => i.type === "academic_passage");
    const bas = items.filter((i) => i.type === "build_a_sentence");
    const eml = items.filter((i) => i.type === "write_email");
    const acd = items.filter((i) => i.type === "academic_discussion");
    const ivw = items.filter((i) => i.type === "interview");

    expect(ctw.length).toBeGreaterThanOrEqual(15);
    for (const diff of [1, 2, 3, 4, 5] as const) {
      expect(report.coverage.complete_the_words[diff]).toBeGreaterThanOrEqual(3);
    }

    expect(rdl.length).toBeGreaterThanOrEqual(21);
    const shortCount = rdl.filter((i) => i.type === "daily_life" && i.variant === "short").length;
    const longCount = rdl.filter((i) => i.type === "daily_life" && i.variant === "long").length;
    const chatCount = rdl.filter(
      (i) => i.type === "daily_life" && i.variant === "text_chain",
    ).length;
    expect(shortCount).toBeGreaterThanOrEqual(7);
    expect(longCount).toBeGreaterThanOrEqual(7);
    expect(chatCount).toBeGreaterThanOrEqual(7);

    const rdlGenres = new Set(
      rdl.map((i) => (i.type === "daily_life" ? i.stimulus.genre : "")).filter(Boolean),
    );
    expect(rdlGenres.size).toBeGreaterThanOrEqual(8);

    expect(rap.length).toBeGreaterThanOrEqual(12);
    const rapSubjects = new Set(rap.map((i) => i.topic.subject));
    expect(rapSubjects.size).toBeGreaterThanOrEqual(8);

    expect(bas.length).toBeGreaterThanOrEqual(50);
    for (const target of BAS_GRAMMAR_TARGETS) {
      const targetCount = bas.filter((i) => i.tags.includes(target)).length;
      expect(targetCount, `Expected >= 2 items for ${target}`).toBeGreaterThanOrEqual(2);
    }

    expect(eml.length).toBeGreaterThanOrEqual(10);
    expect(acd.length).toBeGreaterThanOrEqual(10);
    expect(ivw.length).toBeGreaterThanOrEqual(8);

    const highDiffCount = items.filter((i) => i.difficulty >= 4).length;
    expect(highDiffCount / items.length).toBeGreaterThanOrEqual(0.4);
  });

  it("includes at least 3 disjoint fixed mocks and 1 auto mock definition", () => {
    const fixedMocks = report.mocks
      .map((m) => m.mock)
      .filter((m): m is FixedMockDefinition => m.kind === "fixed");
    const autoMocks = report.mocks.filter((m) => m.mock.kind === "auto");

    expect(fixedMocks.length).toBeGreaterThanOrEqual(3);
    expect(autoMocks.length).toBeGreaterThanOrEqual(1);

    const collectIds = (m: FixedMockDefinition) =>
      new Set([
        ...m.sections.reading.router,
        ...m.sections.reading.stage2_lower,
        ...m.sections.reading.stage2_upper,
        ...m.sections.writing.build_a_sentence,
        m.sections.writing.email,
        m.sections.writing.academic_discussion,
        m.sections.speaking.interview,
      ]);

    const idSets = fixedMocks.map((mock) => ({ id: mock.id, ids: collectIds(mock) }));
    for (let i = 0; i < idSets.length; i += 1) {
      for (let j = i + 1; j < idSets.length; j += 1) {
        const left = idSets[i]!;
        const right = idSets[j]!;
        for (const itemId of left.ids) {
          expect(
            right.ids.has(itemId),
            `Fixed mocks "${left.id}" and "${right.id}" share item ${itemId}`,
          ).toBe(false);
        }
      }
    }
  });
});

describe("M7 offline draft generator and review workflow", () => {
  it("generates, edits, approves into content/items/, and cleans up safely", async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "toefl26-drafts-test-"));
    const prevMode = process.env.GRADER_MODE;
    process.env.GRADER_MODE = "fake";

    try {
      fs.cpSync(path.join(process.cwd(), "config"), path.join(tempRoot, "config"), {
        recursive: true,
      });

      const gen1 = await generateDraftItem({
        taskType: "build_a_sentence",
        difficulty: 3,
        subject: "marine_ecology",
        rootDir: tempRoot,
      });
      expect(gen1.id).toBe("bas-0001");
      expect(gen1.item.reviewed).toBe(false);
      expect(gen1.item.source).toBe("llm_generated");

      const draftsAfterGen = listDraftItems(tempRoot);
      expect(draftsAfterGen).toHaveLength(1);
      expect(draftsAfterGen[0]?.id).toBe("bas-0001");

      const updatedYaml = gen1.yaml.replace("marine_ecology", "coral_ecology");
      const edited = updateDraftYaml("bas-0001", updatedYaml, tempRoot);
      expect(edited.item.topic.subject).toBe("coral_ecology");

      const approved = approveDraftItem("bas-0001", tempRoot);
      expect(approved.item.reviewed).toBe(true);
      expect(approved.filePath).toBe("content/items/writing/build-a-sentence/bas-0001.yaml");
      expect(listDraftItems(tempRoot)).toHaveLength(0);

      const gen2 = await generateDraftItem({
        taskType: "write_email",
        difficulty: 2,
        rootDir: tempRoot,
      });
      expect(deleteDraftItem(gen2.id, tempRoot)).toBe(true);
      expect(listDraftItems(tempRoot)).toHaveLength(0);
    } finally {
      process.env.GRADER_MODE = prevMode;
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
