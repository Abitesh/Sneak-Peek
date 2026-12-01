import { createHash } from 'crypto';
import { buildActiveProfileContext } from '../../llm/ActiveProfileContext';
import { planAnswer } from '../../llm/AnswerPlanner';
import { modeReferenceVersions, preparedProjects, preparedSources, readPreparationSources, type PreparedSessionSnapshot } from '../../session/SessionPreparation';
import { resolveProjectFileScopeForTurn } from './ProjectFileScope';
import type { CanonicalAnswerContext, SneakPeekIntelligenceRequest } from './types';

/** Capture main-process configuration before the first asynchronous operation. No file contents are read. */
export function captureAnswerContext(helper: any, mode: any, question: string, images = false, dataScopes: import('../../llm/ProviderRouter').ProviderDataScope[] = [], preparation?: PreparedSessionSnapshot): CanonicalAnswerContext {
  const noPrivateMode=['coding-dsa','cs-fundamentals'].includes(mode?.templateType);
  const plan = planAnswer({ question, source: 'manual_input', speakerPerspective: 'user', activeMode: mode });
  let referenceSourceIds: string[] = [];
  let personalSourceIds: string[] = [];
  let modeInstructions = '';
  let preparedProjectIds: string[] = [];
  let memoryProjectIds: string[] = [];
  const sourceVersions: Record<string, string> = {};
  try {
    const mm = require('../../services/ModesManager').ModesManager.getInstance();
    if (mode?.id && !noPrivateMode) {
      if (!preparation || (preparation.draft.includeModeFiles && preparation.configuration.modeId === mode.id)) {
        const currentVersions = modeReferenceVersions(mm.getReferenceFiles(mode.id));
        referenceSourceIds = Object.keys(currentVersions).filter(id =>
          !preparation || preparation.modeFileVersions?.[id] === currentVersions[id]);
        for (const id of referenceSourceIds) sourceVersions[id] = currentVersions[id];
      }
      modeInstructions = mm.getActiveModePinnedInstructions(plan.answerType, mode.id);
    }
  } catch { /* unavailable source inventories grant no IDs */ }
  try {
    if(!noPrivateMode){
    const projectManager = require('../../projects/ProjectKnowledgeManager').getProjectKnowledgeManager();
    sourceVersions.__projectCatalog = projectManager.catalogVersion();
    if (preparation) {
      const inventory = readPreparationSources();
      personalSourceIds = [...preparedSources(preparation, inventory)];
      const projects = preparedProjects(preparation, inventory.projects);
      preparedProjectIds = projects.filter(project => project.sourceIds.some(id => personalSourceIds.includes(id))).map(project => project.id);
      memoryProjectIds = projects.filter(project => project.sourceIds.length > 0
        && project.sourceIds.every(id => personalSourceIds.includes(id))).map(project => project.id);
      for (const id of personalSourceIds) sourceVersions[id] = preparation.sourceVersions[id];
    } else {
      personalSourceIds = require('../../personalKnowledge').getPersonalKnowledgeManager().listFiles().filter((file: {id:string}) => projectManager.isSourceAvailable(file.id))
        .map((file: { id: string; updatedAt: string }) => { sourceVersions[String(file.id)] = file.updatedAt; return String(file.id); });
    }
    }
  } catch { /* unavailable */ }
  const profile = (noPrivateMode || (preparation && !preparation.draft.includeProfile)) ? {activeResume:null,activeJD:null} : buildActiveProfileContext(helper.getKnowledgeOrchestrator?.());
  const profileDocuments: NonNullable<CanonicalAnswerContext['profileDocuments']>[number][] = [];
  for (const [sourceType, doc] of [['RESUME', profile.activeResume], ['JOB_DESCRIPTION', profile.activeJD]] as const) {
    if (doc && (!preparation || preparation.profileVersions[String(doc.sourceId)] === doc.documentHash)) profileDocuments.push({ sourceId: String(doc.sourceId), revisionId: doc.documentHash,
      sourceType, content: JSON.stringify(sourceType === 'RESUME' ? (() => {
        const structured = { ...doc.structured } as any;
        const projectManager = require('../../projects/ProjectKnowledgeManager').getProjectKnowledgeManager();
        if (Array.isArray(structured.projects)) structured.projects = structured.projects.filter((project:any) => projectManager.isProjectNameAvailable(String(project.name ?? project.title ?? '')));
        return structured;
      })() : doc.structured) });
  }
  if (!noPrivateMode && preparation && (preparation.draft.company || preparation.draft.role || preparation.draft.jobDescription)) {
    const { company, role, jobDescription } = preparation.draft;
    profileDocuments.push({
      sourceId: 'prepared-role:' + preparation.id, revisionId: preparation.preparedAt,
      sourceType: 'JOB_DESCRIPTION', content: JSON.stringify({ company, role, jobDescription }),
    });
  }
  return {
    ...(preparation ? { allowPreparedMemory: preparation.draft.includeMemory, preparedProjectIds, memoryProjectIds } : {}),
    modeInstructions, mode: mode ? { templateType: mode.templateType } : null, sourceVersions,
    promptTier: helper.getPromptTier?.() ?? 'full',
    languageInstruction: helper.buildLanguageInstructionSuffix?.(),
    answerPlan: plan,
    referenceSourceIds,
    personalSourceIds,
    profileDocuments,
    providerRoute: helper.getSneakPeekGenerationRouteOptions?.(dataScopes, images, { verifiedFallbacks: true }) ?? null,
  };
}

