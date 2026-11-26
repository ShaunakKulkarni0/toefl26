import type { GraderConfig, ScoringConfig } from "../schemas/schema_config";
import type { GradeResult, GraderErrorEntrySchema } from "../schemas/schema_grader";
import type { z } from "zod";
import { countResponseTextStats, postProcessGradeResult } from "./grader_postprocess";
import type {
  DiscussionGradeInput,
  EmailGradeInput,
  GradeExecutionResult,
  Grader,
  InterviewGradeInput,
  TutorAnswer,
  TutorQuestionInput,
} from "./grader_port";
import { PROMPT_VERSION } from "./grader_prompts";

type GraderError = z.infer<typeof GraderErrorEntrySchema>;

const STOPWORDS = new Set([
  "the",
  "and",
  "that",
  "with",
  "from",
  "this",
  "they",
  "have",
  "will",
  "more",
  "less",
  "their",
  "about",
  "would",
  "could",
  "should",
  "into",
  "than",
  "also",
  "such",
  "been",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "because",
  "some",
  "many",
  "most",
  "make",
  "students",
  "people",
]);

function extractContentTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !STOPWORDS.has(token));
}

function findEvidenceSnippet(responseText: string, keywords: string[]): string {
  const sentences = responseText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    if (keywords.some((kw) => lower.includes(kw))) {
      return sentence.slice(0, 140);
    }
  }
  return "";
}

function firstVerbatimSpan(text: string, fallbackMax = 48): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return "";
  }
  const firstLine = trimmed.split(/\r?\n/)[0]?.trim() ?? trimmed;
  return firstLine.slice(0, fallbackMax);
}

function collectTextErrors(
  responseText: string,
  register?: "formal" | "semi_formal" | "informal",
): GraderError[] {
  const errors: GraderError[] = [];

  const lowerIMatch = /\bi\b/.exec(responseText);
  if (lowerIMatch) {
    errors.push({
      category: "spelling",
      quote: lowerIMatch[0],
      problem: 'First-person pronoun "i" must be capitalised in English.',
      correction: "I",
      severity: "minor",
    });
  }

  const doubleSpaceMatch = /\S {2,}\S/.exec(responseText);
  if (doubleSpaceMatch) {
    errors.push({
      category: "punctuation",
      quote: doubleSpaceMatch[0],
      problem: "Repeated spaces appear between words.",
      correction: doubleSpaceMatch[0].replace(/\s+/g, " "),
      severity: "minor",
    });
  }

  if (register === "formal" || register === "semi_formal") {
    const slangMatch = /\b(hey|gonna|wanna|lol|bro|stuff|things)\b/i.exec(responseText);
    if (slangMatch) {
      errors.push({
        category: "register",
        quote: slangMatch[0],
        problem: `The expression "${slangMatch[0]}" is too informal for a ${register} email.`,
        correction:
          register === "formal" ? "Dear ... / planning to / items" : "Hello ... / going to",
        severity: "moderate",
      });
    }
    const bareCommandMatch = /\b(send me|give me|fix this|tell me)\b/i.exec(responseText);
    if (bareCommandMatch) {
      errors.push({
        category: "social_convention",
        quote: bareCommandMatch[0],
        problem: "A bare imperative sounds abrupt; frame requests politely.",
        correction: `Could you please ${bareCommandMatch[0].toLowerCase()}`,
        severity: "moderate",
      });
    }
  }

  return errors;
}

/**
 * Deterministic, key-free `Grader` implementation for tests, offline mode, and `GRADER_MODE=fake`.
 */
export class FakeGrader implements Grader {
  private readonly modelName = "fake-grader-v1";

  constructor(
    private readonly graderConfig: GraderConfig,
    private readonly scoringConfig: ScoringConfig,
  ) {}

