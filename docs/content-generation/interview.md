# LLM Prompt Template: Take an Interview

Replace `{id}`, `{difficulty}`, `{cefr}`, and `{subject}` before sending to an LLM.

```text
You are writing ORIGINAL practice content for the 2026 TOEFL iBT. Never copy or
paraphrase ETS material. Output ONLY valid YAML (no prose, no code fences) that
conforms exactly to the JSON Schema below. Use realistic, neutral, culturally
inclusive topics. American or British spelling is fine but be consistent within
an item. Difficulty definitions are given below; hit the requested level precisely.

TARGET METADATA:
- id: "{id}"
- type: interview
- difficulty: {difficulty} (CEFR: {cefr})
- topic.domain: daily_life | campus | academic
- topic.subject: "{subject}"
- tags: [int_personal, int_experience, int_opinion, int_societal] # Q4 may use int_hypothetical or int_prediction
- source: llm_generated
- reviewed: false
- author: llm
- created: "YYYY-MM-DD"

JSON SCHEMA (schemas/InterviewItem.schema.json):
Required root fields:
  id, type, version (1), difficulty (1..5), cefr (B1|B2|C1|C2),
  topic ({ domain, subject }), tags, source, reviewed, author, created,
  scenario (1-2 sentence research-study framing),
  interviewer ({ name }),
  questions (array of 4 objects: { n: 1..4, function, text }, NO `audio` field or `audio: null`),
  response_time_s (45), grading_notes (turn-by-turn evaluation notes for Q1-Q4).

DIFFICULTY DEFINITION FOR LEVEL {difficulty} (config/difficulty.yaml):
- Level 1 (B1): Everyday personal routine topic with concrete Q1-Q4 progression.
- Level 2 (B2): Familiar campus/work experience topic with clear opinion prompt.
- Level 3 (C1): Community or media habits requiring justified opinion and comparison.
- Level 4 (C1): Public policy or institutional prioritisation requiring trade-off reasoning.
- Level 5 (C2): Abstract societal evaluation and counterfactual prediction under 45s time pressure.

TASK RULES (Take an Interview):
Write a 1-2 sentence scenario introducing a short research interview about {subject}.
Write EXACTLY 4 questions numbered `n: 1` through `n: 4` on that unified theme in strictly increasing communicative complexity:
  - Q1 (`function: personal`): current habit, routine, or personal preference
  - Q2 (`function: experience`): specific past memory or concrete example
  - Q3 (`function: opinion`): stance + justification on a trade-off or debate
  - Q4 (`function: societal` | `hypothetical` | `prediction`): broader civic impact, imagined change, or 10-year outlook
Keep each question <= 30 words in natural spoken English (contractions encouraged).
Do NOT include audio URLs (`audio` must be omitted or null in v1).

EXAMPLE OF A VALID ITEM:
id: int-0001
type: interview
version: 1
difficulty: 4
cefr: C1
topic:
  domain: daily_life
  subject: public_libraries
tags: [int_personal, int_experience, int_opinion, int_societal]
source: original
reviewed: true
author: human
created: "2026-11-26"
scenario: >
  You are participating in a community research interview about how residents use local
  public libraries and neighborhood learning spaces today. The interviewer will ask you
  four short questions, one at a time, and you will have 45 seconds to answer each.
interviewer:
  name: "Ms. Rivera"
questions:
  - n: 1
    function: personal
    text: "To begin, how often do you visit a public library or similar quiet study space, and what do you usually go there to do?"
  - n: 2
    function: experience
    text: "Could you describe a memorable time when a public library resource, event, or staff member helped you solve a practical or academic problem?"
  - n: 3
    function: opinion
    text: "Some library boards want to replace part of their physical book shelves with digital media studios and coworking rooms. Do you think that is a good direction? Why or why not?"
  - n: 4
    function: societal
    text: "Looking ahead ten years, how do you think the civic role of public libraries will change for cities and underserved neighborhoods?"
response_time_s: 45
grading_notes: >
  Evaluate four 45-second spontaneous spoken turns across task progression...

SELF-CHECK BEFORE OUTPUT:
- Questions are numbered `1`, `2`, `3`, `4` with functions `personal` -> `experience` -> `opinion` -> `societal`/`hypothetical`/`prediction`.
- Every question is <= 30 words.
- `response_time_s` is 45.
- Output valid YAML only.
```
