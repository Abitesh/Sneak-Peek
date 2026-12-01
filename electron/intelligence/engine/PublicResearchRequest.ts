import type { ContextPlan, ContextSource } from './ContextTypes';
import type { SneakPeekIntelligenceRequest, SneakPeekIntelligenceResult } from './types';
import type { RetrievalCapability } from './RetrievalCoordinator';
import { normalizePublicResearchQuery, researchStatusMessage, safeResearchUrl, type PublicResearchProvider, type ResearchStatus } from '../../services/PublicResearch';

/** Only the main-process confirmed command builds this isolated request. No
 * context (including conversation history) is copied into the query or result. */
export function buildPublicResearchRequest(id: string, sessionId: string, approvedQuery: string, signal: AbortSignal): SneakPeekIntelligenceRequest {
  const query = normalizePublicResearchQuery(approvedQuery);
  if (!query || query !== approvedQuery) throw new Error(researchStatusMessage('invalid_query'));
  return { requestId:id, sessionId, surface:'manual-chat', publicResearchQuery:query,
    userMessage:query, manualQuestion:query, currentTurn:{id,role:'user',content:query}, recentConversation:[],
    contextPermissions:{conversation:false,transcript:false,screen:false,mode:false,project:false,profile:false,files:false,memory:false,generalKnowledge:false},
    providerPreferences:{allowFallback:false,maxAttempts:1}, cancellationSignal:signal };
}
export function hasPublicResearchGrant(request: SneakPeekIntelligenceRequest): boolean {
  const query = request.publicResearchQuery;
  return typeof query === 'string' && normalizePublicResearchQuery(query) === query
    && request.surface === 'manual-chat' && request.userMessage === query && request.manualQuestion === query && request.currentTurn.content === query
    && !request.repair && !request.action && !request.documentDraft && !request.screenContext && !request.transcriptContext && !request.answerContext
    && !request.sessionSnapshot && !request.imageConversationSnapshot && !request.activeContext && !request.retrievalScope && !request.recentConversation.length
    && ['conversation','transcript','screen','mode','project','profile','files','memory','generalKnowledge'].every(key => request.contextPermissions[key as keyof typeof request.contextPermissions] === false)
    && Object.values(request.contextPermissions).every(value => value === false);
}
export function planPublicResearch(request: SneakPeekIntelligenceRequest, ordinarySources: readonly ContextSource[]): ContextPlan {
  const allowed = hasPublicResearchGrant(request);
  const required: ContextSource[] = allowed ? ['web_research'] : [];
  const forbidden: ContextSource[] = allowed ? [...ordinarySources] : [...ordinarySources,'web_research'];
  return { sources:[...required.map(source=>({source, requirement:'required' as const,reason:'Explicitly confirmed public search only'})),
    ...forbidden.map(source=>({source,requirement:'forbidden' as const,reason:'No private or implicit source authority for research'}))],
    requiredSources:required, optionalSources:[], forbiddenSources:forbidden, notRequiredSources:[],
    needsContext:allowed, retrievalRequired:allowed, retrievalSources:required, generalKnowledgeAllowed:false,
    rationale:['Public research is isolated from all private sources and conversation history.'] };
}
export function createPublicResearchCapability(resolve: () => PublicResearchProvider | null): RetrievalCapability {
  return { source:'web_research', async retrieve({request,contextPlan,signal}) {
    if (!hasPublicResearchGrant(request) || contextPlan.requiredSources.length !== 1 || contextPlan.requiredSources[0] !== 'web_research' || signal?.aborted) {
      return {items:[],metadata:{researchStatus:'cancelled'}};
    }
    const provider = resolve();
    if (!provider) return {items:[],metadata:{researchStatus:'not_configured'}};
    const result = await provider.searchResearch(request.publicResearchQuery!,{signal});
    if (signal?.aborted || resolve() !== provider) return {items:[],metadata:{researchStatus:'cancelled'}};
    return { items: result.status === 'ok' ? result.sources.map(source=>({id:source.id,source:'web_research' as const,content:source.text,score:source.score,
      metadata:{sourceId:source.id,documentName:source.title,trustLevel:'browser_untrusted', provenance:{url:source.url,publishedAt:source.publishedAt,fetchedAt:source.fetchedAt,cached:result.cached,sourceType:'provider_search_excerpt'}}})) : [],
      metadata:{researchStatus:result.status} };
  }};
}
/** Markdown is generated only here. Never allow provider prose to create links,
 * images, HTML or instructions. Preserve independent excerpts and disagreements. */
function literal(value: string): string {
  return value.replace(/https?:\/\/\S+|www\.\S+/gi,'[link omitted]').replace(/[\\`*_{}\[\]()#+.!|>~<&]/g,'\\$&');
}
export function formatPublicResearchResult(result: SneakPeekIntelligenceResult): string {
  const rows = result.evidencePack.items.filter(item=>item.canonicalSource === 'web_research' && item.authority === 'evidence');
  const lines = rows.flatMap(item=>{
    const p = item.provenance;
    const url = safeResearchUrl(p?.url);
    if (!url || typeof p?.fetchedAt !== 'string' || !Number.isFinite(Date.parse(p.fetchedAt))) return [];
    const published = typeof p.publishedAt === 'string' && Number.isFinite(Date.parse(p.publishedAt)) ? p.publishedAt.slice(0,10) : 'unknown';
    const safeLink = url.replace(/\(/g,'%28').replace(/\)/g,'%29').replace(/</g,'%3C').replace(/>/g,'%3E');
    return [`**${literal(item.documentName ?? new URL(url).hostname)}** — [Source](${safeLink})\n\n${literal(item.text)}\n\nPublication date: ${published}. Retrieved: ${p.fetchedAt.slice(0,10)}${p.cached ? ' (cached)' : ''}.`];
  });
  if (!lines.length) {
    const status = result.diagnostics.retrieval?.find(row=>row.source === 'web_research')?.researchStatus as ResearchStatus | undefined;
    return researchStatusMessage(status && status !== 'ok' ? status : 'empty');
  }
  return `**Public research excerpts**\n\nThese are ranked search-provider excerpts, not independently verified page contents or a model-written answer. Dates and conflicting claims require checking the original sources.\n\n${lines.join('\n\n---\n\n')}`;
}
