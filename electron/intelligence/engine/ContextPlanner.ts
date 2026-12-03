import { planPublicResearch } from './PublicResearchRequest';
import { isProjectFollowupQuestion, questionNamesResolvedProject } from './ProjectFileScope';
import { isProjectOnlyProfileRequest, resolveExplicitSourceRequests } from '../context-os/explicitSourceSwitch';
import { resolveTurnSourceDecision } from '../../llm/turnSourceDecision';
import { planResolvedTurn } from '../../context-intelligence/orchestration/orchestrator';
import { resolveModeIdOrWarn, resolveModePolicy } from '../../context-intelligence/policies/mode-policy-registry';
import type { SneakPeekIntelligenceRequest } from './types';
import type { TurnUnderstanding } from '../../context-intelligence/question/question-resolver';
import { isBroadCandidateProjectsQuestion } from '../../context-intelligence/question/ProjectOverviewIntent';
import type { ContextAvailability, ContextPlan, ContextRequirement, ContextSource, ContextSourceDecision } from './ContextTypes';

const SOURCES: ContextSource[] = [
  'recent_conversation',
  'longer_conversation',
  'meeting_transcript',
  'personal_knowledge',
  'project_knowledge',
  'my_files',
  'mode_documents',
  'rag',
  'screen',
  'profile',
  'structured_knowledge',
];

const PRIVATE_SOURCES = new Set<ContextSource>([
  'personal_knowledge',
  'project_knowledge',
  'my_files',
  'mode_documents',
  'profile',
  'structured_knowledge',
]);

export interface ContextPlannerInput {
  request: SneakPeekIntelligenceRequest;
  understanding: TurnUnderstanding;
  availability?: Partial<ContextAvailability>;
}

function available(request: SneakPeekIntelligenceRequest, source: ContextSource, a: Partial<ContextAvailability>): boolean {
  switch (source) {
    case 'recent_conversation':
      return Boolean(request.contextPermissions.conversation && (a.recentConversation ?? true));
    case 'longer_conversation':
      return Boolean(request.contextPermissions.conversation && (a.longerConversation ?? false));
    case 'meeting_transcript':
      return Boolean(request.contextPermissions.transcript && (a.meetingTranscript ?? request.transcriptContext?.source === 'meeting'));
    case 'personal_knowledge':
      return Boolean(request.contextPermissions.memory && (a.personalKnowledge ?? false));
    case 'project_knowledge':
      return Boolean(request.contextPermissions.project && (a.projectKnowledge ?? true));
    case 'my_files':
      return Boolean(request.contextPermissions.files && (a.myFiles ?? false));
    case 'mode_documents':
      return Boolean(request.contextPermissions.mode && request.activeContext?.modeId && (a.modeDocuments ?? true));
    case 'rag':
      return Boolean(a.rag ?? true);
    case 'screen':
      return Boolean(request.contextPermissions.screen && request.screenContext && (a.screen ?? true));
    case 'profile':
      return Boolean(request.contextPermissions.profile && (a.profile ?? Boolean(request.activeContext?.profileId)));
    case 'structured_knowledge':
      return Boolean(request.contextPermissions.memory && (a.structuredKnowledge ?? false));
    case 'web_research': return false; // only the isolated explicit plan may grant research
    case 'none':
      return true;
  }
}

function permissionAllows(request: SneakPeekIntelligenceRequest, source: ContextSource): boolean {
  switch (source) {
    case 'recent_conversation':
    case 'longer_conversation':
      return request.contextPermissions.conversation;
    case 'meeting_transcript':
      return request.contextPermissions.transcript;
    case 'personal_knowledge':
    case 'structured_knowledge':
      return request.contextPermissions.memory;
    case 'project_knowledge':
      return request.contextPermissions.project;
    case 'my_files':
      return request.contextPermissions.files;
    case 'mode_documents':
      return request.contextPermissions.mode;
    case 'screen':
      return request.contextPermissions.screen;
    case 'profile':
      return request.contextPermissions.profile;
    case 'rag':
      return true;
    case 'web_research': return false; // only the isolated explicit plan may grant research
    case 'none':
      return true;
  }
}

