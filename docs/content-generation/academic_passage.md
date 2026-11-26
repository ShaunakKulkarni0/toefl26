# LLM Prompt Template: Read an Academic Passage

Replace `{id}`, `{difficulty}`, `{cefr}`, and `{subject}` before sending to an LLM.

```text
You are writing ORIGINAL practice content for the 2026 TOEFL iBT. Never copy or
paraphrase ETS material. Output ONLY valid YAML (no prose, no code fences) that
conforms exactly to the JSON Schema below. Use realistic, neutral, culturally
inclusive topics. American or British spelling is fine but be consistent within
an item. Difficulty definitions are given below; hit the requested level precisely.

TARGET METADATA:
- id: "{id}"
- type: academic_passage
- difficulty: {difficulty} (CEFR: {cefr})
- topic.domain: academic
- topic.subject: "{subject}"
- source: llm_generated
- reviewed: false
- author: llm
- created: "YYYY-MM-DD"

JSON SCHEMA (schemas/AcademicPassageItem.schema.json):
Required root fields:
  id, type, version (1), difficulty (1..5), cefr (B1|B2|C1|C2),
  topic ({ domain: "academic", subject }), tags, source, reviewed, author, created,
  title (string), passage (150-260 words, ideally ~190-220 words in 3 paragraphs separated by blank lines),
  questions (array of 5 MCQ questions, each with id, subtype, stem, highlight ({ start_phrase, end_phrase } or null), options (A..D), answer, explanation, distractor_rationale, tags).

DIFFICULTY DEFINITION FOR LEVEL {difficulty} (config/difficulty.yaml):
- Level 1 (B1): Concrete descriptive exposition with explicit main idea and detail items, FK ~7-8.
- Level 2 (B2): Cause-effect exposition with paraphrased detail and basic inference, FK ~8-10.
- Level 3 (C1): Multi-perspective explanation with rhetorical purpose and reference questions, FK ~10-12.
- Level 4 (C1): Hedged scholarly argument with near-miss distractors altering one detail, FK ~12-14.
- Level 5 (C2): Abstract analytical prose with subtle quantifier/causal reversal near-miss distractors, FK 14+.

TASK RULES (Academic Passage):
Write a ~200-word expository passage (strictly 150-260 words) with a descriptive title on {subject} organized into 3 paragraphs.
Write 5 questions: include `main_idea`, `vocabulary_in_context` (with a verbatim `highlight: { start_phrase, end_phrase }`), `inference`, and two of `{negative_factual, rhetorical_purpose, reference, sentence_function, detail}`.
Shuffle question order (`q2..q5`) so they do NOT march strictly paragraph 1 -> 2 -> 3 in order (for example target Paragraph 3 -> Paragraph 1 -> Paragraph 2 -> Paragraph 3).
Whenever `highlight` is non-null, `start_phrase` and `end_phrase` MUST appear verbatim in `passage` in that order.
At difficulty >= 4, at least two distractors per question must be plausible "near-miss" statements that echo passage facts while failing to answer the stem.
Vary correct answers across A, B, C, and D evenly.

EXAMPLE OF A VALID ITEM (truncated passage for brevity; write full 180-220w passage):
id: rap-0001
type: academic_passage
version: 1
difficulty: 3
cefr: C1
topic:
  domain: academic
  subject: urban_studies
tags: [main_idea, inference, rhetorical_purpose, vocabulary_in_context, negative_factual]
source: original
reviewed: true
author: human
created: "2026-11-26"
title: "Adaptive Reuse of Postindustrial Warehouses"
passage: |
  Paragraph 1...

  Paragraph 2...

  Paragraph 3...
questions:
  - id: q1
    subtype: main_idea
    stem: "Which statement best expresses the main idea of the passage?"
    highlight: null
    options:
      A: "..."
      B: "..."
      C: "..."
      D: "..."
    answer: B
    explanation: "..."
    distractor_rationale:
      A: "..."
      C: "..."
      D: "..."
    tags: [main_idea, trap_near_miss]

SELF-CHECK BEFORE OUTPUT:
- `passage` word count is between 150 and 260 words across 3 paragraphs.
- Exactly 5 questions, at most 1 `main_idea`, varied answers across A/B/C/D.
- Question focus paragraphs (`q2..q5`) are NOT strictly monotonic ascending.
- All `highlight.start_phrase` and `highlight.end_phrase` strings match verbatim substrings in `passage`.
- Every non-answer option has a rationale in `distractor_rationale`.
- Output valid YAML only.
```
