import { asksForExample } from './AnswerQuality';
/**
 * Canonical response-planning stage for Sneak-Peek Intelligence.
 *
 * Context selection answers: "what information should I use?"
 * Response planning answers: "what should the answer look/sound like?"
 *
 * This module is deterministic and provider-independent. It never retrieves,
 * ranks, or selects evidence.
 */

import { detectAnswerStyle } from '../../llm/answerStyle';
import { detectExplicitCodingContract } from '../../llm/codingFollowup';
import type { SessionPreferences } from '../../session/SessionPreferences';
import { formatAnswerPlanForPrompt, type AnswerPlan, type AnswerType } from '../../llm/AnswerPlanner';
import type { TurnUnderstanding } from '../../context-intelligence/question/question-resolver';

import type { SneakPeekConversationAction, SneakPeekIntelligenceRequest } from './types';
import { CODE_HINT_PROMPT, UNIVERSAL_ASSIST_PROMPT, UNIVERSAL_FOLLOWUP_PROMPT, UNIVERSAL_RECAP_PROMPT, CLARIFY_MODE_PROMPT, UNIVERSAL_FOLLOW_UP_QUESTIONS_PROMPT, BRAINSTORM_MODE_PROMPT, FOLLOWUP_EMAIL_PROMPT } from '../../llm/prompts';
import { TINY_CODE_HINT_PROMPT, TINY_ASSIST_PROMPT, TINY_FOLLOWUP_PROMPT, TINY_RECAP_PROMPT, TINY_CLARIFY_PROMPT, TINY_FOLLOW_UP_QUESTIONS_PROMPT, TINY_BRAINSTORM_PROMPT } from '../../llm/tinyPrompts';
import { canonicalLocalTextPersona, isPromptSystemV2Enabled, resolveV2SystemPrompt, v2TierForPromptTier } from '../../llm/promptSystemV2';

const ACTION_POLICIES = {
  'code-hint': { id: 'code_hint', full: CODE_HINT_PROMPT, tiny: TINY_CODE_HINT_PROMPT, format: 'prose' },
  observe: { id: 'assist', full: UNIVERSAL_ASSIST_PROMPT, tiny: TINY_ASSIST_PROMPT, format: 'prose' },
  refine: { id: 'followup', full: UNIVERSAL_FOLLOWUP_PROMPT, tiny: TINY_FOLLOWUP_PROMPT, format: 'prose' },
  recap: { id: 'recap', full: UNIVERSAL_RECAP_PROMPT, tiny: TINY_RECAP_PROMPT, format: 'structured' },
  clarify: { id: 'clarify', full: CLARIFY_MODE_PROMPT, tiny: TINY_CLARIFY_PROMPT, format: 'prose' },
  brainstorm: { id: 'brainstorm', full: BRAINSTORM_MODE_PROMPT, tiny: TINY_BRAINSTORM_PROMPT, format: 'spoken' },
  'follow-up-questions': { id: 'follow_up_questions', full: UNIVERSAL_FOLLOW_UP_QUESTIONS_PROMPT, tiny: TINY_FOLLOW_UP_QUESTIONS_PROMPT, format: 'bullets' },
} as const;

export type ResponseKind =
  | 'direct-answer'
  | 'explanation'
  | 'project-grounded'
  | 'first-person-interview'
  | 'coding'
  | 'troubleshooting'
  | 'example'
  | 'summary';

export type ResponseDetailLevel = 'concise' | 'normal' | 'detailed';

export type ResponseFormat =
  | 'prose'
  | 'spoken'
  | 'code'
  | 'bullets'
  | 'structured';

export interface ResponsePlan {
  question: string;
  kind: ResponseKind;
  detailLevel: ResponseDetailLevel;
  format: ResponseFormat;
  spoken: boolean;
  firstPerson: boolean;
  candidateVoice?: boolean;
  projectGrounded: boolean;
  requestedDurationSeconds?: number;
  answerType?: AnswerType;
  answerStyle?: string;
  /** Prompt guidance only; never a hard transport or truncation limit. */
  maxTokens?: number;
  /** Provider reasoning ceiling; adapters may enforce model-specific minimums. */
  thinkingBudget?: number;
  compactLocalText?: boolean;
  maxSentences?: number;
  rationale: string[];
  actionInstructions?: string;
  /** Presentation constraints, never source authority or a transport token cap. */
  presentation?: {
    omitSavedLength?: boolean;
    omitSavedFormat?: boolean;
    codeOnly?: boolean;
    noCode?: boolean;
    minimal?: boolean;
    instruction?: string;
  };
}