function sourceReason(source: ContextSource, requirement: ContextRequirement, understanding: TurnUnderstanding): string {
  if (requirement === 'forbidden') {
    return 'Private or unrelated context is blocked for this turn';
  }
  if (requirement === 'required') {
    switch (source) {
      case 'recent_conversation': return understanding.followUp ? 'The turn refers to previous conversation context' : 'Recent conversation is needed to preserve answer continuity';
      case 'project_knowledge': return 'The question asks about the user\'s project or implementation';
      case 'personal_knowledge': return 'The question asks for user-specific knowledge or experience';
      case 'profile': return 'The question asks about the user/profile';
      case 'meeting_transcript': return 'The question depends on meeting/interview speech';
      case 'my_files': return 'The question explicitly depends on attached/user files';
      case 'mode_documents': return 'The active mode documents are the relevant source';
      case 'rag': return 'Retrieval is required to locate the authoritative supporting evidence';
      case 'screen': return 'The answer depends on the current screen/screenshot';
      case 'longer_conversation': return 'The immediate window is insufficient; broader conversation is required';
      case 'structured_knowledge': return 'Structured user knowledge is required for the answer';
      default: return 'Required by the turn understanding';
    }
  }
  if (requirement === 'optional') return 'Useful only if downstream evidence is needed';
  return 'Not necessary for the understood turn';
}

/**
 * Canonical context planner.
 *
 * This is deliberately deterministic and fail-closed for private sources:
 * a general question starts with private context forbidden, and a source is
 * opened only when the turn understanding explicitly requires that category.
 */