/** Inventory does not select evidence. The canonical planner resolves the source contract. */
export function buildAnswerRequest(input: {
  id: string; sessionId: string; question: string; mode: any;
  snapshot: CanonicalAnswerContext; signal: AbortSignal;
  surface: SneakPeekIntelligenceRequest['surface'];
  transcript?: SneakPeekIntelligenceRequest['transcriptContext'];
  history?: SneakPeekIntelligenceRequest['recentConversation'];
  sessionSnapshot?: string; imagePaths?: readonly string[]; screenText?: string;
  action?: SneakPeekIntelligenceRequest['action'];
}): SneakPeekIntelligenceRequest {
  const { id, question, mode, snapshot } = input;
  let files: any[] = [];
  try { if(!['coding-dsa','cs-fundamentals'].includes(mode?.templateType))files = require('../../personalKnowledge').getPersonalKnowledgeManager().listFiles()
    .filter((file: any) => snapshot.personalSourceIds.includes(String(file.id))); } catch { /* fail closed */ }
  // All entry surfaces use stable project identity/aliases, not the generic
  // filename of a managed supporting document. Intersect with the frozen
  // authorized inventory before resolution; an unavailable catalogue fails closed.
  let descriptors = files;
  try {
    if(['coding-dsa','cs-fundamentals'].includes(mode?.templateType))throw new Error('Private inventories are disabled in this mode.');
    const projects = require('../../projects/ProjectKnowledgeManager').getProjectKnowledgeManager();
    const linked = projects.linkedSourceIds();
    descriptors = [...files.filter(file => !linked.has(file.id)),
      ...projects.descriptors().filter((descriptor: { id: string; projectId: string }) =>
        (!snapshot.preparedProjectIds || snapshot.preparedProjectIds.includes(descriptor.projectId)) && files.some(file => file.id === descriptor.id))];
  } catch { descriptors = []; }
  const project = resolveProjectFileScopeForTurn(question, descriptors, (input.history ?? []).map(turn => ({
    id: turn.id, text: turn.content, role: turn.role, speaker: turn.role,
    timestamp: turn.createdAt ?? 0, source: 'manual' as const, finalized: true, generationStatus: 'completed' as const,
  })), id);
  const hasResume = snapshot.profileDocuments?.some(doc => doc.sourceType === 'RESUME') === true;
  const hasJobDescription = snapshot.profileDocuments?.some(doc => doc.sourceType === 'JOB_DESCRIPTION') === true;
  return {
    requestId: id, sessionId: input.sessionId, surface: input.surface,
    answerContext: { ...snapshot, screenText: input.screenText }, action: input.action,
    userMessage: question, manualQuestion: question,
    currentTurn: { id, role: 'user', content: question, createdAt: Date.now() },
    recentConversation: input.history ?? [], transcriptContext: input.transcript,
    sessionSnapshot: input.sessionSnapshot,
    screenContext: input.imagePaths?.length || input.screenText ? { imagePaths: input.imagePaths, text: input.screenText } : undefined,
    activeContext: {
      modeId: mode?.id, modeName: mode?.name, modeTemplateType: mode?.templateType,
      modeSourceContract: mode?.sourceContract,
      hasReferenceFiles: snapshot.referenceSourceIds.length > 0, hasResume, hasJobDescription,
      profileId: hasResume || hasJobDescription ? 'local-profile' : undefined,
      meetingId: input.transcript ? input.sessionId : undefined,
      projectSourceIds: project.selectedFileIds ?? files.filter(file => file.fileType === 'project').map(file => String(file.id)), projectName: project.namedProject,
    },
    contextPermissions: {
      conversation: Boolean(input.history?.length || input.sessionSnapshot || input.action?.previousAnswer),
      transcript: Boolean(input.transcript?.text.trim()),
      screen: Boolean(input.imagePaths?.length || input.screenText),
      mode: Boolean(mode?.id), project: project.projectAvailable,
      profile: (hasResume || hasJobDescription) && !project.unresolvedReference,
      files: snapshot.personalSourceIds.length > 0,
      memory: !project.missingNamedProject && !project.unresolvedReference && snapshot.personalSourceIds.length > 0,
      generalKnowledge: true,
    },
    providerPreferences: { allowFallback: true, maxAttempts: 3 },
    cancellationSignal: input.signal,
  };
}

/** Clone only request-owned data. AbortSignal retains its live cancellation identity. */
export function freezeAnswerRequest(request: SneakPeekIntelligenceRequest): SneakPeekIntelligenceRequest {
  const { cancellationSignal, ...data } = request;
  const copy = JSON.parse(JSON.stringify(data)) as SneakPeekIntelligenceRequest;
  const freeze = (value: any): void => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  };
  freeze(copy);
  return Object.freeze({ ...copy, cancellationSignal });
}
