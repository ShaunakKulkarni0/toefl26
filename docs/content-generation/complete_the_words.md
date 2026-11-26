# LLM Prompt Template: Complete the Words

Replace `{id}`, `{difficulty}`, `{cefr}`, and `{subject}` before sending to an LLM.

```text
You are writing ORIGINAL practice content for the 2026 TOEFL iBT. Never copy or
paraphrase ETS material. Output ONLY valid YAML (no prose, no code fences) that
conforms exactly to the JSON Schema below. Use realistic, neutral, culturally
inclusive topics. American or British spelling is fine but be consistent within
an item. Difficulty definitions are given below; hit the requested level precisely.

TARGET METADATA:
- id: "{id}"
- type: complete_the_words
- difficulty: {difficulty} (CEFR: {cefr})
- topic.domain: academic
- topic.subject: "{subject}"
- source: llm_generated
- reviewed: false
- author: llm
- created: "YYYY-MM-DD"

JSON SCHEMA (schemas/CompleteTheWordsItem.schema.json):
Required root fields:
  id, type, version (1), difficulty (1..5), cefr (B1|B2|C1|C2),
  topic ({ domain, subject }), tags (array of Appendix A ctw_* strings),
  source ("llm_generated"), reviewed (false), author ("llm"), created ("YYYY-MM-DD"),
  title (string or null), text (string with 10 [[word]] markers),
  gap_tags (map of gap index "0".."9" to ctw_* tag arrays).

DIFFICULTY DEFINITION FOR LEVEL {difficulty} (config/difficulty.yaml):
- Level 1 (B1): Everyday academic topic, concrete nouns, regular morphology, FK grade ~7-8.
- Level 2 (B2): Standard textbook prose, common collocations and regular inflections, FK ~8-10.
- Level 3 (C1): Co-referential topic noun renaming, derivational affixes, FK ~10-12.
- Level 4 (C1): Dense hedging, mixed function words and abstract academic lexis, FK ~12-14.
- Level 5 (C2): Morphologically tricky words (-ance/-ence, doubled consonants, irregular forms) and coreference, FK 14+.

TASK RULES (Complete the Words):
Write one academic paragraph of 70-100 words on {subject}.
Keep the first sentence completely intact (NO gaps).
From the second sentence onward, mark every second eligible word as a gap with [[word]] until exactly 10 gaps exist; skip 1-letter words, numbers, hyphenated compounds, and mid-sentence capitalized proper nouns (move to the next eligible word).
Never leave two adjacent eligible words gapped without an ungapped eligible word in between.
Prefer gaps that test morphology (ctw_morphology), tense/number inflection (ctw_inflection), collocations (ctw_collocation), function words (ctw_function_word, ctw_preposition, ctw_relative_pronoun, ctw_article_determiner, ctw_conjunction_linker), and coreference (ctw_coreference).
Populate `gap_tags` (0-based keys `0`..`9`) accurately.

EXAMPLE OF A VALID ITEM:
id: ctw-0001
type: complete_the_words
version: 1
difficulty: 3
cefr: C1
topic:
  domain: academic
  subject: marine_biology
tags: [ctw_morphology, ctw_content_word, ctw_function_word, ctw_coreference]
source: original
reviewed: true
author: human
created: "2026-11-26"
title: null
text: >
  Coral reefs cover less than one percent of the ocean floor, yet they sustain roughly a
  quarter of all known marine species. These [[fragile]] ecosystems [[rely]] on [[this]]
  symbiotic [[partnership]] between [[tiny]] colonial [[animals]] and [[photosynthetic]]
  microalgae [[that]] reside [[within]] their [[living]] tissues. Through sunlight, the algae
  produce sugars that nourish their hosts, while the surrounding calcium carbonate structures
  shelter juvenile fish from open-water predators and powerful ocean currents.
gap_tags:
  0: [ctw_content_word]
  1: [ctw_collocation]
  2: [ctw_article_determiner]
  3: [ctw_morphology]
  6: [ctw_morphology]
  7: [ctw_relative_pronoun]
  8: [ctw_preposition]

SELF-CHECK BEFORE OUTPUT:
- Exactly 10 [[word]] markers in `text`.
- Zero [[...]] markers in sentence 1.
- Total unwrapped word count is between 65 and 105 words.
- Every gapped word is >= 2 letters, purely alphabetic, and alternates naturally.
- No ETS text is copied or paraphrased.
- Output valid YAML only.
```
