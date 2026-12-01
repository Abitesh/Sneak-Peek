import { hasPublicResearchGrant } from './PublicResearchRequest';
import type { ResearchStatus } from '../../services/PublicResearch';
/**
 * Canonical retrieval execution boundary for Sneak-Peek Intelligence.
 *
 * The ContextPlanner decides WHAT context is necessary. This coordinator is
 * the only new-engine component allowed to turn that plan into retrieval work.
 * It deliberately knows nothing about ranking, embeddings, prompts, providers,
 * or renderer state.
 *
 * Existing RetrievalPort implementations remain behind adapters. They are not
 * deleted or rewritten in Change 7 because they contain mature scope,
 * authority, version, and relevance safeguards. Migration can wire them into
 * this boundary without giving them permission to make a new retrieval
 * decision.
 */

import type { ContextPlan, ContextSource } from './ContextTypes';
import type { SneakPeekIntelligenceRequest, SneakPeekEvidence, SneakPeekEvidenceItem } from './types';

export interface RetrievalCapabilityRequest {
  query: string;
  source: ContextSource;
  request: SneakPeekIntelligenceRequest;
  contextPlan: ContextPlan;
  signal?: AbortSignal;
}

export interface RetrievalCapabilityResult {
  items: SneakPeekEvidenceItem[];
  /** Optional diagnostic detail from the underlying retrieval implementation. */
  metadata?: Record<string, unknown>;
}

export interface RetrievalCapability {
  source: ContextSource;
  retrieve(input: RetrievalCapabilityRequest): Promise<RetrievalCapabilityResult>;
}

/** Safe source-level outcomes. No retrieved text, source names, or private IDs. */
export interface RetrievalSourceOutcome {
  source: ContextSource;
  status: 'retrieved' | 'empty' | 'denied' | 'unavailable' | 'cancelled' | 'failed';
  itemCount: number;
  /** Number of this source's items rendered into the final prompt (engine only). */
  includedCount?: number;
  retrievalBackend?: 'canonical' | 'source-fallback';
  fallbackReason?: 'disabled' | 'empty' | 'error' | null;
  researchStatus?: ResearchStatus;
}

export interface RetrievalDecisionTrace {
  decisionId: string;
  requestId: string;
  query: string;
  plannedSources: ContextSource[];
  executedSources: ContextSource[];
  skippedSources: ContextSource[];
  callCount: number;
  sourceOutcomes: RetrievalSourceOutcome[];
}

export interface RetrievalCoordinatorResult {
  evidence: SneakPeekEvidence;
  trace: RetrievalDecisionTrace;
}

export interface RetrievalCoordinatorOptions {
  capabilities?: RetrievalCapability[];
  onDecision?: (trace: RetrievalDecisionTrace) => void;
}

/**
 * Sources that represent the same retrieval operation are collapsed here.
 * For example, a project question can have both `project_knowledge` and
 * `rag` in its ContextPlan: project_knowledge identifies the authoritative
 * pool while rag describes the retrieval mechanism. They must NOT become two
 * independent searches.
 */
const SOURCE_EXECUTION_PRIORITY: ContextSource[] = [
  'meeting_transcript',
  'project_knowledge',
  'my_files',
  'mode_documents',
  'personal_knowledge',
  'profile',
  'structured_knowledge',
  'screen',
  'longer_conversation',
  'recent_conversation',
  'rag',
];

// These are already read from the canonical conversation state and rendered
// by PromptAssembler, not fetched through external retrieval capabilities.
// Treating them as missing capabilities would falsely report an unavailable
// private source on ordinary "can you explain it?" follow-ups.
const CONTEXT_ONLY_SOURCES = new Set<ContextSource>(['recent_conversation', 'longer_conversation']);
const RETRIEVABLE = new Set<ContextSource>(SOURCE_EXECUTION_PRIORITY.filter((source) => !CONTEXT_ONLY_SOURCES.has(source)));

function sourcePermissionAllowed(
  request: SneakPeekIntelligenceRequest,
  source: ContextSource,
): boolean {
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
      return request.contextPermissions.generalKnowledge;
    case 'web_research': return hasPublicResearchGrant(request);
    case 'none':
      return true;
  }
}

