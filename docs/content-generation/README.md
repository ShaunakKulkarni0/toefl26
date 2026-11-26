# LLM Content-Generation Prompt Templates

This directory contains copy-paste prompt templates for generating **original** TOEFL iBT 2026 practice items in YAML format across all 7 in-scope task types.

## Templates

| Task Type                | Template                                         | Target Schema                                |
| ------------------------ | ------------------------------------------------ | -------------------------------------------- |
| Complete the Words       | [complete_the_words.md](complete_the_words.md)   | `schemas/CompleteTheWordsItem.schema.json`   |
| Read in Daily Life       | [daily_life.md](daily_life.md)                   | `schemas/DailyLifeItem.schema.json`          |
| Read an Academic Passage | [academic_passage.md](academic_passage.md)       | `schemas/AcademicPassageItem.schema.json`    |
| Build a Sentence         | [build_a_sentence.md](build_a_sentence.md)       | `schemas/BuildASentenceItem.schema.json`     |
| Write an Email           | [write_email.md](write_email.md)                 | `schemas/WriteEmailItem.schema.json`         |
| Academic Discussion      | [academic_discussion.md](academic_discussion.md) | `schemas/AcademicDiscussionItem.schema.json` |
| Take an Interview        | [interview.md](interview.md)                     | `schemas/InterviewItem.schema.json`          |

## Workflow

1. Run `npm run content:new -- --type <taskType> --difficulty <1..5>` to reserve the next unused item ID (for example `bas-0051`).
2. Open the matching template and replace placeholders such as `{id}`, `{difficulty}`, `{cefr}`, `{subject}`, and `{grammar_tag}` or `{genre}`.
3. Paste the prompt into any LLM (or use the built-in **Draft Generator** on `/content-health`).
4. Save external LLM output into `content/drafts/<id>.yaml` with `source: llm_generated` and `reviewed: false` (or move to `content/items/<subdir>/<id>.yaml` once human-reviewed with `reviewed: true`).
5. Validate before practicing or adding to a mock:

```bash
npm run content:validate
```