export function planContext(input: ContextPlannerInput): ContextPlan {
  const { request, understanding } = input;
  if (request.publicResearchQuery !== undefined) return planPublicResearch(request, SOURCES);
  if (request.repair) return request.repair.contextPlan;
  const a = input.availability ?? {};
  const required = new Set<ContextSource>();
  const optional = new Set<ContextSource>();
  const forbidden = new Set<ContextSource>();
  const rationale: string[] = [];

  // Start fail-closed. A general question must never inherit private sources
  // merely because the renderer says those sources are permitted.
  for (const source of PRIVATE_SOURCES) forbidden.add(source);

  const require = (source: ContextSource) => {
    forbidden.delete(source);
    optional.delete(source);
    required.add(source);
  };
  const maybe = (source: ContextSource) => {
    if (!required.has(source) && !forbidden.has(source)) optional.add(source);
  };

  const personalPrompt = /^(?:tell me about yourself|tell me about me|introduce yourself|introduce me)\b/i.test(understanding.question.trim());
  const conversationRecall = /\b(?:what did i say earlier|what did i say before|what did you say earlier|what did you say before|what did i mention earlier|what did i mention before|earlier conversation|previous conversation)\b/i.test(understanding.question);
  const meetingSurface = request.surface === 'meeting-overlay' || request.transcriptContext?.source === 'meeting';
  const meetingReference = /\b(?:in the meeting|during the meeting|on the call|interview|interviewer|they|he|she|we|said|mentioned|discussed|decided|agreed|asked|told|according to)\b/i.test(understanding.question);
  const meetingScopedTurn = Boolean(
    meetingSurface
    && request.contextPermissions.transcript
    && request.transcriptContext?.source === 'meeting'
    && (meetingReference || understanding.followUp || understanding.requiresMeetingContext),
  );

  const originalQuestion = request.manualQuestion ?? request.userMessage ?? understanding.question;
  let projectFallbackSelected = false;
  // Portfolio questions may cite the candidate's explicitly tagged project PDFs,
  // plus only the resume files whose IDs were authorized by the IPC inventory.
  // Named/singular project questions retain their stricter exact-ID boundary.
  // Broad portfolio questions can use either current project-tagged files or
  // an explicitly allowed resume, including when the user uploaded *only*
  // a resume. Neither inventory alone authorizes unrelated My Files.
  const broadPortfolio = isBroadCandidateProjectsQuestion(understanding.question);
  const authorizedPortfolioResume = request.contextPermissions.files
    && (request.activeContext?.resumeSourceIds?.length ?? 0) > 0;
  const useActivePortfolioResume = broadPortfolio && !authorizedPortfolioResume
    && request.contextPermissions.profile && request.activeContext?.hasResume === true;
  if (request.imageAnalysis) {
    if (request.contextPermissions.screen && request.screenContext?.imagePaths?.length) require('screen');
    if (request.contextPermissions.conversation && request.imageConversationSnapshot?.trim()) require('recent_conversation');
    rationale.push('Explicit image analysis uses the attached pixels and supplied conversation continuity.');
  } else if (request.documentDraft) {
    if (request.documentDraft.kind === 'follow-up-email') {
      if (request.contextPermissions.transcript) require('meeting_transcript');
    } else if (request.contextPermissions.profile) {
      require('profile');
    }
    rationale.push('Drafting uses only the inputs selected for the requested document.');
  } else if (request.action) {
    // An action can read only the supplied, authorized conversation material.
    // Words in a refinement request must not expand its source permissions.
    if (request.contextPermissions.conversation
      && (request.action.sessionSnapshot?.trim() || request.action.previousAnswer?.trim())) {
      require('recent_conversation');
    }
    if ((request.action.kind === 'code-hint' || request.action.kind === 'brainstorm')
      && request.contextPermissions.screen && (request.screenContext?.imagePaths?.length || request.screenContext?.text?.trim())) {
      require('screen');
    }
    rationale.push('Conversation action uses only its authorized inputs.');
  } else if (request.liveAnswer && !request.answerContext) {
    if (request.contextPermissions.transcript && request.transcriptContext?.text.trim()) {
      require('meeting_transcript');
    }
    rationale.push('Live answer uses only the authorized speech window.');
  } else if (broadPortfolio && (request.contextPermissions.project || authorizedPortfolioResume || useActivePortfolioResume)) {
    require('recent_conversation');
    if (request.contextPermissions.project) require('project_knowledge');
    if (authorizedPortfolioResume) require('my_files');
    if (useActivePortfolioResume) require('profile');
    require('rag');
    rationale.push('Portfolio overview uses project-tagged documents and/or explicitly authorized résumé file IDs.');
  } else switch (personalPrompt ? 'personal-question' : conversationRecall ? 'follow-up' : meetingScopedTurn ? 'meeting-question' : (request.activeContext?.profileProjectName || request.activeContext?.projectName && request.activeContext?.projectSourceIds?.length) && (Boolean(request.activeContext?.projectName && questionNamesResolvedProject(originalQuestion, request.activeContext.projectName)) || isProjectFollowupQuestion(originalQuestion)) ? 'project-question' : understanding.intent) {
    case 'project-question':
      require('recent_conversation');
      if (request.contextPermissions.project) {
        require('project_knowledge');
        require('rag');
        rationale.push('Project/implementation intent uses the available project-file source as authoritative evidence.');
      } else if (request.contextPermissions.profile || request.contextPermissions.memory) {
        projectFallbackSelected = true;
        // The renderer sets project permission from actual project-file
        // availability. If no such source exists, do not select an impossible
        // project capability and then forbid the résumé/profile that may contain
        // the only candidate-owned description of the project.
        if (request.contextPermissions.memory) require('personal_knowledge');
        if (request.contextPermissions.profile) require('profile');
        rationale.push('No project-file source is available; fall back to candidate profile/personal knowledge for project recall.');
      } else {
        // Preserve fail-closed semantics when no candidate-owned source is
        // available. Do not silently substitute unrelated general knowledge.
        require('project_knowledge');
        require('rag');
        rationale.push('Project evidence is required but no candidate-owned fallback source is available.');
      }
      break;
    case 'system-design':
      require('recent_conversation');
      require('project_knowledge');
      require('rag');
      rationale.push('System-design intent keeps the existing project-specific evidence boundary.');
      break;
    case 'personal-question':
      require('recent_conversation');
      require('personal_knowledge');
      require('profile');
      rationale.push('Personal intent requires user-specific profile/knowledge.');
      break;
    case 'document-question':
      require('my_files');
      require('rag');
      // If a mode document is the explicit active source, allow it as the
      // canonical document layer too; otherwise it stays blocked.
      if (request.activeContext?.modeId) maybe('mode_documents');
      rationale.push('Document intent requires the relevant user/mode document and retrieval evidence.');
      break;
    case 'meeting-question':
      require('meeting_transcript');
      maybe('recent_conversation');
      rationale.push('Meeting intent requires transcript evidence.');
      break;
    case 'screen-question':
      require('screen');
      maybe('recent_conversation');
      rationale.push('Screen intent requires the captured screen/screenshot context.');
      break;
    case 'follow-up':
    case 'refinement':
      require('recent_conversation');
      // A follow-up may need the previous turn's source category, but this
      // planner does not guess at unrelated private stores. Change 7 can
      // propagate the prior ContextPlan explicitly.
      rationale.push('Follow-up/refinement requires recent conversation continuity.');
      break;
    case 'clarification':
      maybe('recent_conversation');
      rationale.push('Clarification can usually be answered from the current turn and immediate context.');
      break;
    case 'coding-request':
      // Code is not automatically project-specific. The Change 5 understanding
      // stage must classify project references before private project context is opened.
      rationale.push('Coding intent alone does not authorize project or private-file retrieval.');
      break;
    case 'general-question':
    case 'conversational-response':
    case 'ambiguous':
      rationale.push('No user-specific context is necessary from the current turn understanding.');
      break;
    default:
      rationale.push('No additional private context was justified by the current turn understanding.');
      break;
  }

  if (!request.action && (!request.liveAnswer || request.answerContext) && !request.documentDraft && !request.imageAnalysis) {
    // An explicit follow-up can have authorized request-local continuity
    // before the session store has an indexed question/answer antecedent.
    if (request.surface === 'follow-up' && understanding.followUp
      && request.contextPermissions.conversation && request.sessionSnapshot?.trim()
      && ['general-question', 'follow-up', 'conversational-response', 'ambiguous'].includes(understanding.intent)) {
      require('recent_conversation');
      rationale.push('Explicit follow-up uses the supplied conversation as uncitable continuity.');
    }
    // A phone history snapshot may include prior assistant answers with private
    // source lineage. Only include it as conversation (never cited evidence),
    // and do not let old project/profile claims override this turn's exact sources.
    if (request.surface === 'phone-mirror'
      && request.contextPermissions.conversation
      && request.sessionSnapshot?.trim()
      && !required.has('project_knowledge')
      && !required.has('personal_knowledge')
      && !required.has('profile')
      && !required.has('my_files')
      && !required.has('mode_documents')) require('recent_conversation');
    // Explicit screen/document/meeting signals can override a coarse intent only
    // when the corresponding source is actually present and permitted.
    if (understanding.requiresScreenContext && request.screenContext) require('screen');
    if (understanding.requiresMeetingContext && request.transcriptContext) require('meeting_transcript');
    if (understanding.requiresDocumentContext) require('my_files');
    if (understanding.requiresProjectContext && !projectFallbackSelected) {
      require('project_knowledge');
      require('rag');
    }
    if (understanding.requiresPersonalContext) {
      require('personal_knowledge');
      require('profile');
    }

    // Project-specific facts are authoritative for a project turn. Profile and
    // general personal-memory sources must not compete with project evidence,
    // even if a broad classifier also marks the turn as personal. This keeps
    // résumé facts such as "I have used Redis" from overriding the actual
    // Linkship implementation evidence.
    if (required.has('project_knowledge')
      || (broadPortfolio && authorizedPortfolioResume && required.has('my_files'))) {
      for (const source of ['personal_knowledge', 'profile', 'structured_knowledge'] as ContextSource[]) {
        if (source === 'profile' && useActivePortfolioResume) continue;
        required.delete(source);
        optional.delete(source);
        forbidden.add(source);
      }
    }

  }

  // Availability/permissions never turn a forbidden source into an allowed
  // one. They only annotate required/optional sources as unavailable for the
  // downstream adapter. The plan itself remains the intelligence decision.
  // Explicit meeting-search commands authorize only the selected meeting pool,
  // regardless of project/personal words inside the search query.
  if (request.retrievalScope) {
    required.clear();
    optional.clear();
    for (const source of PRIVATE_SOURCES) forbidden.add(source);
    require('meeting_transcript');
    require('rag');
    require('recent_conversation');
    rationale.push('Explicit meeting search is restricted to meeting evidence.');
  }

  let sourceDecision: ContextPlan['sourceDecision'];
  const sourceIds: NonNullable<ContextPlan['sourceIds']> = {};
  // An explicit project selection is authoritative even for a request with
  // no optional answer-context snapshot. In particular [] is not unscoped.
  if (request.activeContext?.projectSourceIds !== undefined) {
    sourceIds.project_knowledge = request.activeContext.projectSourceIds;
  }
  if (request.answerContext && !request.retrievalScope && !request.documentDraft) {
    const snapshot = request.answerContext;
    const active = request.activeContext;
    if (active?.modeSourceContract) {
      const hasScopedProjectFiles = request.contextPermissions.project
        && Boolean(active.projectSourceIds?.length && (active.projectName || isBroadCandidateProjectsQuestion(understanding.question)))
        && (!resolveExplicitSourceRequests(understanding.question).includes('profile') || isProjectOnlyProfileRequest(understanding.question));
      sourceDecision = resolveTurnSourceDecision({
        sourceContract: active.modeSourceContract,
        explicitRequests: resolveExplicitSourceRequests(understanding.question),
        availability: {
          hasReferenceFiles: snapshot.referenceSourceIds.length > 0,
          hasProfileFacts: active.hasResume === true,
          hasScopedProjectFiles,
          hasJobDescription: active.hasJobDescription === true,
          hasLiveTranscript: request.contextPermissions.transcript,
          hasMeetingRag: false,
        },
      });
      const kinds = new Set(sourceDecision.allowedEvidenceKinds);
      const mixedOwner = sourceDecision.owner === 'unknown' && sourceDecision.outcome === 'default';
      const permits: Partial<Record<ContextSource, boolean>> = {
        mode_documents: mixedOwner || kinds.has('reference_files'),
        profile: kinds.has('profile_resume') || kinds.has('profile_jd'),
        project_knowledge: mixedOwner || kinds.has('projects'),
        my_files: mixedOwner || kinds.has('projects'),
        personal_knowledge: kinds.has('profile_resume') || kinds.has('projects'),
        structured_knowledge: false,
        meeting_transcript: mixedOwner || kinds.has('live_transcript') || kinds.has('meeting_rag'),
      };
      for (const [source, allowed] of Object.entries(permits) as [ContextSource, boolean][]) {
        if (!allowed || !permissionAllows(request, source)) {
          required.delete(source); optional.delete(source); forbidden.add(source);
        }
      }
      const denied = sourceDecision.outcome === 'explicit_denied' || sourceDecision.outcome === 'source_unavailable';
      const generalTurn = !request.action && !understanding.requiresPersonalContext && !understanding.requiresProjectContext
        && ['general-question', 'coding-request', 'system-design'].includes(understanding.intent);
      if (!denied) for (const kind of sourceDecision.requiredEvidenceKinds) {
        const source: ContextSource = kind === 'reference_files' ? 'mode_documents'
          : kind === 'profile_resume' || kind === 'profile_jd' ? 'profile'
          : kind === 'projects' ? 'project_knowledge' : 'meeting_transcript';
        if (generalTurn && sourceDecision.outcome === 'default' && (source === 'profile' || source === 'project_knowledge')) continue;
        if (permissionAllows(request, source)) require(source);
      }
      if (denied) { required.clear(); optional.clear(); }
      // Mixed history has no source lineage. A restricted owner may not read it
      // as an indirect way around the explicit source decision.
      if (denied || !['unknown', 'mixed', 'transcript'].includes(sourceDecision.owner)) {
        required.delete('recent_conversation'); optional.delete('recent_conversation');
        forbidden.add('recent_conversation');
      }
    }
    sourceIds.mode_documents = snapshot.referenceSourceIds;
    sourceIds.my_files = request.activeContext?.resumeSourceIds ?? snapshot.personalSourceIds;
    sourceIds.personal_knowledge = snapshot.personalSourceIds;
    sourceIds.project_knowledge = request.activeContext?.projectSourceIds ?? [];
    sourceIds.profile = snapshot.profileDocuments?.map(doc => doc.sourceId) ?? [];
    if (request.contextPermissions.screen && request.screenContext && sourceDecision?.owner !== 'clarify') require('screen');
    if (request.liveAnswer && request.contextPermissions.transcript && !forbidden.has('meeting_transcript')) require('meeting_transcript');
    // A plain definition is self-contained. The overlay's mixed history is
    // otherwise attached merely because it exists, even after a topic switch.
    const standaloneDefinition = request.surface === 'manual-chat'
      && understanding.intent === 'general-question' && !understanding.followUp
      && !request.activeContext?.projectName
      && /^(?:what (?:is|are)|define) (?:an? )?[\p{L}\p{N}+#-]+(?: [\p{L}\p{N}+#-]+){0,3}[?.!]*$/iu.test(understanding.question)
      && !/\b(?:it|they|this|that|those|these|the|my|your|our|its|their|previous|above|mentioned)\b/i.test(understanding.question);
    if (request.sessionSnapshot && request.contextPermissions.conversation
      && !forbidden.has('recent_conversation') && !standaloneDefinition) require('recent_conversation');
    // General CS/design requests must not retrieve project files by default.
    if (understanding.intent === 'system-design' && !understanding.requiresProjectContext
      && !request.activeContext?.projectName) {
      required.delete('project_knowledge'); forbidden.add('project_knowledge');
    }
    // Personal knowledge and profile are alternative representations, not two searches.
    if (required.has('profile')) { required.delete('personal_knowledge'); forbidden.add('personal_knowledge'); }
  }

  for (const source of SOURCES) {
    if (!permissionAllows(request, source)) {
      required.delete(source); optional.delete(source); forbidden.add(source);
    }
  }

  let phoneMeetingEvidenceUnavailable = false;
  // Defense in depth: the phone surface cannot turn an untyped, imported,
  // empty, or history-derived transcript into meeting evidence. Preserve a
  // separately authorized typed meeting record when one actually exists.
  if (request.surface === 'phone-mirror') {
    const transcript = request.transcriptContext;
    const authorizedMeeting = request.contextPermissions.transcript
      && transcript?.source === 'meeting'
      && Boolean(transcript.text?.trim())
      && Boolean(transcript.turns?.some(turn => turn.content?.trim()));
    if (!authorizedMeeting) {
      required.delete('meeting_transcript');
      optional.delete('meeting_transcript');
      forbidden.add('meeting_transcript');
      rationale.push('Phone Mirror has no separately authorized typed meeting transcript.');
      // A meeting-specific question must not be answered from model knowledge
      // when the exact meeting source was unavailable or denied.
      // The general turn classifier treats words like "interview" as a
      // meeting cue even in "What is an interview?". Only explicit references
      // to a particular meeting/interview should forbid general knowledge.
      phoneMeetingEvidenceUnavailable = /\b(?:the|our|this|that)\s+(?:meeting|call)\b/i.test(understanding.question)
        || /\b(?:in|during|from)\s+(?:my|our|the|this|that)\s+interview\b/i.test(understanding.question)
        || /\b(?:what did|what was|who said|did [^?]{0,60} say)\b[^?]{0,100}\binterviewer\b/i.test(understanding.question);
    }
  }

  // Hard source ceiling for dedicated no-RAG modes, after every source override.
  const noPrivateMode = ['coding-dsa','cs-fundamentals'].includes(request.activeContext?.modeTemplateType ?? '');
  if(noPrivateMode) {
    for(const source of SOURCES) if(source !== 'screen' && source !== 'recent_conversation' && source !== 'none') {required.delete(source);optional.delete(source);forbidden.add(source);}
    if(request.contextPermissions.conversation&&request.recentConversation.length){forbidden.delete('recent_conversation');required.add('recent_conversation');}
    rationale.push('Dedicated mode: private retrieval disabled, including explicit source requests.');
  }

  const missingNamedProject = request.surface === 'manual-chat' && !request.screenContext
    && !request.action && !request.documentDraft && !request.retrievalScope && !noPrivateMode && !broadPortfolio
    && (understanding.requiresProjectContext || /\b(?:project|repository|repo|codebase)\b/i.test(understanding.question))
    && request.activeContext?.projectName && request.activeContext.projectSourceIds?.length === 0
    && !request.activeContext.profileProjectName;
  if (missingNamedProject) {
    for (const source of SOURCES) {
      if (source === 'recent_conversation' || source === 'longer_conversation' || source === 'project_knowledge') continue;
      required.delete(source);
      optional.delete(source);
      forbidden.add(source);
    }
    rationale.push('The named project has no authorized sources. Do not substitute the rest of the portfolio.');
  }

  if (request.answerContext?.callerSuppliedConversation && request.contextPermissions.conversation && request.recentConversation.length) {
    require('recent_conversation');
    rationale.push('Use the bounded history explicitly supplied with this API request.');
  }

  const ambiguousProject = !noPrivateMode && request.activeContext?.projectReferenceAmbiguous === true
    && !request.action && !request.documentDraft && !request.retrievalScope && !request.screenContext && !request.imageAnalysis;
  if (ambiguousProject) {
    for (const source of SOURCES) { required.delete(source); optional.delete(source); forbidden.add(source); }
    sourceIds.project_knowledge = [];
    rationale.push('Multiple current project identities match; clarify before retrieving any evidence.');
  }

  const decisions: ContextSourceDecision[] = SOURCES.map((source) => {
    let requirement: ContextRequirement;
    if (required.has(source)) requirement = 'required';
    else if (optional.has(source)) requirement = 'optional';
    else if (forbidden.has(source)) requirement = 'forbidden';
    else requirement = 'not_required';

    const reason = sourceReason(source, requirement, understanding);
    return { source, requirement, reason };
  });

  // `none` is represented by an empty required/optional set. It is not a real
  // retrieval source and therefore never enters a retrieval query.
  const requiredSources = [...required].filter((source) => source !== 'none');
  const optionalSources = [...optional].filter((source) => source !== 'none');
  const forbiddenSources = [...forbidden].filter((source) => source !== 'none');
  const notRequiredSources = decisions
    .filter((d) => d.requirement === 'not_required')
    .map((d) => d.source);

  const retrievalSources = [...requiredSources, ...optionalSources].filter((source) => source === 'rag');
  const retrievalRequired = required.has('rag');

  // Required source availability is exposed as a rationale warning, but never
  // silently replaced with another private source. The retrieval adapter can
  // decide how to report missing evidence later.
  for (const source of requiredSources) {
    if (!available(request, source, a)) {
      rationale.push(`Required source "${source}" is not currently available; do not substitute unrelated private context.`);
    }
  }

  let profileRead: ContextPlan['profileRead'];
  if (required.has('profile') && request.contextPermissions.profile && !request.documentDraft) {
    const modeId = resolveModeIdOrWarn(request.activeContext?.modeTemplateType ?? null, 'canonical/profile', { quietWhenAbsent: true });
    const profileTypes = resolveModePolicy(modeId).profileSources;
    const decision = planResolvedTurn({
      requestId: request.requestId,
      requestSequence: 0,
      sessionId: request.sessionId,
      surface: request.surface === 'what-to-answer' ? 'what-to-answer' : 'manual-chat',
      modeId,
      scope: { userId: 'local', sessionId: request.sessionId },
      manualQuestion: request.activeContext?.profileProjectName ? `In my project ${request.activeContext.profileProjectName}, ${understanding.question}` : understanding.question,
      hasScreenContext: false,
      hasAttachedDocuments: true,
    }, request.activeContext?.profileProjectName ? `In my project ${request.activeContext.profileProjectName}, ${understanding.question}` : understanding.question);
    const active = request.activeContext;
    const sourceDecision = active?.modeSourceContract ? resolveTurnSourceDecision({
      sourceContract: active.modeSourceContract,
      explicitRequests: resolveExplicitSourceRequests(understanding.question),
      availability: {
        hasReferenceFiles: request.contextPermissions.mode && active.hasReferenceFiles === true,
        hasProfileFacts: active.hasResume === true,
        hasJobDescription: active.hasJobDescription === true,
        hasLiveTranscript: request.contextPermissions.transcript,
        hasMeetingRag: false,
      },
    }) : undefined;
    const sourceTypes = decision.retrievalPlan.sourceTypes.filter(source => {
      if (useActivePortfolioResume && source !== 'RESUME') return false;
      if (!profileTypes.includes(source)) return false;
      if (!sourceDecision) return true;
      if (sourceDecision.outcome === 'explicit_denied' || sourceDecision.outcome === 'source_unavailable') return false;
      return source === 'JOB_DESCRIPTION'
        ? sourceDecision.allowedEvidenceKinds.includes('profile_jd')
        : sourceDecision.allowedEvidenceKinds.includes('profile_resume');
    });
    profileRead = {
      scope: decision.scope,
      claimRequirements: decision.claimRequirements,
      resolvedQuestion: decision.resolvedQuestion,
      retrievalPlan: {
        ...decision.retrievalPlan,
        shouldRetrieve: sourceTypes.length > 0,
        sourceTypes,
      },
    };
  }

  return {
    ...(missingNamedProject ? { missingNamedProject: true } : {}),
    ...(ambiguousProject ? { ambiguousProject: true } : {}),
    ...(profileRead ? { profileRead } : {}),
    ...(sourceDecision ? { sourceDecision } : {}),
    sourceIds,
    sources: decisions,
    requiredSources,
    optionalSources,
    forbiddenSources,
    notRequiredSources,
    needsContext: requiredSources.length > 0 || optionalSources.length > 0,
    generalKnowledgeAllowed: ambiguousProject ? false : noPrivateMode ? request.contextPermissions.generalKnowledge : !phoneMeetingEvidenceUnavailable && !request.retrievalScope && !(sourceDecision && (sourceDecision.owner === 'clarify' || sourceDecision.sourceAuthority === 'reference_files_only' || sourceDecision.sourceAuthority === 'transcript_only' || sourceDecision.sourceAuthority === 'reference_files_plus_transcript')) && ((request.action || request.liveAnswer || request.documentDraft) ? request.contextPermissions.generalKnowledge : (!requiredSources.some((source) => PRIVATE_SOURCES.has(source)) || understanding.intent === 'general-question')),
    retrievalRequired,
    retrievalSources,
    rationale,
  };
}
