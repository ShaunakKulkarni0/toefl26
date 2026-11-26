import { describe, expect, it } from "vitest";
import {
  countUnwrappedWords,
  countWords,
  isEligibleCtwWord,
  parseCtwText,
  proposeCtwGaps,
  splitCtwWord,
  splitSentences,
} from "@/core";

describe("splitCtwWord", () => {
  it("splits even-length words equally into visible prefix and missing suffix", () => {
    expect(splitCtwWord("remarkable")).toEqual({
      visible: "remar",
      missing: "kable",
      missingLength: 5,
    });
    expect(splitCtwWord("on")).toEqual({
      visible: "o",
      missing: "n",
      missingLength: 1,
    });
    expect(splitCtwWord("that")).toEqual({
      visible: "th",
      missing: "at",
      missingLength: 2,
    });
  });

  it("splits odd-length words with floor(n/2) visible and ceil(n/2) missing", () => {
    expect(splitCtwWord("algae")).toEqual({
      visible: "al",
      missing: "gae",
      missingLength: 3,
    });
    expect(splitCtwWord("depends")).toEqual({
      visible: "dep",
      missing: "ends",
      missingLength: 4,
    });
  });

  it("handles edge cases for 1-char and empty strings", () => {
    expect(splitCtwWord("a")).toEqual({
      visible: "",
      missing: "a",
      missingLength: 1,
    });
    expect(splitCtwWord("")).toEqual({
      visible: "",
      missing: "",
      missingLength: 0,
    });
  });
});

describe("parseCtwText", () => {
  it("parses odd and even gap tokens and reconstructs plainText", () => {
    const input = "A [[remarkable]] study [[on]] [[that]] [[algae]] [[depends]] heavily.";
    const parsed = parseCtwText(input);

    expect(parsed.gaps).toHaveLength(5);
    expect(parsed.plainText).toBe("A remarkable study on that algae depends heavily.");

    expect(parsed.gaps[0]).toMatchObject({
      kind: "gap",
      index: 0,
      raw: "[[remarkable]]",
      word: "remarkable",
      visible: "remar",
      missing: "kable",
      missingLength: 5,
      acceptedAnswers: ["remarkable"],
    });
    expect(parsed.gaps[1]).toMatchObject({
      index: 1,
      word: "on",
      visible: "o",
      missing: "n",
      missingLength: 1,
    });
    expect(parsed.gaps[2]).toMatchObject({
      index: 2,
      word: "that",
      visible: "th",
      missing: "at",
      missingLength: 2,
    });
    expect(parsed.gaps[3]).toMatchObject({
      index: 3,
      word: "algae",
      visible: "al",
      missing: "gae",
      missingLength: 3,
    });
    expect(parsed.gaps[4]).toMatchObject({
      index: 4,
      word: "depends",
      visible: "dep",
      missing: "ends",
      missingLength: 4,
    });

    expect(parsed.segments.map((s) => s.kind)).toEqual([
      "text",
      "gap",
      "text",
      "gap",
      "text",
      "gap",
      "text",
      "gap",
      "text",
      "gap",
      "text",
    ]);
  });

  it("parses alternative accepted answers with pipe syntax", () => {
    const parsed = parseCtwText("Researchers began [[analyzing|analysing]] samples.");
    expect(parsed.gaps).toHaveLength(1);
    expect(parsed.gaps[0]).toEqual({
      kind: "gap",
      index: 0,
      raw: "[[analyzing|analysing]]",
      word: "analyzing",
      visible: "anal",
      missing: "yzing",
      missingLength: 5,
      acceptedAnswers: ["analyzing", "analysing"],
    });
    expect(parsed.plainText).toBe("Researchers began analyzing samples.");
  });

  it("trims whitespace around alternative entries and handles text without gaps", () => {
    const withSpaces = parseCtwText("Using [[ color | colour ]] filters.");
    expect(withSpaces.gaps[0]?.acceptedAnswers).toEqual(["color", "colour"]);
    expect(withSpaces.gaps[0]?.word).toBe("color");

    const plain = parseCtwText("No gaps appear in this sentence.");
    expect(plain.gaps).toEqual([]);
    expect(plain.segments).toEqual([{ kind: "text", text: "No gaps appear in this sentence." }]);
    expect(plain.plainText).toBe("No gaps appear in this sentence.");
  });
});

describe("word counting and sentence splitting helpers", () => {
  it("counts unwrapped words accurately", () => {
    expect(countWords("  one   two\nthree ")).toBe(3);
    expect(countWords("   ")).toBe(0);
    expect(countUnwrappedWords("This [[analyzing|analysing]] step [[works]].")).toBe(4);
  });

  it("avoids false breaks on abbreviations and decimal numbers", () => {
    const text =
      "Dr. Rivera measured 3.5 liters in the U.S. lab. The second sentence follows here.";
    const sentences = splitSentences(text);
    expect(sentences).toEqual([
      "Dr. Rivera measured 3.5 liters in the U.S. lab.",
      "The second sentence follows here.",
    ]);
  });
});

describe("isEligibleCtwWord", () => {
  it("rejects single letters, numbers, hyphens, and mid-sentence capitalized words", () => {
    expect(isEligibleCtwWord("a", false)).toEqual({
      eligible: false,
      reason: "single_letter",
    });
    expect(isEligibleCtwWord("2026", false)).toEqual({
      eligible: false,
      reason: "contains_number",
    });
    expect(isEligibleCtwWord("well-known", false)).toEqual({
      eligible: false,
      reason: "hyphenated_compound",
    });
    expect(isEligibleCtwWord("Pacific", false)).toEqual({
      eligible: false,
      reason: "mid_sentence_capitalized",
    });
    expect(isEligibleCtwWord("Pacific", true)).toEqual({ eligible: true });
    expect(isEligibleCtwWord("marine", false)).toEqual({ eligible: true });
  });
});

describe("proposeCtwGaps", () => {
  it("keeps sentence 1 intact, skips ineligible tokens, and targets 10 gaps", () => {
    const paragraph = [
      "Marine biologists have long studied coastal kelp ecosystems along temperate shores.",
      "In 2024 a well-known Pacific team discovered that giant algae depend on cold currents.",
      "These dense underwater forests shelter young fish and absorb excess carbon during storms.",
      "Careful monitoring reveals how warming oceans gradually alter fragile coastal food webs.",
    ].join(" ");

    const result = proposeCtwGaps(paragraph);

    expect(result.gapCount).toBe(10);
    expect(result.selectedWords).toHaveLength(10);

    const parsed = parseCtwText(result.annotatedText);
    expect(parsed.gaps).toHaveLength(10);
    expect(parsed.plainText).toBe(paragraph);

    // Sentence 1 must have zero gap markers
    const firstSentence = splitSentences(result.annotatedText)[0] ?? "";
    expect(firstSentence).toBe(
      "Marine biologists have long studied coastal kelp ecosystems along temperate shores.",
    );
    expect(firstSentence).not.toContain("[[");

    // Skipped tokens must never be selected
    const selectedSet = new Set(result.selectedWords);
    expect(selectedSet.has("a")).toBe(false);
    expect(selectedSet.has("2024")).toBe(false);
    expect(selectedSet.has("well-known")).toBe(false);
    expect(selectedSet.has("Pacific")).toBe(false);
  });

  it("returns 0 gaps when input has fewer than 2 sentences", () => {
    const single = "Only one sentence appears in this short paragraph.";
    const result = proposeCtwGaps(single);
    expect(result.gapCount).toBe(0);
    expect(result.selectedWords).toEqual([]);
    expect(result.annotatedText).toBe(single);
  });
});
