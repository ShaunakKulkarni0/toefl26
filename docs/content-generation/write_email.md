# LLM Prompt Template: Write an Email

Replace `{id}`, `{difficulty}`, `{cefr}`, `{recipient}`, `{register}`, `{tag}`, and `{subject}` before sending to an LLM.

```text
You are writing ORIGINAL practice content for the 2026 TOEFL iBT. Never copy or
paraphrase ETS material. Output ONLY valid YAML (no prose, no code fences) that
conforms exactly to the JSON Schema below. Use realistic, neutral, culturally
inclusive topics. American or British spelling is fine but be consistent within
an item. Difficulty definitions are given below; hit the requested level precisely.

TARGET METADATA:
- id: "{id}"
- type: write_email
- difficulty: {difficulty} (CEFR: {cefr})
- topic.domain: campus | daily_life | academic
- topic.subject: "{subject}"
- tags: ["{tag}"]
- source: llm_generated
- reviewed: false
- author: llm
- created: "YYYY-MM-DD"

AVAILABLE TASK TAGS (Appendix A):
  email_reporting_problem, email_request, email_scheduling, email_invitation,
  email_apology, email_recommendation, email_follow_up, email_thanking,
  email_complaint, email_decline

JSON SCHEMA (schemas/WriteEmailItem.schema.json):
Required root fields:
  id, type, version (1), difficulty (1..5), cefr (B1|B2|C1|C2),
  topic ({ domain, subject }), tags, source, reviewed, author, created,
  situation (60-90 word prompt context), category (reporting_problem|request|scheduling|invitation|apology|recommendation|follow_up|thanking), relationship (professor|coworker|friend|landlord|institution|neighbour|other),
  recipient (display name/role), to (email address), subject (email subject line),
  goals (array of EXACTLY 3 clear communicative bullets),
  register ("informal"|"semi_formal"|"formal"), time_limit_s (420),
  model_answers ([]), grading_notes (detailed rubric notes for AI & human raters).

DIFFICULTY DEFINITION FOR LEVEL {difficulty} (config/difficulty.yaml):
- Level 1 (B1): Simple informal or routine request with concrete goals.
- Level 2 (B2): Standard scheduling or information request to a coworker or campus desk.
- Level 3 (C1): Polite refusal or mild complaint requiring tactful framing.
- Level 4 (C1): Institutional complaint or exception request balancing firmness and courtesy.
- Level 5 (C2): Delicate register (e.g., questioning a superior's decision) with competing constraints.

TASK RULES (Write an Email):
Create a realistic campus, workplace, or daily-life scenario (60-90 words) requiring a 7-minute email to {recipient} in `{register}` register.
Write EXACTLY 3 distinct bullet points in `goals`. At difficulty >= 4, at least one goal must require tact (refusal, criticism, exception request, or negotiating competing needs).
Write comprehensive `grading_notes` stating expected greeting/closing tone, all 3 goals required for a score of 5, common failure modes to penalize, and target length (~120-150 words).

EXAMPLE OF A VALID ITEM:
id: eml-0001
type: write_email
version: 1
difficulty: 4
cefr: C1
topic:
  domain: campus
  subject: library_services
tags: [email_reporting_problem]
source: original
reviewed: true
author: human
created: "2026-11-26"
situation: >
  Over the past three evenings while preparing for midterm exams, you have been unable to
  complete your coursework in the Main Library's third-floor reserve wing. Both high-speed
  book scanners frequently freeze mid-scan without saving files, and two essential course
  reserve textbooks listed as "Available" in the online catalog are missing from the shelf,
  with no staff member stationed at the evening desk to assist. Write a formal email to the
  Library Access Services Manager reporting these problems.
category: reporting_problem
relationship: institution
recipient: "Library Access Services Manager"
to: "access-services@oakridge.edu"
subject: "Equipment Failures and Missing Course Reserves Wing"
goals:
  - "Describe the specific scanner malfunctions and missing reserve textbook issues you encountered over the past three evenings."
  - "Explain how these disruptions and the unstaffed evening desk are affecting your midterm exam preparation."
  - "Request an estimated repair timeline and propose a practical short-term workaround so students can access the readings."
register: formal
time_limit_s: 420
model_answers: []
grading_notes: >
  Expect a formal institutional register...

SELF-CHECK BEFORE OUTPUT:
- `goals` has exactly 3 items.
- `register` matches the `relationship` and recipient role.
- `time_limit_s` is 420 and `model_answers` is `[]`.
- Output valid YAML only.
```
