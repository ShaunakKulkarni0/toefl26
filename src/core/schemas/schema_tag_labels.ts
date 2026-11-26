import {
  BAS_GRAMMAR_TARGETS,
  CTW_GAP_TAGS,
  ERROR_TAXONOMY,
  INTERVIEW_TAGS,
  READING_QUESTION_SUBTYPES,
  READING_TRAP_TAGS,
  WRITING_TASK_TAGS,
} from "./schema_tags";

/** User-facing metadata for a TOEFL skill tag, trap tag, or error category. */
export interface SkillTagMeta {
  id: string;
  label: string;
  description: string;
  group: string;
}

const KNOWN_PREFIXES = ["ctw_", "bas_", "trap_", "email_", "acd_", "int_"] as const;

const TAG_META_TABLE: Record<string, Omit<SkillTagMeta, "id">> = {
  // Reading Question Subtypes
  main_idea: {
    label: "Main Idea",
    description: "Identifying the central message or overall theme of the passage.",
    group: "Reading Comprehension",
  },
  detail: {
    label: "Specific Detail",
    description: "Locating facts or statements directly supported by the text.",
    group: "Reading Comprehension",
  },
  negative_factual: {
    label: "NOT / EXCEPT",
    description: "Finding the one choice that contradicts or is absent from the text.",
    group: "Reading Comprehension",
  },
  vocabulary_in_context: {
    label: "Vocab in Context",
    description: "Determining a word or phrase meaning from surrounding context.",
    group: "Reading Comprehension",
  },
  reference: {
    label: "Pronoun Reference",
    description: "Identifying which noun or idea a pronoun refers back to.",
    group: "Reading Comprehension",
  },
  inference: {
    label: "Inference",
    description: "Drawing a logical conclusion implied but not stated outright.",
    group: "Reading Comprehension",
  },
  rhetorical_purpose: {
    label: "Author Purpose",
    description: "Understanding why the author includes a specific example or detail.",
    group: "Reading Comprehension",
  },
  sentence_function: {
    label: "Sentence Function",
    description: "Explaining what role a highlighted sentence plays in the paragraph.",
    group: "Reading Comprehension",
  },
  paraphrase: {
    label: "Paraphrase",
    description: "Recognizing the option that accurately restates an idea.",
    group: "Reading Comprehension",
  },
  purpose: {
    label: "Text Purpose",
    description: "Identifying why an everyday email, notice, or sign was written.",
    group: "Daily Life Reading",
  },
  audience: {
    label: "Target Audience",
    description: "Recognizing who the message, notice, or flyer is intended for.",
    group: "Daily Life Reading",
  },
  tone_attitude: {
    label: "Tone & Attitude",
    description: "Reading the writer's stance, urgency, or emotional attitude.",
    group: "Reading Comprehension",
  },
  prediction: {
    label: "Next Development",
    description: "Anticipating what the writer or speaker is likely to discuss next.",
    group: "Reading Comprehension",
  },
  next_action: {
    label: "Next Action",
    description: "Determining what step a reader must take after reading a notice.",
    group: "Daily Life Reading",
  },
  scanning: {
    label: "Detail Scanning",
    description: "Quickly checking dates, prices, room numbers, or schedule entries.",
    group: "Daily Life Reading",
  },

  // Complete the Words (C-Test) Gap Tags
  ctw_function_word: {
    label: "Function Words",
    description: "Articles, auxiliaries, pronouns, and short structural grammar words.",
    group: "Complete the Words",
  },
  ctw_preposition: {
    label: "Prepositions",
    description: "Completing preposition endings and fixed prepositional expressions.",
    group: "Complete the Words",
  },
  ctw_article_determiner: {
    label: "Articles & Determiners",
    description: "Selecting determiners such as this, these, some, or every.",
    group: "Complete the Words",
  },
  ctw_relative_pronoun: {
    label: "Relative Pronouns",
    description: "Using which, that, whose, where, or whom to link clauses.",
    group: "Complete the Words",
  },
  ctw_conjunction_linker: {
    label: "Conjunctions & Linkers",
    description: "Logical connectors such as however, although, or because.",
    group: "Complete the Words",
  },
  ctw_content_word: {
    label: "Content Words",
    description: "Core academic nouns, verbs, adjectives, and meaning words.",
    group: "Complete the Words",
  },
  ctw_morphology: {
    label: "Word Forms & Suffixes",
    description: "Choosing the right noun, verb, adjective, or adverb word ending.",
    group: "Complete the Words",
  },
  ctw_inflection: {
    label: "Verb & Plural Endings",
    description: "Tense, subject-verb agreement, plural -s, or participle endings.",
    group: "Complete the Words",
  },
  ctw_collocation: {
    label: "Natural Collocations",
    description: "Words that commonly pair together in natural academic prose.",
    group: "Complete the Words",
  },
  ctw_spelling_trap: {
    label: "Spelling Traps",
    description: "Double letters, silent letters, or irregular ending spellings.",
    group: "Complete the Words",
  },
  ctw_coreference: {
    label: "Pronoun & Reference Links",
    description: "Connecting partial words back to people or ideas mentioned earlier.",
    group: "Complete the Words",
  },

  // Reading Distractor Trap Tags
  trap_updated_information: {
    label: "Updated Info Traps",
    description: "Spotting details that were corrected or changed in a later update.",
    group: "Distractor Awareness",
  },
  trap_near_miss: {
    label: "Near-Miss Traps",
    description: "Avoiding choices that are mostly true except for one wrong qualifier.",
    group: "Distractor Awareness",
  },
  trap_surface_match: {
    label: "Surface Word Traps",
    description: "Avoiding options that repeat passage words with a twisted meaning.",
    group: "Distractor Awareness",
  },

  // Build a Sentence Grammar Targets
  bas_embedded_question: {
    label: "Embedded Questions",
    description: "Using statement word order inside questions like 'I wonder where she went.'",
    group: "Sentence Structure",
  },
  bas_indirect_speech: {
    label: "Indirect Speech",
    description: "Reporting what someone said or asked with accurate tense and order.",
    group: "Sentence Structure",
  },
  bas_passive: {
    label: "Passive Voice",
    description: "Ordering auxiliary + past participle + optional agent phrases.",
    group: "Sentence Structure",
  },
  bas_modal_perfect: {
    label: "Modal Perfects",
    description: "Forming past modal patterns such as should have, might have, or could have.",
    group: "Sentence Structure",
  },
  bas_relative_clause: {
    label: "Relative Clauses",
    description: "Placing who/which/that clauses cleanly right after the noun they modify.",
    group: "Sentence Structure",
  },
  bas_reduced_relative: {
    label: "Reduced Relatives",
    description: "Ordering participle modifiers without full relative pronouns.",
    group: "Sentence Structure",
  },
  bas_conditional: {
    label: "Conditionals",
    description: "Balancing if-clauses and result clauses across real or hypothetical time.",
    group: "Sentence Structure",
  },
  bas_inversion: {
    label: "Subject-Verb Inversion",
    description: "Placing auxiliary before subject after negative or restrictive openers.",
    group: "Sentence Structure",
  },
  bas_cleft: {
    label: "Cleft Sentences",
    description: "Highlighting focus with 'It is ... that ...' or 'What ... is ...' structures.",
    group: "Sentence Structure",
  },
  bas_gerund_infinitive: {
    label: "Gerunds & Infinitives",
    description: "Pairing verbs cleanly with -ing forms or to-infinitives.",
    group: "Sentence Structure",
  },
  bas_phrasal_prepositional_verb: {
    label: "Phrasal Verbs",
    description: "Placing verb + particle/preposition combinations in natural order.",
    group: "Sentence Structure",
  },
  bas_adverb_placement: {
    label: "Adverb Placement",
    description: "Positioning frequency, manner, and focus adverbs accurately.",
    group: "Sentence Structure",
  },
  bas_quantifier: {
    label: "Quantifiers",
    description: "Pairing amount expressions like few, several, or much with target nouns.",
    group: "Sentence Structure",
  },
  bas_comparative: {
    label: "Comparatives",
    description: "Structuring comparative and superlative phrases accurately.",
    group: "Sentence Structure",
  },
  bas_question_formation: {
    label: "Question Word Order",
    description: "Forming direct wh- and yes/no questions with correct auxiliary placement.",
    group: "Sentence Structure",
  },
  bas_negation: {
    label: "Negation Structure",
    description: "Placing negative markers and negative polarity words accurately.",
    group: "Sentence Structure",
  },
  bas_causative: {
    label: "Causative Verbs",
    description: "Ordering have/make/let/get + object + base verb or participle.",
    group: "Sentence Structure",
  },

  // Writing Task Tags
  email_reporting_problem: {
    label: "Reporting a Problem",
    description: "Explaining an issue clearly and proposing a practical fix.",
    group: "Email Writing",
  },
  email_request: {
    label: "Making a Request",
    description: "Asking politely for information, permission, or assistance.",
    group: "Email Writing",
  },
  email_scheduling: {
    label: "Scheduling",
    description: "Coordinating dates, deadlines, or meeting availability clearly.",
    group: "Email Writing",
  },
  email_invitation: {
    label: "Invitation",
    description: "Extending a clear invitation with purpose, time, and next steps.",
    group: "Email Writing",
  },
  email_apology: {
    label: "Apology",
    description: "Acknowledging a mistake professionally and offering a remedy.",
    group: "Email Writing",
  },
  email_recommendation: {
    label: "Recommendation",
    description: "Suggesting options or candidates with clear supporting reasons.",
    group: "Email Writing",
  },
  email_follow_up: {
    label: "Follow-Up",
    description: "Checking status concisely while recalling prior context.",
    group: "Email Writing",
  },
  email_thanking: {
    label: "Thank-You Note",
    description: "Expressing appreciation specifically and professionally.",
    group: "Email Writing",
  },
  email_complaint: {
    label: "Complaint",
    description: "Stating dissatisfaction constructively with specific requested action.",
    group: "Email Writing",
  },
  email_decline: {
    label: "Polite Decline",
    description: "Turning down an offer tactfully while preserving goodwill.",
    group: "Email Writing",
  },
  acd_policy: {
    label: "Policy Debate",
    description: "Evaluating campus or public policy rules and practical trade-offs.",
    group: "Academic Discussion",
  },
  acd_education: {
    label: "Education Topic",
    description: "Discussing teaching, curriculum, and student learning choices.",
    group: "Academic Discussion",
  },
  acd_technology: {
    label: "Technology Topic",
    description: "Weighing digital tools, automation, and societal effects.",
    group: "Academic Discussion",
  },
  acd_science_ethics: {
    label: "Science & Ethics",
    description: "Examining research responsibility, evidence, and ethical limits.",
    group: "Academic Discussion",
  },
  acd_economics: {
    label: "Economics Topic",
    description: "Analyzing incentives, costs, markets, and resource choices.",
    group: "Academic Discussion",
  },

  // Interview Tags
  int_personal: {
    label: "Personal Background",
    description: "Warm-up questions about everyday habits, study, or personal routines.",
    group: "Speaking Interview",
  },
  int_experience: {
    label: "Past Experience",
    description: "Describing a concrete past event or experience with brief reflection.",
    group: "Speaking Interview",
  },
  int_opinion: {
    label: "Opinion & Stance",
    description: "Stating and supporting a personal viewpoint with one clear example.",
    group: "Speaking Interview",
  },
  int_societal: {
    label: "Broader Impact",
    description: "Connecting a personal topic to wider community or societal trends.",
    group: "Speaking Interview",
  },
  int_hypothetical: {
    label: "Hypothetical Scenario",
    description: "Reasoning through what could happen under an imagined condition.",
    group: "Speaking Interview",
  },
  int_prediction: {
    label: "Future Prediction",
    description: "Explaining how a trend or practice may evolve in the future.",
    group: "Speaking Interview",
  },

  // Grader Error Taxonomy
  article: {
    label: "Articles (a / an / the)",
    description: "Missing, extra, or mismatched definite and indefinite articles.",
    group: "Grammar & Mechanics",
  },
  preposition: {
    label: "Prepositions",
    description: "Incorrect or missing prepositions such as in, on, at, for, or to.",
    group: "Grammar & Mechanics",
  },
  verb_tense: {
    label: "Verb Tense",
    description: "Timeframe mismatches between past, present, future, or perfect forms.",
    group: "Grammar & Mechanics",
  },
  verb_form: {
    label: "Verb Form",
    description: "Base, infinitive, gerund, or participle form errors.",
    group: "Grammar & Mechanics",
  },
  subject_verb_agreement: {
    label: "Subject-Verb Agreement",
    description: "Singular/plural mismatch between subject and main verb.",
    group: "Grammar & Mechanics",
  },
  countability: {
    label: "Countable vs Uncountable",
    description: "Pluralization or quantifier errors on uncountable or plural nouns.",
    group: "Grammar & Mechanics",
  },
  word_form: {
    label: "Word Form",
    description: "Using a noun, verb, adjective, or adverb form in the wrong slot.",
    group: "Vocabulary & Style",
  },
  word_choice: {
    label: "Word Choice",
    description: "Imprecise or unnatural vocabulary for the intended meaning.",
    group: "Vocabulary & Style",
  },
  collocation: {
    label: "Collocations",
    description: "Unnatural word combinations where a standard phrasing is expected.",
    group: "Vocabulary & Style",
  },
  idiom: {
    label: "Idiomatic Phrasing",
    description: "Over-literal or awkward fixed phrases.",
    group: "Vocabulary & Style",
  },
  register: {
    label: "Tone & Register",
    description: "Tone that is overly casual or overly stiff for the audience.",
    group: "Vocabulary & Style",
  },
  spelling: {
    label: "Spelling",
    description: "Misspelled words or typographical errors.",
    group: "Grammar & Mechanics",
  },
  punctuation: {
    label: "Punctuation",
    description: "Missing or misplaced commas, apostrophes, or terminal marks.",
    group: "Grammar & Mechanics",
  },
  sentence_boundary: {
    label: "Run-ons & Fragments",
    description: "Comma splices, run-on clauses, or incomplete sentences.",
    group: "Grammar & Mechanics",
  },
  word_order: {
    label: "Word Order",
    description: "Misordered clauses, modifiers, or embedded question order.",
    group: "Grammar & Mechanics",
  },
  reference_pronoun: {
    label: "Pronoun Clarity",
    description: "Ambiguous or mismatched pronoun-antecedent references.",
    group: "Cohesion & Discourse",
  },
  cohesion_linker: {
    label: "Transitions & Linkers",
    description: "Missing, repetitive, or illogical transition connectors.",
    group: "Cohesion & Discourse",
  },
  redundancy_wordiness: {
    label: "Wordiness & Repetition",
    description: "Filler wording or repeated ideas that weaken conciseness.",
    group: "Vocabulary & Style",
  },
  task_coverage: {
    label: "Task Coverage",
    description: "Missing or under-addressed bullet points from the prompt.",
    group: "Task Fulfillment",
  },
  development: {
    label: "Idea Development",
    description: "Claims that need sharper explanation or a concrete example.",
    group: "Task Fulfillment",
  },
  engagement: {
    label: "Discussion Engagement",
    description: "How clearly your response builds on classmates' points.",
    group: "Task Fulfillment",
  },
  repetition_of_classmate: {
    label: "Repeating Classmates",
    description: "Restating a peer's point instead of adding an original angle.",
    group: "Task Fulfillment",
  },
  social_convention: {
    label: "Email Conventions",
    description: "Opening greeting, sign-off, and polite framing for the recipient.",
    group: "Task Fulfillment",
  },
  template_overuse: {
    label: "Memorized Templates",
    description: "Generic boilerplate phrasing that crowds out original content.",
    group: "Vocabulary & Style",
  },
  sentence_variety: {
    label: "Sentence Variety",
    description: "Over-reliance on repetitive simple sentence structures.",
    group: "Cohesion & Discourse",
  },
  fluency_pausing: {
    label: "Fluency & Pauses",
    description: "Mid-clause hesitation, false starts, or choppy pacing.",
    group: "Speaking Delivery",
  },
  pronunciation_segmental: {
    label: "Clear Articulation",
    description: "Consonant or vowel clarity that affects intelligibility.",
    group: "Speaking Delivery",
  },
  pronunciation_prosody: {
    label: "Stress & Intonation",
    description: "Word stress, rhythm, and natural sentence intonation.",
    group: "Speaking Delivery",
  },
  filler_overuse: {
    label: "Filler Words",
    description: "Frequent uh, um, or repeated hesitation markers.",
    group: "Speaking Delivery",
  },
};

