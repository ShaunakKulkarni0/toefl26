/** Single parsed segment from a Complete the Words paragraph. */
export type CtwSegment =
  | { kind: "text"; text: string }
  | {
      kind: "gap";
      index: number;
      raw: string;
      word: string;
      visible: string;
      missing: string;
      missingLength: number;
      acceptedAnswers: string[];
    };

/** Full parse result of a Complete the Words paragraph. */
export interface ParsedCtwText {
  segments: CtwSegment[];
  gaps: Extract<CtwSegment, { kind: "gap" }>[];
  plainText: string;
}

const GAP_TOKEN_REGEX = /\[\[([^\]]+)\]\]/g;
const ABBREVIATIONS = new Set([
  "dr.",
  "mr.",
  "mrs.",
  "ms.",
  "prof.",
  "e.g.",
  "i.e.",
  "u.s.",
  "u.k.",
  "etc.",
  "vs.",
  "fig.",
  "no.",
  "inc.",
  "ltd.",
]);

/**
 * Compute visible prefix and missing suffix lengths for a single CtW target word.
 * Visible = first `floor(n / 2)` letters; missing = remaining `ceil(n / 2)` letters.
 */
export function splitCtwWord(word: string): {
  visible: string;
  missing: string;
  missingLength: number;
} {
  const splitIdx = Math.floor(word.length / 2);
  const visible = word.slice(0, splitIdx);
  const missing = word.slice(splitIdx);
  return {
    visible,
    missing,
    missingLength: missing.length,
  };
}

/**
 * Parse `[[word]]` and `[[word|alt1|alt2]]` markers in a Complete the Words paragraph.
 */
export function parseCtwText(text: string): ParsedCtwText {
  const segments: CtwSegment[] = [];
  const gaps: Extract<CtwSegment, { kind: "gap" }>[] = [];
  const plainParts: string[] = [];

  let cursor = 0;
  let gapIndex = 0;

  for (const match of text.matchAll(GAP_TOKEN_REGEX)) {
    const start = match.index ?? 0;
    const inner = match[1] ?? "";
    if (start > cursor) {
      const literal = text.slice(cursor, start);
      segments.push({ kind: "text", text: literal });
      plainParts.push(literal);
    }

    const parts = inner
      .split("|")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const word = parts[0] ?? "";
    const { visible, missing, missingLength } = splitCtwWord(word);

    const gapSegment: Extract<CtwSegment, { kind: "gap" }> = {
      kind: "gap",
      index: gapIndex,
      raw: match[0],
      word,
      visible,
      missing,
      missingLength,
      acceptedAnswers: parts,
    };

    segments.push(gapSegment);
    gaps.push(gapSegment);
    plainParts.push(word);
    gapIndex += 1;
    cursor = start + match[0].length;
  }

  if (cursor < text.length) {
    const tail = text.slice(cursor);
    segments.push({ kind: "text", text: tail });
    plainParts.push(tail);
  }

  return {
    segments,
    gaps,
    plainText: plainParts.join(""),
  };
}

/**
 * Unwrap `[[word|alt]]` tokens into plain words and count total words.
 */
export function countUnwrappedWords(text: string): number {
  const plain = text.replace(GAP_TOKEN_REGEX, (_full, inner: string) => {
    const first = inner.split("|")[0] ?? "";
    return first.trim();
  });
  return countWords(plain);
}

/**
 * Count whitespace-delimited words in plain text.
 */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

/**
 * Split prose into sentences while avoiding false breaks on common abbreviations or decimals.
 */
