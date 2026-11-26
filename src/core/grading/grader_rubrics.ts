/** Holistic 0-5 scoring rubric and diagnostic criteria for Write an Email (`BUILD.md` §8.3). */
export const EMAIL_RUBRIC_TEXT = `WRITE AN EMAIL (0-5 HOLISTIC RUBRIC)

Score levels:
- 5 (Fully successful): Effective and clearly expressed; elaboration fully supports the
  communicative purpose; varied syntax and precise, idiomatic word choice; consistently
  appropriate social conventions (politeness, register, organisation, how requests, refusals,
  or criticism are framed); almost no errors beyond minor typos a competent writer makes under
  time pressure.
- 4 (Generally successful): Mostly effective and easily understood; adequate elaboration;
  syntactic variety and appropriate word choice; mostly appropriate social conventions; few
  errors.
- 3 (Partially successful): Generally accomplishes the task, but language limits keep parts of
  the message from being fully clear; partial elaboration; moderate range; some noticeable
  errors in structure, word form, idiom, or conventions.
- 2 (Mostly unsuccessful): Attempts the task but is mostly ineffective; limited or irrelevant
  elaboration; some connected sentences with limited range; accumulating errors.
- 1 (Unsuccessful): Very little elaboration; telegraphic or disconnected language; serious
  frequent errors; mostly borrowed from the prompt.
- 0: Blank, off-topic, not English, copied verbatim, or random keystrokes.

Diagnostic criteria (reported in dimension_scores and task_checklist; explanatory, not additive):
- Content: All 3 goals addressed with specific detail (most important factor; deeper
  elaboration raises clarity). Target length signal: ~120-150 words and 7-12 sentences (under
  ~100 words or fewer than 6 sentences suggests under-development; signal only, not a hard
  rule). Discourse coherence (linking phrases, logical flow from purpose to request).
- Vocabulary & grammar: Sentence variety (simple, compound, complex, mixed tenses, questions,
  conditionals); lexical sophistication (less frequent natural vocabulary); collocation accuracy.
- Social conventions: Greeting and sign-off match recipient; polite request framing; register
  matches relationship (formal, semi_formal, informal).
- Accuracy: Typos, grammar, word choice.
- Common mistakes to flag explicitly: template over-reliance (generic stock phrases mismatched
  to recipient), missing politeness (bare imperatives or demands), insufficient elaboration (goals
  touched in one brief sentence each).`;

/**
 * Holistic 0-5 scoring rubric and diagnostic criteria for Academic Discussion (`BUILD.md` §8.3).
 */
export const DISCUSSION_RUBRIC_TEXT = `WRITE FOR AN ACADEMIC DISCUSSION (0-5 HOLISTIC RUBRIC)

Score levels:
- 5 (Fully successful): Relevant, very clearly expressed contribution to the online discussion;
  well-elaborated explanations, examples, and details; effective varied syntax and precise
  idiomatic vocabulary; almost no errors.
- 4 (Generally successful): Relevant contribution, easily understood; adequately elaborated;
  syntactic variety and appropriate word choice; few errors.
- 3 (Partially successful): Mostly relevant and understandable; elaboration with parts missing,
  unclear, or irrelevant; some syntactic variety; some noticeable errors.
- 2 (Mostly unsuccessful): Attempts to contribute, but language limits make ideas hard to
  follow; poorly elaborated or partly relevant; limited range; accumulating errors.
- 1 (Unsuccessful): Words or phrases indicating an attempt with few coherent ideas; severely
  limited range; serious frequent errors; mostly borrowed language.
- 0: Blank, off-topic, not English, copied verbatim, or random keystrokes.

Diagnostic criteria (no social-conventions criterion):
- Clear opinion addressing the professor's question.
- Sound reasoning supporting the position.
- Concrete example or specific detail illustrating the reasoning.
- New contribution: Compare against the two classmate posts and ideas_already_used. Record
  whether the main support is "new", "extends_classmate", or "repeats_classmate". A response
  whose only support repeats a classmate's idea cannot score above 3 and must be flagged with
  error category "repetition_of_classmate". Explicit engagement with a classmate is a plus but
  does not substitute for a new idea.
- Accuracy & range: Sentence variety, lexical sophistication, collocation accuracy, grammar.`;

/** Holistic 0-5 scoring rubric and criteria for Take an Interview (`BUILD.md` §8.3). */
export const INTERVIEW_RUBRIC_TEXT = `TAKE AN INTERVIEW (0-5 HOLISTIC RUBRIC)

Score levels:
- 5 (Fully successful): Fully relevant, well-developed, and coherent response to the question;
  fluent delivery with natural pace and prosody; fully intelligible pronunciation; precise
  vocabulary and complex grammar used accurately with only rare minor slips.
- 4 (Generally successful): Relevant and adequately developed response; generally fluent with
  occasional hesitation or self-correction that does not obscure meaning; largely intelligible
  pronunciation; good vocabulary and grammatical control with few errors.
- 3 (Partially successful): Addresses the question with partial development or limited detail;
  noticeable pauses, fillers, or uneven pace; mostly intelligible though localised
  pronunciation issues may require listener effort; moderate range with noticeable errors.
- 2 (Mostly unsuccessful): Minimally relevant or under-developed; frequent hesitation, long
  pauses, or fragmented speech; pronunciation or prosody lapses often impede understanding;
  limited vocabulary and frequent grammatical errors.
- 1 (Unsuccessful): Severely limited attempt; very brief, disconnected, or mostly unintelligible
  speech; little relevant content.
- 0: No speech detected, off-topic, not English, or unintelligible noise.

Diagnostic dimensions:
- Relevance & elaboration (task_fulfilment, elaboration, coherence): Direct answer plus
  supporting reasons or examples suited to the question's communicative function.
- Fluency & pace (fluency_pace): Speech rate, pausing (>2s pauses), fillers, and false starts.
- Pronunciation & intelligibility (pronunciation_intelligibility): Word-level accuracy, stress,
  rhythm, intonation. Do not penalise accent per se; penalise only reduced intelligibility. Set
  to null if grading from transcript only.
- Grammar & vocabulary (grammar_accuracy, vocabulary_range_precision): Range, precision, and
  accuracy in spontaneous speech.`;