function humanizeFallbackTag(raw: string): string {
  let cleaned = raw.trim();
  for (const prefix of KNOWN_PREFIXES) {
    if (cleaned.startsWith(prefix)) {
      cleaned = cleaned.slice(prefix.length);
      break;
    }
  }
  const words = cleaned
    .split(/[_-]+/)
    .map((w) => w.trim())
    .filter(Boolean);
  if (words.length === 0) {
    return "General Skill";
  }
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/**
 * Look up plain-English display label, explanation, and group for any Appendix A skill tag
 * or grader error category, falling back cleanly for custom YAML tags.
 */
export function getSkillTagMeta(tag: string): SkillTagMeta {
  const key = tag.trim();
  const hit = TAG_META_TABLE[key];
  if (hit) {
    return { id: key, ...hit };
  }
  return {
    id: key,
    label: humanizeFallbackTag(key),
    description: "Targeted TOEFL skill or question pattern.",
    group: inferFallbackGroup(key),
  };
}

function inferFallbackGroup(tag: string): string {
  if ((READING_QUESTION_SUBTYPES as readonly string[]).includes(tag)) {
    return "Reading Comprehension";
  }
  if ((CTW_GAP_TAGS as readonly string[]).includes(tag) || tag.startsWith("ctw_")) {
    return "Complete the Words";
  }
  if ((READING_TRAP_TAGS as readonly string[]).includes(tag) || tag.startsWith("trap_")) {
    return "Distractor Awareness";
  }
  if ((BAS_GRAMMAR_TARGETS as readonly string[]).includes(tag) || tag.startsWith("bas_")) {
    return "Sentence Structure";
  }
  if ((WRITING_TASK_TAGS as readonly string[]).includes(tag)) {
    return tag.startsWith("email_") ? "Email Writing" : "Academic Discussion";
  }
  if ((INTERVIEW_TAGS as readonly string[]).includes(tag) || tag.startsWith("int_")) {
    return "Speaking Interview";
  }
  if ((ERROR_TAXONOMY as readonly string[]).includes(tag)) {
    return "Grammar & Style";
  }
  return "Skill Focus";
}

/** Convenience helper returning the plain-English label for any skill tag or error key. */
export function formatSkillTagLabel(tag: string): string {
  return getSkillTagMeta(tag).label;
}