export function splitSentences(text: string): string[] {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (normalized.length === 0) {
    return [];
  }

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch !== "." && ch !== "!" && ch !== "?") {
      continue;
    }

    const nextChar = normalized[i + 1];
    const prevChar = normalized[i - 1];

    // Skip decimal numbers like 3.5
    if (
      ch === "." &&
      prevChar !== undefined &&
      nextChar !== undefined &&
      /\d/.test(prevChar) &&
      /\d/.test(nextChar)
    ) {
      continue;
    }

    // Must be end of string or followed by whitespace (or closing quote + whitespace)
    const afterQuote =
      nextChar === '"' || nextChar === "'" || nextChar === ")" ? normalized[i + 2] : nextChar;
    if (afterQuote !== undefined && !/\s/.test(afterQuote)) {
      continue;
    }

    // Check abbreviation ending at index i
    if (ch === ".") {
      const sliceBefore = normalized.slice(start, i + 1);
      const lastToken = sliceBefore.split(/\s+/).pop()?.toLowerCase() ?? "";
      if (ABBREVIATIONS.has(lastToken)) {
        continue;
      }
    }

    const endIdx = nextChar === '"' || nextChar === "'" || nextChar === ")" ? i + 2 : i + 1;
    const sentence = normalized.slice(start, endIdx).trim();
    if (sentence.length > 0) {
      sentences.push(sentence);
    }
    start = endIdx;
  }

  const remainder = normalized.slice(start).trim();
  if (remainder.length > 0) {
    sentences.push(remainder);
  }
  return sentences;
}

/** Check whether a raw word token is eligible for C-test gapping. */
export function isEligibleCtwWord(
  cleanWord: string,
  isSentenceStart: boolean,
): { eligible: boolean; reason?: string } {
  if (cleanWord.length <= 1) {
    return { eligible: false, reason: "single_letter" };
  }
  if (/\d/.test(cleanWord)) {
    return { eligible: false, reason: "contains_number" };
  }
  if (cleanWord.includes("-")) {
    return { eligible: false, reason: "hyphenated_compound" };
  }
  if (!/^[A-Za-z]+$/.test(cleanWord)) {
    return { eligible: false, reason: "non_alphabetic" };
  }
  if (!isSentenceStart && /^[A-Z]/.test(cleanWord)) {
    return { eligible: false, reason: "mid_sentence_capitalized" };
  }
  return { eligible: true };
}

/** Output of `proposeCtwGaps`. */
export interface ProposedCtwGapsResult {
  annotatedText: string;
  gapCount: number;
  selectedWords: string[];
  wordCount: number;
}

/**
 * Propose C-test gaps for a plain academic paragraph:
 * - Sentence 1 stays completely intact.
 * - From sentence 2 onward, every second eligible word is marked `[[word]]` until
 *   `targetGaps` (default 10) exist, skipping 1-letter words, numbers, hyphenated compounds,
 *   and mid-sentence capitalized proper nouns.
 */
export function proposeCtwGaps(plainParagraph: string, targetGaps = 10): ProposedCtwGapsResult {
  const sentences = splitSentences(plainParagraph);
  if (sentences.length < 2) {
    return {
      annotatedText: plainParagraph.trim(),
      gapCount: 0,
      selectedWords: [],
      wordCount: countWords(plainParagraph),
    };
  }

  let gapCount = 0;
  const selectedWords: string[] = [];
  const outputSentences: string[] = [sentences[0] ?? ""];

  for (let sIdx = 1; sIdx < sentences.length; sIdx += 1) {
    const sentence = sentences[sIdx] ?? "";
    const tokens = sentence.split(/\s+/);
    let stepCounter = 0;
    const rewrittenTokens = tokens.map((token, tokenIdx) => {
      if (gapCount >= targetGaps) {
        return token;
      }

      const match = token.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'-]+)([^A-Za-z0-9]*)$/);
      if (!match) {
        return token;
      }
      const lead = match[1] ?? "";
      const core = match[2] ?? "";
      const trail = match[3] ?? "";

      const eligibility = isEligibleCtwWord(core, tokenIdx === 0);
      if (!eligibility.eligible) {
        return token;
      }

      stepCounter += 1;
      // Pick every second eligible word (2nd, 4th, 6th, ...; or 1st if needed at odd positions)
      // Starting on the 2nd eligible word in sentence 2 keeps sentence openings natural.
      if (stepCounter % 2 === 0) {
        gapCount += 1;
        selectedWords.push(core);
        return `${lead}[[${core}]]${trail}`;
      }
      return token;
    });

    outputSentences.push(rewrittenTokens.join(" "));
  }

  const annotatedText = outputSentences.join(" ");
  return {
    annotatedText,
    gapCount,
    selectedWords,
    wordCount: countWords(plainParagraph),
  };
}