  async gradeEmail(input: EmailGradeInput): Promise<GradeExecutionResult> {
    const { item, responseText } = input;
    const stats = countResponseTextStats(responseText);
    const hasGreeting = /^(dear|hi|hello|hey|good morning|good afternoon|to)\b/im.test(
      responseText.trim(),
    );
    const hasClosing = /(sincerely|regards|best|thanks|thank you|cheers|warmly|yours)\b/im.test(
      responseText,
    );
    const hasPurpose = /(writing to|reaching out|wanted to|contacting|regarding|about)/i.test(
      responseText,
    );
    const hasRequest =
      /(could you|would you|please|let me know|wonder if|appreciate|able to)/i.test(responseText);

    const responseTokens = new Set(extractContentTokens(responseText));
    const checklist = item.goals.map((goal) => {
      const goalTokens = extractContentTokens(goal);
      const hits = goalTokens.filter((token) => responseTokens.has(token));
      const ratio = goalTokens.length > 0 ? hits.length / goalTokens.length : 0;
      const met: "yes" | "partly" | "no" =
        ratio >= 0.4 && stats.words >= 40 ? "yes" : ratio > 0 ? "partly" : "no";
      const evidence = findEvidenceSnippet(responseText, hits);
      return { requirement: goal, met, evidence };
    });

    const goalsMetCount = checklist.filter((c) => c.met === "yes").length;
    const errors = collectTextErrors(responseText, item.register);
    const registerIssues = errors.some(
      (e) => e.category === "register" || e.category === "social_convention",
    );

    let rubricScore = 0;
    if (stats.words >= 5) {
      if (stats.words < 30) {
        rubricScore = 1;
      } else if (stats.words < 60 || goalsMetCount === 0) {
        rubricScore = 2;
      } else if (stats.words < 95 || !hasGreeting || !hasClosing || goalsMetCount < 2) {
        rubricScore = 3;
      } else if (stats.words < 120 || stats.sentences < 6 || goalsMetCount < 3 || registerIssues) {
        rubricScore = 4;
      } else {
        rubricScore = 5;
      }
    }

    if (stats.words >= 5 && stats.words < 80) {
      const snippet = firstVerbatimSpan(responseText);
      if (snippet) {
        errors.push({
          category: "development",
          quote: snippet,
          problem: "Response is under-developed and needs specific detail for all three goals.",
          correction: `${snippet} (expand each goal with concrete context and polite framing.)`,
          severity: "moderate",
        });
      }
    }

    const strengths: string[] = [];
    if (hasGreeting && hasClosing)
      strengths.push("Includes clear opening and closing conventions.");
    if (goalsMetCount >= 2) strengths.push(`Addresses ${goalsMetCount} of 3 prompt goals.`);
    if (stats.words >= 120) strengths.push("Provides thorough elaboration within target length.");

    const priorities: string[] = [];
    if (goalsMetCount < 3)
      priorities.push("Address all three bulleted goals with explicit detail.");
    if (stats.words < 110) priorities.push("Expand explanations to reach 120-150 words.");
    if (!hasGreeting || !hasClosing || registerIssues) {
      priorities.push(
        `Match greeting, request framing, and sign-off to ${item.register} register.`,
      );
    }
    if (priorities.length === 0) {
      priorities.push("Maintain precision in collocations and syntactic variety under timing.");
    }

    const raw: GradeResult = {
      rubric_score: rubricScore,
      estimated_task_band: 1.0,
      confidence: rubricScore === 4 ? "medium" : "high",
      borderline: rubricScore === 4 ? { lower: 4, upper: 5 } : null,
      dimension_scores: {
        task_fulfilment: Math.min(5, Math.max(0, goalsMetCount + (stats.words >= 60 ? 2 : 0))),
        elaboration: stats.words >= 120 ? 5 : stats.words >= 80 ? 4 : stats.words >= 40 ? 3 : 1,
        organisation: hasGreeting && hasClosing ? 4 : 2,
        social_conventions: registerIssues ? 2 : hasGreeting && hasClosing ? 5 : 3,
        coherence: stats.sentences >= 6 ? 4 : 2,
        sentence_variety: stats.sentences >= 7 ? 4 : 3,
        lexical_sophistication: rubricScore,
        collocation_accuracy: rubricScore,
      },
      task_checklist: checklist,
      text_stats: stats,
      structure_check: {
        greeting: hasGreeting,
        purpose_statement: hasPurpose,
        request: hasRequest,
        closing: hasClosing,
        register_matches_recipient: registerIssues
          ? "partly"
          : hasGreeting && hasClosing
            ? "yes"
            : "partly",
      },
      errors,
      strengths: strengths.slice(0, 3),
      priorities: priorities.slice(0, 3),
      model_answer: this.graderConfig.include_model_answer
        ? (item.model_answers[0] ?? null)
        : null,
      rater_notes: `Deterministic fake grade: ${stats.words} words, ${stats.sentences} sentences, ${goalsMetCount}/3 goals covered.`,
    };

    const result = postProcessGradeResult(raw, {
      taskType: "write_email",
      responseText,
      scoringConfig: this.scoringConfig,
      includeModelAnswer: this.graderConfig.include_model_answer,
    });

    return {
      result,
      model: this.modelName,
      promptVersion: PROMPT_VERSION,
      latencyMs: 1,
      tokensIn: Math.max(100, stats.words * 2),
      tokensOut: 180,
      rawResponse: JSON.stringify(result),
    };
  }