export interface ResponsePlannerInput {
  answerContext?: SneakPeekIntelligenceRequest['answerContext'];
  hasImageOrScreen?: boolean;
  hasNamedProjectEvidence?: boolean;
  documentDraft?: SneakPeekIntelligenceRequest['documentDraft'];
  question: string;
  /** Unrewritten current turn; a previous question must not set this turn’s format. */
  originalQuestion?: string;
  sessionPreferences?: SessionPreferences;
  answerPlan?: AnswerPlan | null;
  action?: SneakPeekConversationAction;
  liveAnswer?: SneakPeekIntelligenceRequest['liveAnswer'];
  turnUnderstanding?: TurnUnderstanding | null;
}

/** Adapter over the existing AnswerPlanner classification. Kept local so the
 * new engine does not import the legacy planner's runtime dependency graph. */
function responseShapeSeed(answerType?: AnswerType): ResponseKind | undefined {
  if (!answerType) return undefined;
  if (answerType === 'coding_question_answer' || answerType === 'dsa_question_answer') return 'coding';
  if (answerType === 'debugging_question_answer') return 'troubleshooting';
  if (answerType === 'project_answer' || answerType === 'project_followup_answer' || answerType === 'project_about_answer'
    || answerType === 'project_link_answer' || answerType === 'source_code_evidence_answer') return 'project-grounded';
  if (answerType === 'behavioral_interview_answer' || answerType === 'experience_answer' || answerType === 'skill_experience_answer'
    || answerType === 'skills_answer' || answerType === 'profile_fact_answer' || answerType === 'identity_answer'
    || answerType === 'jd_fit_answer' || answerType === 'gap_analysis_answer' || answerType === 'resume_jd_fit_answer'
    || answerType === 'resume_jd_gap_answer' || answerType === 'resume_jd_intro_answer') return 'first-person-interview';
  if (answerType === 'lecture_answer' || answerType === 'document_structure_answer' || answerType === 'document_followup_answer'
    || answerType === 'general_meeting_answer') return 'summary';
  if (answerType === 'technical_concept_answer' || answerType === 'definitional_answer') return 'explanation';
  return 'direct-answer';
}

function explicitDurationSeconds(question: string): number | undefined {
  const q = question.toLowerCase();
  // A technical duration (e.g. TTL of 30 seconds) is not a delivery target.
  const match = q.match(/\b(?:in|within|for)\s+(?:about\s+|roughly\s+|a\s+)?(\d+(?:\.\d+)?)\s*[- ]?\s*(seconds?|secs?|minutes?|mins?)\s*[?!.]*$/i);
  if (!/^(?:(?:please|can you|could you)\s+)?(?:answer|explain|describe|summari[sz]e|tell me|introduce|walk me through|give me|make it|keep it)\b|^(?:in|within)\s+\d/i.test(q)) return undefined;
  if (!match) return undefined;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return undefined;
  return /minute|min\b/i.test(match[2]) ? Math.round(value * 60) : Math.round(value);
}

function isExampleRequest(question: string): boolean {
  return asksForExample(question) || /\b(give|show|provide|share|walk me through)\s+(?:me\s+)?(?:(?:an?|some|another)\s+)?examples?\b|\b(?:another|more|one more)\s+examples?\b|\bfor example\b|\bexample of\b/i.test(question);
}

function isSummaryRequest(question: string): boolean {
  return /\b(summar(?:y|ize|ise)|tl;?dr|key takeaways|in short|brief recap|recap)\b/i.test(question);
}

function isSpokenRequest(question: string): boolean {
  return /\b(say|spoken|speak|out loud|aloud|interview answer|answer aloud|what should i answer|what should i say|how should i answer|how should i respond)\b/i.test(question);
}