function chooseExecutionSources(plan: ContextPlan): ContextSource[] {
  if (plan.requiredSources.includes('web_research')) return ['web_research'];
  const required = new Set(plan.requiredSources);
  const chosen: ContextSource[] = [];

  // A concrete source wins over the generic `rag` mechanism. This is the
  // critical anti-duplication rule for Change 7.
  for (const source of SOURCE_EXECUTION_PRIORITY) {
    if (!required.has(source)) continue;
    if (!RETRIEVABLE.has(source)) continue;
    chosen.push(source);
  }

  if (chosen.length > 0) {
    return chosen.filter((source) => source !== 'rag');
  }

  // Generic RAG is still a legitimate retrieval tool when the plan explicitly
  // requests it without naming a more authoritative source pool.
  return required.has('rag') ? ['rag'] : [];
}

function dedupeEvidence(items: SneakPeekEvidenceItem[]): SneakPeekEvidenceItem[] {
  const byKey = new Map<string, SneakPeekEvidenceItem>();
  for (const item of items) {
    const key = `${item.source}:${item.id}:${item.content.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    const previous = byKey.get(key);
    if (!previous || (item.score ?? 0) > (previous.score ?? 0)) {
      byKey.set(key, item);
    }
  }
  return [...byKey.values()];
}

export class RetrievalCoordinator {
  private readonly capabilities = new Map<ContextSource, RetrievalCapability>();
  private readonly onDecision?: RetrievalCoordinatorOptions['onDecision'];

  constructor(options: RetrievalCoordinatorOptions = {}) {
    this.onDecision = options.onDecision;
    for (const capability of options.capabilities ?? []) {
      // One capability per source is intentional. A second implementation for
      // the same source would recreate the fan-out this coordinator exists to
      // prevent.
      if (!this.capabilities.has(capability.source)) {
        this.capabilities.set(capability.source, capability);
      }
    }
  }

  async retrieve(
    contextPlan: ContextPlan,
    input: SneakPeekIntelligenceRequest,
    query: string,
  ): Promise<RetrievalCoordinatorResult> {
    const decisionId = `retrieval:${input.sessionId}:${input.requestId}`;
    const plannedSources = [...contextPlan.requiredSources];
    const executedSources = chooseExecutionSources(contextPlan);
    const skippedSources = plannedSources.filter((source) => !executedSources.includes(source));
    const trace: RetrievalDecisionTrace = {
      decisionId,
      requestId: input.requestId,
      query,
      plannedSources,
      executedSources: [],
      skippedSources,
      callCount: 0,
      sourceOutcomes: [],
    };

    if (input.cancellationSignal?.aborted || executedSources.length === 0) {
      this.onDecision?.(trace);
      return { evidence: { items: [], sufficient: false }, trace };
    }

    const reads = await Promise.allSettled(executedSources.map(async (source) => {
      const items: SneakPeekEvidenceItem[] = [];
      const trace: RetrievalDecisionTrace = {
        decisionId, requestId: input.requestId, query,
        plannedSources: [source], executedSources: [], skippedSources: [],
        callCount: 0, sourceOutcomes: [],
      };
      const finish = () => ({ items, trace });
      if (input.cancellationSignal?.aborted) return finish();

      // Permissions are an execution boundary, not a retrieval suggestion.
      // Keep the planner's required source visible in the trace, but never
      // invoke a capability when the request explicitly denies that source.
      // This is deliberately defensive because capabilities may be backed by
      // mature legacy stores that cannot safely re-decide source authority.
      const permitted = sourcePermissionAllowed(input, source)
        && !(source === 'project_knowledge' && contextPlan.sourceIds?.project_knowledge?.length === 0);
      if (!permitted) {
        trace.skippedSources.push(source);
        trace.sourceOutcomes.push({ source, status: 'denied', itemCount: 0 });
        return finish();
      }

      // The provider consumes these validated attachments directly. No text
      // retrieval or filename-derived evidence can substitute for the pixels.
      if (source === 'screen' && (input.answerContext || input.imageAnalysis || input.action?.kind === 'code-hint' || input.action?.kind === 'brainstorm')
        && (input.screenContext?.imagePaths?.length || input.screenContext?.text?.trim())) return finish();

      // Email drafting consumes its explicit meeting form, not a stored search.
      if (source === 'meeting_transcript' && input.documentDraft?.kind === 'follow-up-email') return finish();

      if (input.repair) {
        const ids = contextPlan.sourceIds?.[source];
        items.push(...input.repair.evidence.items.filter(item => item.source === source
          && (!ids || ids.includes(String(item.metadata?.sourceId ?? '')))));
        return finish();
      }
      const capability = this.capabilities.get(source);
      if (!capability) {
        // Missing capability is not permission to substitute another source.
        // The plan remains authoritative and the absence is observable.
        trace.skippedSources.push(source);
        trace.sourceOutcomes.push({ source, status: 'unavailable', itemCount: 0 });
        return finish();
      }

      trace.callCount += 1;
      trace.executedSources.push(source);
      let result: RetrievalCapabilityResult;
      try {
        result = await capability.retrieve({
          query,
          source,
          request: input,
          contextPlan,
          signal: input.cancellationSignal,
        });
      } catch (error) {
        trace.sourceOutcomes.push({ source, status: input.cancellationSignal?.aborted ? 'cancelled' : 'failed', itemCount: 0 });
        // Do not silently convert retrieval errors into empty/successful evidence.
        return { ...finish(), error };
      }
      // A superseded read can finish after abort. It must never contribute
      // evidence to the current request, even if the backend ignored signal.
      if (input.cancellationSignal?.aborted) {
        trace.sourceOutcomes.push({ source, status: 'cancelled', itemCount: 0 });
        return finish();
      }
      // A capability cannot smuggle another category or source into this plan.
      const ids = contextPlan.sourceIds?.[source];
      result = { ...result, items: result.items.filter(item => item.source === source
        && (!ids || ids.includes(String(item.metadata?.sourceId ?? '')))) };
      const metadata = result.metadata;
      const backend = metadata?.retrievalBackend;
      const reason = metadata?.fallbackReason;
      trace.sourceOutcomes.push({
        source,
        status: result.items.length > 0 ? 'retrieved' : 'empty',
        itemCount: result.items.length,
        ...(source === 'web_research' && typeof metadata?.researchStatus === 'string' ? {researchStatus:metadata.researchStatus as ResearchStatus} : {}),
        ...(backend === 'canonical' || backend === 'source-fallback' ? { retrievalBackend: backend } : {}),
        ...(reason === 'disabled' || reason === 'empty' || reason === 'error' || reason === null
          ? { fallbackReason: reason } : {}),
      });
      items.push(...result.items);
      return finish();
    }));
    const items: SneakPeekEvidenceItem[] = [];
    for (const read of reads) {
      if (read.status === 'rejected') throw read.reason;
      trace.executedSources.push(...read.value.trace.executedSources);
      trace.skippedSources.push(...read.value.trace.skippedSources);
      trace.sourceOutcomes.push(...read.value.trace.sourceOutcomes);
      trace.callCount += read.value.trace.callCount;
      items.push(...read.value.items);
    }
    const failed = reads.find(read => read.status === 'fulfilled' && 'error' in read.value);
    if (failed?.status === 'fulfilled' && 'error' in failed.value) {
      this.onDecision?.(trace);
      throw failed.value.error;
    }
    // Even successful siblings of an aborted read belong to the old request.
    if (input.cancellationSignal?.aborted) items.length = 0;

    const evidence = dedupeEvidence(items);
    this.onDecision?.(trace);

    return {
      evidence: {
        items: evidence,
        sufficient: evidence.length > 0,
      },
      trace,
    };
  }
}

/**
 * Small helper for adapting a function-based legacy retrieval implementation
 * without allowing it to choose its own source. The function receives the
 * source already selected by the ContextPlan.
 */
export function createRetrievalCapability(
  source: ContextSource,
  retrieve: (input: RetrievalCapabilityRequest) => Promise<RetrievalCapabilityResult>,
): RetrievalCapability {
  return { source, retrieve };
}