  async gradeDiscussion(input: DiscussionGradeInput): Promise<GradeExecutionResult> {
    const { item, responseText } = input;
    const stats = countResponseTextStats(responseText);
    const hasOpinion =
      /(i believe|in my opinion|i think|i agree|i disagree|personally|clearly)/i.test(
        responseText,
      );
    const hasReasoning = /(because|since|therefore|as a result|due to|which means|helps)/i.test(
      responseText,
    );
    const hasExample = /(for example|for instance|such as|in my experience|one example)/i.test(
      responseText,
    );
    const engagesClassmate =
      responseText.toLowerCase().includes(item.students[0].name.toLowerCase()) ||
      responseText.toLowerCase().includes(item.students[1].name.toLowerCase()) ||
      /(classmate|mentioned|pointed out|agree with|disagree with)/i.test(responseText);

    const responseTokens = extractContentTokens(responseText);
    const responseTokenSet = new Set(responseTokens);
    const ideaTokenSet = new Set(
      item.ideas_already_used.flatMap((idea) => extractContentTokens(idea)),
    );

    let maxIdeaOverlap = 0;
    let matchedIdea = "";
    for (const idea of item.ideas_already_used) {
      const tokens = extractContentTokens(idea);
      if (tokens.length === 0) continue;
      const hits = tokens.filter((t) => responseTokenSet.has(t)).length;
      const ratio = hits / tokens.length;
      if (ratio > maxIdeaOverlap) {
        maxIdeaOverlap = ratio;
        matchedIdea = idea;
      }
    }

    const novelTokens = responseTokens.filter((t) => !ideaTokenSet.has(t));
    const uniqueNovelRatio =
      responseTokens.length > 0 ? novelTokens.length / responseTokens.length : 0;
    const repeatsClassmate = maxIdeaOverlap >= 0.45 && uniqueNovelRatio < 0.45;

    const errors = collectTextErrors(responseText);
    if (repeatsClassmate && stats.words >= 5) {
      const quote =
        findEvidenceSnippet(responseText, extractContentTokens(matchedIdea)) ||
        firstVerbatimSpan(responseText);
      if (quote) {
        errors.push({
          category: "repetition_of_classmate",
          quote,
          problem: "Main supporting point repeats an idea already raised by a classmate.",
          correction: "Introduce an original argument or distinct concrete example.",
          severity: "major",
        });
      }
    }

    let rubricScore = 0;
    if (stats.words >= 5) {
      if (stats.words < 30) {
        rubricScore = 1;
      } else if (stats.words < 60) {
        rubricScore = 2;
      } else if (stats.words < item.min_words || !hasReasoning) {
        rubricScore = 3;
      } else if (stats.words < 130 || !hasExample) {
        rubricScore = 4;
      } else {
        rubricScore = 5;
      }
    }
    if (repeatsClassmate && rubricScore > 3) {
      rubricScore = 3;
    }

    const novelty: "new" | "extends_classmate" | "repeats_classmate" = repeatsClassmate
      ? "repeats_classmate"
      : engagesClassmate
        ? "extends_classmate"
        : "new";

    const strengths: string[] = [];
    if (hasOpinion) strengths.push("States a clear position on the professor's prompt.");
    if (hasReasoning) strengths.push("Supports claims with explicit causal reasoning.");
    if (!repeatsClassmate && stats.words >= item.min_words) {
      strengths.push("Adds an original contribution beyond classmate posts.");
    }

    const priorities: string[] = [];
    if (repeatsClassmate) {
      priorities.push("Introduce a distinct reason not already covered by classmates.");
    }
    if (!hasExample) priorities.push("Include a concrete example to illustrate your main claim.");
    if (stats.words < item.min_words) {
      priorities.push(`Elaborate further to exceed the ${item.min_words}-word guideline.`);
    }
    if (priorities.length === 0) {
      priorities.push("Refine transitions and academic collocations for band-6 precision.");
    }

    const raw: GradeResult = {
      rubric_score: rubricScore,
      estimated_task_band: 1.0,
      confidence: rubricScore === 4 ? "medium" : "high",
      borderline: rubricScore === 4 ? { lower: 4, upper: 5 } : null,
      dimension_scores: {
        task_fulfilment: rubricScore,
        elaboration: stats.words >= 120 ? 5 : stats.words >= 90 ? 4 : 2,
        engagement_with_discussion: engagesClassmate ? 4 : 3,
        new_contribution: repeatsClassmate ? 2 : 5,
        coherence: stats.sentences >= 5 ? 4 : 2,
        sentence_variety: stats.sentences >= 6 ? 4 : 3,
        lexical_sophistication: rubricScore,
        collocation_accuracy: rubricScore,
      },
      task_checklist: [
        {
          requirement: "State a clear opinion answering the professor's question.",
          met: hasOpinion ? "yes" : "no",
          evidence: findEvidenceSnippet(responseText, ["believe", "think", "agree", "opinion"]),
        },
        {
          requirement: "Provide reasoning and a concrete example.",
          met: hasReasoning && hasExample ? "yes" : hasReasoning || hasExample ? "partly" : "no",
          evidence: findEvidenceSnippet(responseText, ["because", "example", "instance", "since"]),
        },
        {
          requirement: "Contribute an idea distinct from classmates.",
          met: repeatsClassmate ? "no" : "yes",
          evidence: repeatsClassmate ? matchedIdea : firstVerbatimSpan(responseText),
        },
      ],
      text_stats: stats,
      contribution_check: {
        opinion: hasOpinion,
        reasoning: hasReasoning,
        example: hasExample,
        novelty,
        evidence: repeatsClassmate
          ? `Overlaps classmate idea: ${matchedIdea}`
          : "Presents distinct supporting reasoning.",
      },
      errors,
      strengths: strengths.slice(0, 3),
      priorities: priorities.slice(0, 3),
      model_answer: this.graderConfig.include_model_answer
        ? "In my view, addressing this issue requires balancing practical constraints with long-term benefits. For instance, structured pilot programs allow institutions to gather concrete evidence before scaling changes."
        : null,
      rater_notes: `Deterministic fake discussion grade: ${stats.words} words, novelty=${novelty}.`,
    };

    const result = postProcessGradeResult(raw, {
      taskType: "academic_discussion",
      responseText,
      scoringConfig: this.scoringConfig,
      includeModelAnswer: this.graderConfig.include_model_answer,
    });

    return {
      result,
      model: this.modelName,
      promptVersion: PROMPT_VERSION,
      latencyMs: 1,
      tokensIn: Math.max(120, stats.words * 2),
      tokensOut: 200,
      rawResponse: JSON.stringify(result),
    };
  }