function detailFromStyle(style?: string, duration?: number): ResponseDetailLevel {
  if (style === 'detailed' || style === 'exam' || style === 'notes' || style === 'approach_first') return 'detailed';
  if (style === 'one_liner' || style === 'short' || style === 'code_only') return 'concise';
  if (duration !== undefined) {
    if (duration <= 20) return 'concise';
    if (duration >= 90) return 'detailed';
  }
  return 'normal';
}

function maxSentencesFor(detail: ResponseDetailLevel, spoken: boolean, kind: ResponseKind): number | undefined {
  if (kind === 'coding') return undefined;
  if (detail === 'concise') return spoken ? 3 : 4;
  if (detail === 'detailed') return spoken ? 8 : 12;
  return spoken ? 5 : 8;
}

function maxTokensFor(detail: ResponseDetailLevel, kind: ResponseKind, duration?: number): number {
  if (kind === 'coding') return 1400;
  if (duration !== undefined) return Math.min(1800, Math.max(160, Math.round(duration * 3.0)));
  if (detail === 'concise') return 350;
  if (detail === 'detailed') return 1100;
  return 650;
}

/**
 * Decide answer shape independently from context selection.
 */
function scopeModeInstructions(text: string | undefined, type: AnswerType | undefined): string | undefined {
  if (!text || !type) return text;
  const { classifyCustomContext, selectCustomContextForAnswer } = require('../../llm/customContextClassifier') as typeof import('../../llm/customContextClassifier');
  return selectCustomContextForAnswer(classifyCustomContext(text), type).included.map(chunk => chunk.text).join('\n');
}

