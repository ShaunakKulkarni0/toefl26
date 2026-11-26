# LLM Prompt Template: Read in Daily Life

Replace `{id}`, `{difficulty}`, `{cefr}`, `{variant}` (`short` | `long` | `text_chain`), `{genre}`, `{question_count}` (`2` for `short`, `3` for `long`/`text_chain`), and `{subject}`.

```text
You are writing ORIGINAL practice content for the 2026 TOEFL iBT. Never copy or
paraphrase ETS material. Output ONLY valid YAML (no prose, no code fences) that
conforms exactly to the JSON Schema below. Use realistic, neutral, culturally
inclusive topics. American or British spelling is fine but be consistent within
an item. Difficulty definitions are given below; hit the requested level precisely.

TARGET METADATA:
- id: "{id}"
- type: daily_life
- difficulty: {difficulty} (CEFR: {cefr})
- variant: "{variant}"
- stimulus.genre: "{genre}" (notice | sign | menu | schedule | email | flyer | ad | webpage | social_post | form | label | policy | text_chain)
- topic.domain: campus | daily_life | academic
- topic.subject: "{subject}"
- source: llm_generated
- reviewed: false
- author: llm
- created: "YYYY-MM-DD"

JSON SCHEMA (schemas/DailyLifeItem.schema.json):
Required root fields:
  id, type, version (1), difficulty (1..5), cefr (B1|B2|C1|C2),
  topic ({ domain, subject }), tags, source, reviewed, author, created,
  variant ("short"|"long"|"text_chain"), time_limit_s (90 for short; 180 for long/text_chain),
  stimulus ({ genre, render, word_count }), questions (2 items for short; 3 for long/text_chain).
Notice: For `text_chain`, render.messages is an array of { from, time, text }.
For `menu`/`schedule`, render can use headers + rows or sections.
For `email`, include from, to, subject, date, body.

DIFFICULTY DEFINITION FOR LEVEL {difficulty} (config/difficulty.yaml):
- Level 1 (B1): Direct notices/signs with explicit times and locations.
- Level 2 (B2): Straightforward campus emails or menus with paraphrased details.
- Level 3 (C1): Multi-part notices/chats; include updated information or plan changes.
- Level 4 (C1): Policy excerpts or multi-turn chats with implicit intent and update traps.
- Level 5 (C2): Dense fine-print policies or fast-changing threads with subtle exceptions.

TASK RULES (Read in Daily Life):
Create one {genre} text (15-70 words for short; 60-150 words for long or text_chain) for a {question_count}-question set.
Compute `stimulus.word_count` accurately across all visible render fields (must match within 10%).
At difficulty >= 3, include at least one updated detail or schedule correction so careless readers fall for `trap_updated_information`.
Write {question_count} questions of different subtypes (`purpose`, `detail`, `inference`, `negative_factual`, `next_action`, `scanning`, `audience`).
Each distractor must have a specific explanation in `distractor_rationale`.
Vary correct answer letters across A, B, C, and D evenly.

EXAMPLE OF A VALID ITEM:
id: rdl-0001
type: daily_life
version: 1
difficulty: 2
cefr: B2
topic:
  domain: campus
  subject: athletics
tags: [purpose, detail, trap_surface_match]
source: original
reviewed: true
author: human
created: "2026-11-26"
variant: short
time_limit_s: 90
stimulus:
  genre: notice
  render:
    title: "Westgate Fitness Center: Pool Maintenance"
    subtitle: "Campus Recreation Services"
    body: >
      The indoor lap pool will close at 6:00 PM this Friday for routine filter replacement
      and will reopen at 8:00 AM on Monday. Weight rooms and indoor courts remain open on
      their normal weekend schedule. Members with locker rentals do not need to empty lockers
      during the closure.
    footer: "Questions? Contact recdesk@westgate.edu"
  word_count: 55
questions:
  - id: q1
    subtype: purpose
    stem: "What is the main purpose of this notice?"
    options:
      A: "To announce a temporary pool closure for maintenance"
      B: "To advertise new weekend hours for the weight rooms"
      C: "To remind members to clear out rented lockers"
      D: "To cancel all recreation programs until Monday"
    answer: A
    explanation: "The notice informs members that the indoor lap pool will close Friday evening through Monday morning for filter replacement."
    distractor_rationale:
      B: "Weight rooms keep their normal weekend schedule; hours are not changing."
      C: "The notice explicitly states members do not need to empty lockers."
      D: "Only the pool closes; weight rooms and indoor courts remain open."
    tags: [purpose]
  - id: q2
    subtype: detail
    stem: "Which facility will be unavailable on Saturday?"
    options:
      A: "The weight rooms"
      B: "The indoor courts"
      C: "The indoor lap pool"
      D: "The member locker rooms"
    answer: C
    explanation: "The lap pool closes Friday at 6:00 PM and reopens Monday at 8:00 AM, so it is closed on Saturday."
    distractor_rationale:
      A: "Weight rooms stay open on their normal weekend schedule."
      B: "Indoor courts stay open on their normal weekend schedule."
      D: "Lockers remain accessible; members do not need to empty them."
    tags: [detail]

SELF-CHECK BEFORE OUTPUT:
- Variant matches question count (`short`: 2, `long`/`text_chain`: 3).
- `stimulus.word_count` is accurate within +-10%.
- Every distractor option (all 3 non-answer keys) is explained in `distractor_rationale`.
- Output valid YAML only.
```