  async gradeInterviewAnswer(input: InterviewGradeInput): Promise<GradeExecutionResult> {
    if (input.silenceRatio !== undefined && input.silenceRatio > 0.8) {
      const zero = postProcessGradeResult(
        {
          rubric_score: 0,
          estimated_task_band: 1.0,
          confidence: "high",
          borderline: null,
          dimension_scores: {},
          task_checklist: [],
          errors: [],
          strengths: [],
          priorities: ["Retry recording."],
          model_answer: null,
          rater_notes: "No speech detected in recording.",
        },
        {
          taskType: "interview",
          responseText: "",
          scoringConfig: this.scoringConfig,
          durationMs: input.durationMs,
          silenceRatio: input.silenceRatio,
          transcriptOnly: input.transcriptOnly,
        },
      );
      return {
        result: zero,
        model: this.modelName,
        promptVersion: PROMPT_VERSION,
        latencyMs: 0,
        tokensIn: 0,
        tokensOut: 0,
        rawResponse: JSON.stringify(zero),
      };
    }

    const question =
      input.item.questions.find((q) => q.n === input.questionNumber) ?? input.item.questions[0];
    const transcript =
      input.transcript?.trim() ||
      (input.audioBase64
        ? `Well, regarding ${question.function}, I think that is an interesting point because it affects daily routines in practical ways.`
        : "");

    const pauseMatches = transcript.match(/\[pause[^\]]*\]/gi) ?? [];
    const fillerMatches = transcript.match(/\b(um|uh|like|you know)\b/gi) ?? [];
    const stats = countResponseTextStats(transcript.replace(/\[pause[^\]]*\]/gi, " "));
    const wpm =
      input.durationMs > 0 ? Math.round((stats.words / (input.durationMs / 60_000)) * 10) / 10 : 0;

    let rubricScore = 0;
    if (stats.words >= 5) {
      if (stats.words < 20) rubricScore = 1;
      else if (stats.words < 45) rubricScore = 2;
      else if (stats.words < 70 || fillerMatches.length >= 4 || pauseMatches.length >= 2) {
        rubricScore = 3;
      } else if (stats.words < 95 || fillerMatches.length >= 2) {
        rubricScore = 4;
      } else {
        rubricScore = 5;
      }
    }

    const errors: GraderError[] = [];
    if (fillerMatches[0]) {
      errors.push({
        category: "filler_overuse",
        quote: fillerMatches[0],
        problem: "Hesitation filler disrupts spoken fluency.",
        correction: "(pause briefly and continue with a linking phrase)",
        severity: "minor",
      });
    }

    const raw: GradeResult = {
      rubric_score: rubricScore,
      estimated_task_band: 1.0,
      confidence: input.transcriptOnly ? "medium" : "high",
      borderline: rubricScore === 4 ? { lower: 4, upper: 5 } : null,
      dimension_scores: {
        task_fulfilment: rubricScore,
        elaboration: stats.words >= 80 ? 5 : stats.words >= 50 ? 4 : 2,
        coherence: stats.sentences >= 3 ? 4 : 2,
        grammar_accuracy: rubricScore,
        vocabulary_range_precision: rubricScore,
        fluency_pace: wpm >= 110 && fillerMatches.length <= 1 ? 5 : rubricScore,
        pronunciation_intelligibility: input.transcriptOnly ? null : rubricScore,
      },
      task_checklist: [
        {
          requirement: `Directly answer Q${question.n} (${question.function}).`,
          met: stats.words >= 40 ? "yes" : stats.words >= 15 ? "partly" : "no",
          evidence: firstVerbatimSpan(transcript, 100),
        },
      ],
      errors,
      strengths:
        stats.words >= 40
          ? ["Addresses the interview prompt with relevant personal/topical detail."]
          : [],
      priorities:
        stats.words < 75
          ? ["Speak for the full 45 seconds with one specific supporting example."]
          : ["Maintain steady pace and minimise hesitation fillers."],
      model_answer: this.graderConfig.include_model_answer
        ? "I would say this depends heavily on daily habits. For instance, in my own experience, setting clear boundaries makes productivity noticeably higher without adding stress."
        : null,
      delivery: {
        transcript,
        words: stats.words,
        words_per_minute: wpm,
        filler_count: fillerMatches.length,
        long_pauses: pauseMatches.length,
        pronunciation_notes: input.transcriptOnly
          ? ["Graded from transcript only; pronunciation could not be assessed."]
          : ["Simulated pronunciation assessment (fake grader mode)."],
      },
      rater_notes: `Deterministic fake interview grade for Q${question.n}: ${stats.words} words at ${wpm} WPM.`,
    };

    const result = postProcessGradeResult(raw, {
      taskType: "interview",
      responseText: transcript,
      scoringConfig: this.scoringConfig,
      durationMs: input.durationMs,
      silenceRatio: input.silenceRatio,
      transcriptOnly: input.transcriptOnly,
      includeModelAnswer: this.graderConfig.include_model_answer,
    });

    return {
      result,
      model: this.modelName,
      promptVersion: PROMPT_VERSION,
      latencyMs: 1,
      tokensIn: Math.max(80, stats.words * 2),
      tokensOut: 160,
      rawResponse: JSON.stringify(result),
    };
  }

  async explain(input: TutorQuestionInput): Promise<TutorAnswer> {
    const parts: string[] = [`Explanation for ${input.item.id} (${input.item.type}):`];

    if (input.objectiveKey) {
      parts.push(`The official key is "${input.objectiveKey.correctAnswer}".`);
      if (input.objectiveKey.explanation) {
        parts.push(input.objectiveKey.explanation);
      }
    }

    if (input.gradeResult) {
      parts.push(
        `Your score is ${input.gradeResult.rubric_score}/5 (estimated band ${input.gradeResult.estimated_task_band}).`,
        input.gradeResult.rater_notes,
      );
      if (input.gradeResult.priorities[0]) {
        parts.push(`Top priority: ${input.gradeResult.priorities[0]}`);
      }
    }

    const asksKeyError = /\b(wrong key|key is wrong|incorrect key|mistake in the key)\b/i.test(
      input.question,
    );
    if (asksKeyError) {
      parts.push(
        'If you believe the official item key has an error, use "Report item" to log a review note.',
      );
    }

    return {
      answer: parts.join(" "),
      suggestReportItem: asksKeyError,
      model: this.modelName,
      promptVersion: PROMPT_VERSION,
      latencyMs: 1,
      tokensIn: 60,
      tokensOut: 60,
    };
  }
}