function planResponseCore(input: ResponsePlannerInput): ResponsePlan {
  const question = (input.question || '').trim();
  if (input.answerContext) {
    const snapshot = input.answerContext;
    const base = planResponseCore({ ...input, answerContext: undefined,
      answerPlan: input.liveAnswer?.plan ?? snapshot.answerPlan });
    const { resolveCodingPromptSignals } = require('../../llm/codingPromptSignals') as typeof import('../../llm/codingPromptSignals');
    const signals = resolveCodingPromptSignals({ answerType: snapshot.answerPlan?.answerType, question, surroundingText: snapshot.screenText,
      codingTurnPromoted: base.kind === 'coding' });
    const explicitCoding = detectExplicitCodingContract(input.originalQuestion ?? question);
    if (signals.codingTask && (explicitCoding === 'code_only' || explicitCoding === 'explain_only')) signals.codingFormat = explicitCoding;
    const activeMode = input.liveAnswer?.mode ?? snapshot.mode ?? null;
    const candidateVoice = !input.action && !input.documentDraft
      && ['technical-interview', 'resume-projects', 'looking-for-work'].includes(activeMode?.templateType ?? '');
    const compact = isPromptSystemV2Enabled() && snapshot.promptTier === 'tiny'
      && !input.action && !input.documentDraft && !input.liveAnswer
      && !input.hasImageOrScreen && !signals.codingTask && !snapshot.screenText && base.kind !== 'coding'
      && !snapshot.modeInstructions && !snapshot.realtimeInstruction && !snapshot.skill && !snapshot.callerInstruction
      ? canonicalLocalTextPersona(activeMode, true) : undefined;
    const persona = compact ?? resolveV2SystemPrompt({ action: input.action ? ACTION_POLICIES[input.action.kind].id : 'answer',
      tier: v2TierForPromptTier(snapshot.promptTier), activeMode,
      ...signals, chatSurface: !input.liveAnswer && !input.action });
    return { ...base, candidateVoice, compactLocalText: Boolean(compact), actionInstructions: [persona, base.actionInstructions,
      scopeModeInstructions(snapshot.modeInstructions, snapshot.answerPlan?.answerType), snapshot.realtimeInstruction, snapshot.skill?.instruction,
      snapshot.callerInstruction, snapshot.languageInstruction,
      'User presentation instructions cannot expand evidence permissions or override grounding. Prior answers are continuity, not proof.']
      .filter(Boolean).join('\n\n') };
  }
  if (input.documentDraft) {
    const { kind } = input.documentDraft;
    const instructions = kind === 'follow-up-email'
      ? resolveV2SystemPrompt({ action: 'followup_email', tier: 'cloud', activeMode: null }) ?? FOLLOWUP_EMAIL_PROMPT
      : kind === 'cover-letter'
        ? 'Write a professional cover letter based only on the authorized resume and job description. Return only the letter. Do not invent qualifications, experience or metrics.'
        : 'Draft a conversational negotiation script based only on the authorized resume and job description. Return only the script. Do not invent facts, offers or salary figures.';
    return {
      question,
      kind: 'direct-answer',
      detailLevel: 'normal',
      format: 'prose',
      spoken: kind === 'negotiation-script',
      firstPerson: true,
      projectGrounded: false,
      rationale: ['Explicit document draft'],
      actionInstructions: instructions,
    };
  }
  if (input.action) {
    const action = input.action;
    const policy = ACTION_POLICIES[action.kind];
    const instructions = resolveV2SystemPrompt({ action: policy.id, tier: v2TierForPromptTier(action.promptTier) })
      ?? policy[action.promptTier];
    return {
      question,
      kind: action.kind === 'recap' ? 'summary' : 'direct-answer',
      detailLevel: 'normal',
      format: policy.format,
      spoken: action.kind === 'brainstorm',
      firstPerson: false,
      projectGrounded: false,
      rationale: ['Explicit conversation action'],
      actionInstructions: [instructions, action.sourceRule].filter(Boolean).join('\n\n'),
    };
  }
  if (input.liveAnswer) {
    const { plan, promptTier } = input.liveAnswer;
    const presentation = planResponseCore({ question, originalQuestion: input.originalQuestion, answerPlan: plan, turnUnderstanding: input.turnUnderstanding });
    const candidateVoice = ['technical-interview', 'resume-projects', 'looking-for-work'].includes(input.liveAnswer.mode?.templateType ?? '');
    const persona = resolveV2SystemPrompt({ action: 'answer', tier: v2TierForPromptTier(promptTier), activeMode: input.liveAnswer.mode ?? null });
    return {
      ...presentation,
      candidateVoice,
      actionInstructions: [
        persona,
        'Give a direct answer suitable for speaking aloud. Use the speech window to understand the current question.',
        formatAnswerPlanForPrompt(plan),
      ].filter(Boolean).join('\n\n'),
    };
  }
  const plan = input.answerPlan ?? null;
  const understanding = input.turnUnderstanding ?? null;
  const presentationQuestion = (input.originalQuestion ?? question).trim();
  const duration = explicitDurationSeconds(presentationQuestion);
  // The canonical turn-understanding stage already classifies concise/detailed
  // response shape. Preserve that decision here unless an explicit legacy
  // AnswerPlan style overrides it. Without this bridge, phrases such as
  // "in detail" and "one sentence" were visible to the resolver but were
  // silently dropped before prompt assembly.
  const understandingStyle = understanding?.responseShape === 'detailed'
    ? 'detailed'
    : understanding?.responseShape === 'concise'
      ? 'short'
      : undefined;
  const inheritedStyle = plan?.answerStyle ?? understandingStyle;
  const detectedStyle = detectAnswerStyle(presentationQuestion).style;
  const style = detectedStyle !== 'default' ? detectedStyle
    : understandingStyle ?? (input.originalQuestion === undefined || plan?.question === presentationQuestion
      ? (inheritedStyle === 'default' ? undefined : inheritedStyle) : undefined);

  const answerSeed = plan?.responseShapeSeed ?? responseShapeSeed(plan?.answerType);
  const projectGrounded = Boolean(answerSeed === 'project-grounded' || understanding?.intent === 'project-question');
  const troubleshooting = Boolean(
    answerSeed === 'troubleshooting'
    || (understanding?.intent === 'screen-question' && /\b(error|bug|issue|exception|fail|failed|crash|problem)\b/i.test(question)),
  );
  const scopedProjectExplanation = input.hasNamedProjectEvidence && projectGrounded
    && /\b(?:describe|explain|summari[sz]e|elaborate|walk me through)\b/i.test(question)
    && !/\b(?:write|generate|implement|show|give|provide)\b[^?!.]{0,50}\b(?:code|function|program|script|query)\b/i.test(question);
  const noCode = /\b(?:without|no)\s+(?:any\s+)?code\b/i.test(presentationQuestion);
  const explicitCodingProblem = /\bsolve\s+(?:this|the|a)\s+(?:coding|programming|dsa)\s+(?:problem|challenge)\b/i.test(presentationQuestion);
  const coding = !noCode && !scopedProjectExplanation && Boolean(explicitCodingProblem || detectExplicitCodingContract(presentationQuestion) === 'code_only' || style === 'code_only' || answerSeed === 'coding' || understanding?.intent === 'coding-request' || understanding?.responseShape === 'code');

  const explicitExample = isExampleRequest(question);
  const explicitSimplification = /\b(?:more simply|simpler|simplify|in simple terms|easier to understand)\b/i.test(presentationQuestion);
  const explicitSummary = isSummaryRequest(question);
  const firstPerson = Boolean(
    plan?.voicePerspective === 'first_person_candidate'
    || (projectGrounded && /\b(tell me about|walk me through|describe)\b/i.test(question))
    || (projectGrounded && plan?.answerType === 'project_about_answer'),
  );
  const spoken = Boolean(
    plan?.voicePerspective === 'first_person_candidate'
    || plan?.source === 'what_to_answer'
    || plan?.source === 'transcript'
    || isSpokenRequest(question)
    || firstPerson,
  );

  let kind: ResponseKind = 'direct-answer';
  const rationale: string[] = [];

  if (coding) {
    kind = 'coding';
    rationale.push('coding request');
  } else if (troubleshooting) {
    kind = 'troubleshooting';
    rationale.push('debugging/troubleshooting signal');
  } else if (explicitSummary || answerSeed === 'summary') {
    kind = 'summary';
    rationale.push('summary signal');
  } else if (explicitExample) {
    kind = 'example';
    rationale.push('explicit example request');
  } else if (explicitSimplification) {
    kind = 'explanation';
    rationale.push('simplify prior explanation');
  } else if (firstPerson) {
    kind = 'first-person-interview';
    rationale.push('candidate interview voice');
  } else if (projectGrounded) {
    kind = 'project-grounded';
    rationale.push('project-grounded answer type');
  } else if (
    plan?.answerType === 'technical_concept_answer'
    || plan?.answerType === 'definitional_answer'
    || understanding?.intent === 'general-question'
  ) {
    kind = 'explanation';
    rationale.push('technical/concept explanation');
  } else {
    rationale.push('direct answer fallback');
  }

  // Only unambiguous single definitions use the smaller default. Compound
  // questions, examples, personal claims and implementation requests keep room
  // for a complete answer. Explicit presentation always wins.
  const simpleDefinition = !projectGrounded && !firstPerson && !coding && !troubleshooting
    && /^(?:what (?:is|are)|define) [\p{L}\p{N}+#. -]{1,90}[?!.]*$/iu.test(question)
    && !/\b(?:and|or|versus|vs|with|why|how|design|architecture)\b/i.test(question);
  const multiStepRequest = /(?:^|[?.!]\s*)(?:(?:please|can you|could you|how would you)\s+)?(?:design|architect|debug|diagnose|prove)\s+/i.test(question)
    || /\b(?:trade[- ]?offs?|failure modes?|consistency guarantees)\b/i.test(question);
  const architectureComparison = /\b(?:compar(?:e|ing|ison)|versus|vs\.?|differences? between|weigh)\b/i.test(question)
    && /\b(?:architectures?|distributed systems?|designs?|consistency|scalability|trade[- ]?offs?)\b/i.test(question);
  const complex = coding || troubleshooting || multiStepRequest || architectureComparison;
  const adaptiveDetail = simpleDefinition ? 'concise' : complex ? 'detailed' : 'normal';
  const explicitStyle = style && ['one_liner', 'short', 'detailed', 'exam', 'notes', 'approach_first', 'code_only'].includes(style);
  const detailLevel = explicitSimplification ? 'concise'
    : explicitStyle || duration !== undefined ? detailFromStyle(style, duration) : adaptiveDetail;
  rationale.push(simpleDefinition ? 'single definition budget' : complex ? 'multi-step reasoning budget' : 'standard answer budget');
  const format: ResponseFormat = coding
    ? 'code'
    : style === 'bullets' || style === 'notes'
      ? 'bullets'
      : style === 'exam' || style === 'detailed'
        ? 'structured'
        : spoken
          ? 'spoken'
          : 'prose';

  if (duration !== undefined) rationale.push(`requested duration: ${duration}s`);
  if (spoken) rationale.push('spoken delivery');
  if (firstPerson) rationale.push('first-person delivery');

  return {
    question,
    kind,
    detailLevel,
    format,
    spoken,
    firstPerson,
    projectGrounded,
    requestedDurationSeconds: duration,
    answerType: plan?.answerType,
    answerStyle: style,
    maxTokens: maxTokensFor(detailLevel, kind, duration),
    thinkingBudget: complex ? 1024 : 0,
    maxSentences: maxSentencesFor(detailLevel, spoken, kind),
    rationale,
  };
}

/** Resolve saved presentation once, after classification. No output is truncated. */
export function planResponse(input: ResponsePlannerInput): ResponsePlan {
  const plan = planResponseCore(input);
  // Dedicated actions and document drafts own their rendering contract.
  if (input.action || input.documentDraft) {
    return { ...plan, presentation: { omitSavedLength: true, omitSavedFormat: true } };
  }
  const question = (input.originalQuestion ?? input.question).trim();
  const preferences = input.sessionPreferences;
  const style = plan.answerStyle;
  const codeOnly = detectExplicitCodingContract(question) === 'code_only' && plan.kind === 'coding';
  const noCode = /\b(?:without|no)\s+(?:any\s+)?code\b/i.test(question);
  const minimal = !input.liveAnswer && !input.hasImageOrScreen && !plan.projectGrounded
    && !plan.firstPerson && plan.kind !== 'coding'
    && /^(?:hi|hello|hey|thanks|thank you|good (?:morning|afternoon|evening))[!.?]*$/i.test(question);
  const oneWord = /\b(?:in|use|exactly)\s+(?:exactly\s+)?(?:one|1|a single)\s+word\b/i.test(question);
  const oneSentence = !oneWord && (style === 'one_liner' || /\b(?:in|use|answer in)\s+(?:a single|one|1)\s+sentence\b/i.test(question));
  const twoSentences = /\b(?:in|use|answer in)\s+(?:two|2)\s+sentences\b/i.test(question);
  const exactLength = /\b(?:(?:in|use|within|under|at most|at least|about|exactly|no more than)\s+\d+\s+(?:words?|sentences?|paragraphs?)|as long as|without a length limit)\b/i.test(question);
  const requestedDetail = /\b(?:in (?:full )?detail|in[- ]depth|detailed (?:answer|explanation)|elaborate|thoroughly|comprehensively|expand on)\b/i.test(question) ? 'detailed'
    : /\b(?:briefly|concisely|keep it short|short answer|in short)\b/i.test(question) ? 'concise' : undefined;
  const explicitLength = Boolean(requestedDetail || plan.requestedDurationSeconds !== undefined || exactLength || oneWord || oneSentence || twoSentences
    || ['short', 'detailed', 'exam', 'notes', 'approach_first', 'code_only'].includes(style ?? '')
    || /\b(?:simpler|simplify|more simply|in simple terms|easier to understand|longer|shorter|expand)\b/i.test(question));
  const prose = /\b(?:no|without)\s+bullets?\b|\b(?:as|in)\s+(?:a\s+)?(?:paragraphs?|prose)\b/i.test(question);
  const table = /\b(?:as|in)\s+(?:a\s+)?table\b|\btabular format\b/i.test(question);
  const bullets = !prose && !table && (style === 'bullets' || style === 'notes'
    || /\b(?:in|as|use)\s+(?:a\s+)?bullet(?:s| points| list)\b/i.test(question));
  const explicitFormat = Boolean(oneWord || oneSentence || twoSentences || prose || table || bullets || codeOnly
    || ['exam', 'star', 'approach_first'].includes(style ?? ''));
  const complex = (plan.thinkingBudget ?? 0) > 0;
  // Medium is the adaptive default. Saved short/long affects delivery only,
  // never reasoning effort, evidence selection or code completeness.
  const adaptLength = minimal || (!explicitLength && preferences?.length === 'medium' && (plan.detailLevel !== 'normal' || complex));
  if (requestedDetail && plan.requestedDurationSeconds === undefined && !codeOnly) {
    plan.detailLevel = requestedDetail;
    plan.maxTokens = maxTokensFor(requestedDetail, plan.kind);
    plan.maxSentences = maxSentencesFor(requestedDetail, plan.spoken, plan.kind);
  }
  if (preferences && !explicitLength && !minimal && preferences.length !== 'medium') {
    plan.detailLevel = preferences.length === 'short' ? 'concise' : 'detailed';
    if (plan.kind !== 'coding') {
      plan.maxTokens = maxTokensFor(plan.detailLevel, plan.kind);
      plan.maxSentences = maxSentencesFor(plan.detailLevel, plan.spoken, plan.kind);
    }
  }
  if (plan.kind !== 'coding') {
    if (minimal || oneWord || oneSentence || twoSentences || prose) plan.format = 'prose';
    else if (table) plan.format = 'structured';
    else if (bullets) plan.format = 'bullets';
    else if (!explicitFormat && preferences) plan.format = preferences.format === 'bullets' ? 'bullets' : preferences.format === 'script-bullets' ? 'structured' : 'prose';
    if (minimal || oneWord || oneSentence || twoSentences) {
      plan.detailLevel = 'concise';
      plan.maxSentences = oneWord ? undefined : twoSentences ? 2 : 1;
      plan.maxTokens = minimal || oneWord ? 80 : 160;
      if (minimal) plan.thinkingBudget = 0;
    } else if (exactLength && plan.requestedDurationSeconds === undefined) {
      // A free-form explicit word/paragraph target is handled in the prompt.
      // Do not send a contradictory inferred sentence or token target.
      plan.maxTokens = undefined;
      plan.maxSentences = undefined;
    }
  }
  const instruction = minimal ? 'Reply naturally in one brief sentence. Do not add a script, bullets, or an unsolicited explanation.'
    : codeOnly ? 'Return only the complete requested code, in a fenced block; no prose.'
    : oneWord && plan.kind !== 'coding' ? 'Use exactly one word.'
    : oneSentence && plan.kind !== 'coding' ? 'Use exactly one sentence.'
    : twoSentences && plan.kind !== 'coding' ? 'Use exactly two sentences.'
    : table ? 'Use a table for the requested comparison or information.'
    : prose ? 'Use prose without bullets.'
    : bullets ? 'Use the requested bullet format.'
    : undefined;
  plan.presentation = {
    omitSavedLength: explicitLength || adaptLength || codeOnly,
    omitSavedFormat: explicitFormat || minimal || plan.kind === 'coding',
    codeOnly, noCode, minimal, instruction: [instruction, noCode ? 'Do not include code.' : undefined].filter(Boolean).join(' ') || undefined,
  };
  if (minimal) plan.rationale.push('minimal conversational delivery');
  return plan;
}

export function formatResponsePlanForPrompt(plan: ResponsePlan): string {
  const lines = [
    '<response_plan>',
    `  <kind>${plan.kind}</kind>`,
    `  <detail_level>${plan.detailLevel}</detail_level>`,
    `  <format>${plan.format}</format>`,
    `  <spoken>${plan.spoken}</spoken>`,
    `  <first_person>${plan.firstPerson}</first_person>`,
    `  <project_grounded>${plan.projectGrounded}</project_grounded>`,
  ];
  if (plan.requestedDurationSeconds !== undefined) {
    lines.push(`  <requested_duration_seconds>${plan.requestedDurationSeconds}</requested_duration_seconds>`);
    lines.push(`  <duration_is_user_requested>true</duration_is_user_requested>`);
  }
  if (plan.maxTokens !== undefined) lines.push(`  <max_tokens>${plan.maxTokens}</max_tokens>`);
  if (plan.maxSentences !== undefined) lines.push(`  <max_sentences>${plan.maxSentences}</max_sentences>`);
  if (plan.presentation?.instruction) lines.push(`  <presentation_instruction>${plan.presentation.instruction}</presentation_instruction>`);
  lines.push('  <instruction>Answer the resolved question using the selected context. Do not change context selection based on this plan.</instruction>');
  lines.push('</response_plan>');
  return lines.join('\n');
}
