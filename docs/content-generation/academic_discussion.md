# LLM Prompt Template: Academic Discussion

Replace `{id}`, `{difficulty}`, `{cefr}`, `{course}`, `{tag}`, and `{subject}` before sending to an LLM.

```text
You are writing ORIGINAL practice content for the 2026 TOEFL iBT. Never copy or
paraphrase ETS material. Output ONLY valid YAML (no prose, no code fences) that
conforms exactly to the JSON Schema below. Use realistic, neutral, culturally
inclusive topics. American or British spelling is fine but be consistent within
an item. Difficulty definitions are given below; hit the requested level precisely.

TARGET METADATA:
- id: "{id}"
- type: academic_discussion
- difficulty: {difficulty} (CEFR: {cefr})
- topic.domain: academic
- topic.subject: "{subject}"
- tags: ["{tag}"] (acd_policy | acd_education | acd_technology | acd_science_ethics | acd_economics)
- source: llm_generated
- reviewed: false
- author: llm
- created: "YYYY-MM-DD"

JSON SCHEMA (schemas/AcademicDiscussionItem.schema.json):
Required root fields:
  id, type, version (1), difficulty (1..5), cefr (B1|B2|C1|C2),
  topic ({ domain: "academic", subject }), tags, source, reviewed, author, created,
  course (string), professor ({ name, post }),
  students (array of EXACTLY 2 objects { name, post }),
  min_words (100), time_limit_s (600),
  ideas_already_used (array summarizing classmate points not to merely repeat),
  grading_notes (detailed rubric notes for AI & human raters).

DIFFICULTY DEFINITION FOR LEVEL {difficulty} (config/difficulty.yaml):
- Level 1 (B1): Concrete everyday policy question with clear binary trade-offs.
- Level 2 (B2): Familiar campus or education policy debate with straightforward examples.
- Level 3 (C1): Multi-factor societal or technology debate requiring novel reasoning.
- Level 4 (C1): Abstract urban, economic, or ethical dilemma requiring engagement with peers.
- Level 5 (C2): Complex policy trade-offs where obvious points are already taken by classmates.

TASK RULES (Academic Discussion):
Write a professor discussion prompt (`professor.post`, 50-80 words) ending with a clear open-ended question.
Write 2 student posts (40-60 words each) taking genuinely different positions, each with one concrete reason or example, leaving room for a thoughtful third contribution.
List those already-taken points clearly in `ideas_already_used`.
Include rich `grading_notes` identifying what counts as an original score-5 contribution vs. mere repetition of classmates.

EXAMPLE OF A VALID ITEM:
id: acd-0001
type: academic_discussion
version: 1
difficulty: 4
cefr: C1
topic:
  domain: academic
  subject: urban_planning
tags: [acd_policy]
source: original
reviewed: true
author: human
created: "2026-11-26"
course: "Urban Planning"
professor:
  name: "Dr. Alvarez"
  post: >
    This week we are examining how mid-sized cities allocate scarce street space in historic
    downtown corridors. Several municipalities have recently converted central arterial
    streets into permanent car-free pedestrian plazas, while others prefer keeping limited
    vehicle lanes open alongside congestion pricing and strict speed caps. From a civic
    planning perspective, should mid-sized cities pursue permanent downtown pedestrianization,
    or is a priced mixed-use street model a more practical policy? Explain your reasoning.
students:
  - name: "Hannah"
    post: >
      Permanent car-free plazas are worth the initial adjustment because they transform
      congested corridors into vibrant civic gathering spaces...
  - name: "Marcus"
    post: >
      Eliminating vehicles entirely can unintentionally isolate older residents with limited
      mobility and complicate deliveries for small ground-floor businesses...
min_words: 100
time_limit_s: 600
ideas_already_used:
  - "Car-free plazas boost retail foot traffic and air quality (Hannah)."
  - "Full vehicle bans hinder mobility access and freight deliveries; congestion pricing funds transit (Marcus)."
grading_notes: >
  Reward novel synthesis such as seasonal climate impacts, phased pilots, or curb-management zones...

SELF-CHECK BEFORE OUTPUT:
- `professor.post` ends in a clear question and is 50-80 words.
- `students` has exactly 2 entries with distinct perspectives (~40-60 words each).
- `min_words` is 100 and `time_limit_s` is 600.
- Output valid YAML only.
```
