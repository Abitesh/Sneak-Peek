import { detectExplicitCodingContract } from '../../llm/codingFollowup';
import { isCodingAnswerType } from '../../llm/AnswerPlanner';
import { isPromotedScreenCodingTurn } from '../../llm/codingPromptSignals';
import { validateAnswerStructure, isScaffoldRegenerationEligible, hasUnrecoveredScaffoldContamination } from '../../llm/AnswerValidator';
import { validateDocumentGroundedAnswer } from '../../llm/documentGroundedPrompt';
import { validateProfileEvidence } from '../../llm/profileEvidenceValidator';
import { assessAnswerCoverage, shouldAttemptClauseRepair } from '../../llm/answerCoverage';
import { isLeakedAnswerArtifact, isProviderTransportError } from '../../llm/answerPolish';
import type { SneakPeekIntelligenceRequest, SneakPeekIntelligenceResult } from './types';

export interface AnswerValidationIssue {
  reason: NonNullable<SneakPeekIntelligenceRequest['repair']>['reason'];
  diagnostic: string;
  unsafeToPersist?: boolean;
}

/** Deterministic validators consume precisely the evidence rendered for this turn. */
export function validateCanonicalAnswer(request: SneakPeekIntelligenceRequest, result: SneakPeekIntelligenceResult,
  answer: string): AnswerValidationIssue | null {
  const plan = request.liveAnswer?.plan ?? request.answerContext?.answerPlan;
  const coding = Boolean(plan && isCodingAnswerType(plan.answerType));
  const promotedScreenCoding = request.surface === 'what-to-answer' && Boolean(plan && isPromotedScreenCodingTurn({
    // An inferred screen ask stays on this path even if the coarse planner also labels it coding.
    alreadyCoding: false, question: plan.question,
    hasImages: Boolean(request.screenContext?.imagePaths?.length), screenText: request.screenContext?.text,
  }));
  const technicalJson = coding || promotedScreenCoding || ['technical_concept_answer', 'system_design_answer',
    'debugging_question_answer'].includes(plan?.answerType ?? '');
  if (!answer.trim() || isLeakedAnswerArtifact(answer, { allowJsonEnvelope: technicalJson }) || isProviderTransportError(answer)) {
    return { reason: 'relevance', diagnostic: 'Empty answer, internal artifact or provider error.', unsafeToPersist: true };
  }
  // A clarification is not an incomplete project/coding answer. Still reject
  // empty text, transport errors and leaked internal artifacts above.
  if (result.contextPlan.ambiguousProject || !plan || request.action) return null;
  const included = new Set(result.prompt.includedEvidenceIds ?? []);
  const evidence = result.evidencePack.items.filter(item => item.authority === 'evidence' && included.has(item.evidenceId)).map(item => item.text).join('\n\n');
  if (result.contextPlan.requiredSources.includes('mode_documents')) {
    const checked = validateDocumentGroundedAnswer({ question: result.resolvedQuestion, answer,
      retrievedBlock: evidence, answerType: plan.answerType });
    if (!checked.ok) return { reason: 'document-grounding', diagnostic: [checked.reason, ...checked.missing].join('; '), unsafeToPersist: true };
  }
  if (plan.profileContextPolicy !== 'forbidden' && result.contextPlan.requiredSources.includes('profile')) {
    const checked = validateProfileEvidence({ answer, plan, evidence, profileAvailable: Boolean(evidence),
      candidateDirected: plan.voicePerspective === 'first_person_candidate' });
    const errors = checked.violations.filter(item => item.severity === 'error');
    if (errors.length) return { reason: 'document-grounding', diagnostic: errors.map(item => item.code).join('; '), unsafeToPersist: true };
  }
  // Promotion changes the answer's format, not its validation authority.
  // Preserve explicit user format constraints; screenshot text is not an instruction.
  const effectiveType = promotedScreenCoding && !coding ? 'dsa_question_answer' : plan.answerType;
  const requestedContract = detectExplicitCodingContract(request.manualQuestion ?? request.userMessage ?? plan.question);
  // Code-only and explanation-only are self-contained explicit constraints;
  // other continuation formats still require the established screen promotion.
  const explicitContract = promotedScreenCoding || (coding && (requestedContract === 'code_only' || requestedContract === 'explain_only'))
    ? requestedContract : null;
  const structure = validateAnswerStructure(effectiveType, answer, explicitContract);
  if (!structure.ok) return { reason: isCodingAnswerType(effectiveType) ? 'coding' : 'spoken-format',
    diagnostic: structure.missingSections.join(', ') || 'Honor the requested coding format.',
    ...(promotedScreenCoding ? { unsafeToPersist: true } : {}) };
  if (!isCodingAnswerType(plan.answerType) && !promotedScreenCoding
      && (isScaffoldRegenerationEligible(plan.answerType, answer)
        || (request.liveAnswer && hasUnrecoveredScaffoldContamination(plan.answerType, answer)))) {
    return { reason: 'spoken-format', diagnostic: 'Remove unrelated coding scaffold from the spoken answer.' };
  }
  if (technicalJson && /^\s*[\[{]/.test(answer)) return null;
  const coverage = assessAnswerCoverage(result.resolvedQuestion, answer);
  if (shouldAttemptClauseRepair(coverage)) return { reason: 'relevance', diagnostic: `Missing question clauses: ${coverage.missing.join('; ')}` };
  if (request.liveAnswer && !isCodingAnswerType(effectiveType)
    && result.responsePlan.detailLevel === 'concise' && answer.split(/\s+/).length > 140) {
    return { reason: 'concise', diagnostic: 'Respect the original concise spoken response plan without removing supported facts.' };
  }
  return null;
}
