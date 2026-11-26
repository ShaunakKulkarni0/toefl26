# LLM Prompt Template: Build a Sentence

Replace `{id}`, `{difficulty}`, `{cefr}`, `{grammar_tag}`, and `{subject}` before sending to an LLM.

```text
You are writing ORIGINAL practice content for the 2026 TOEFL iBT. Never copy or
paraphrase ETS material. Output ONLY valid YAML (no prose, no code fences) that
conforms exactly to the JSON Schema below. Use realistic, neutral, culturally
inclusive topics. American or British spelling is fine but be consistent within
an item. Difficulty definitions are given below; hit the requested level precisely.

TARGET METADATA:
- id: "{id}"
- type: build_a_sentence
- difficulty: {difficulty} (CEFR: {cefr})
- topic.domain: campus | daily_life | academic
- topic.subject: "{subject}"
- tags: ["{grammar_tag}"]
- source: llm_generated
- reviewed: false
- author: llm
- created: "YYYY-MM-DD"

AVAILABLE GRAMMAR TAGS (Appendix A):
  bas_embedded_question, bas_indirect_speech, bas_passive, bas_modal_perfect,
  bas_relative_clause, bas_reduced_relative, bas_conditional, bas_inversion,
  bas_cleft, bas_gerund_infinitive, bas_phrasal_prepositional_verb,
  bas_adverb_placement, bas_quantifier, bas_comparative,
  bas_question_formation, bas_negation, bas_causative

JSON SCHEMA (schemas/BuildASentenceItem.schema.json):
Required root fields:
  id, type, version (1), difficulty (1..5), cefr (B1|B2|C1|C2),
  topic ({ domain, subject }), tags, source, reviewed, author, created,
  speaker_a ({ name, line }),
  speaker_b ({ name: "You" }),
  template (array containing fixed anchor tokens if any, "_" slots, and optional trailing "." or "?"),
  chunks (scrambled array equal to answer + distractors as a multiset),
  answer (ordered array of 4-6 chunks matching the number of "_" slots in template),
  alternate_answers (array of alternate valid orderings using the exact same chunks multiset, or []),
  distractors (array of 1 grammatically tempting distractor, or 1-2 at difficulty 5),
  explanation (1-2 sentences explaining the grammar constraint).

DIFFICULTY DEFINITION FOR LEVEL {difficulty} (config/difficulty.yaml):
- Level 1 (B1): Simple clauses, basic question formation, direct SVO replies.
- Level 2 (B2): Comparatives, gerund/infinitive complements, standard modals.
- Level 3 (C1): Embedded questions, passive voice, prepositional verbs, adverb placement.
- Level 4 (C1): Reduced relative clauses, indirect speech, modal perfects, conditionals.
- Level 5 (C2): Inversion after negative adverbials, cleft sentences, mixed/inverted conditionals.

TASK RULES (Build a Sentence):
Create one conversational turn pair targeting `{grammar_tag}`.
Speaker A's line must be natural and <= 15 words.
Speaker B's full reply must be 8-16 words total, built with 4-6 `"_"` slots (chunks of 1-3 words each).
Include exactly 1 grammatically tempting distractor in `distractors` (or 2 at difficulty 5).
`chunks` MUST equal the shuffled multiset of `[...answer, ...distractors]`.
List `alternate_answers` only if a different ordering using the exact same `answer` chunks is genuinely grammatical.

EXAMPLE OF A VALID ITEM:
id: bas-0001
type: build_a_sentence
version: 1
difficulty: 2
cefr: B2
topic:
  domain: campus
  subject: registration
tags: [bas_embedded_question]
source: original
reviewed: true
author: human
created: "2026-11-26"
speaker_a:
  name: "Maya"
  line: "Did the registrar post the updated spring exam schedule yet?"
speaker_b:
  name: "You"
template:
  - "Do you know"
  - "_"
  - "_"
  - "_"
  - "_"
  - "_"
  - "?"
chunks:
  - "post"
  - "did"
  - "the registrar"
  - "when"
  - "it"
  - "will"
answer:
  - "when"
  - "the registrar"
  - "will"
  - "post"
  - "it"
alternate_answers: []
distractors:
  - "did"
explanation: "Embedded questions keep declarative subject-verb order ('when the registrar will post it') rather than inverting an auxiliary like 'did' before the subject."

SELF-CHECK BEFORE OUTPUT:
- Number of `"_"` entries in `template` equals `answer.length` (between 4 and 6).
- `chunks` contains the exact same strings (including duplicates) as `answer + distractors`.
- Every sentence in `alternate_answers` uses the exact same multiset as `answer`.
- Output valid YAML only.
```
