/** Public web research is an explicit action, never an implicit answer-time lookup.
 * Provider snippets are untrusted observations, not verified publisher claims.
 * No result URL is fetched by the app. Only the fixed Tavily search endpoint is contacted.
 */
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

export const RESEARCH_MAX_QUERY = 360;
export const RESEARCH_TTL_MS = 10 * 60 * 1000;
const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_RESULTS = 6;
const MAX_CACHE = 32;
const MAX_ACTIVE = 2;
export type ResearchStatus = 'ok' | 'empty' | 'not_configured' | 'invalid_query' | 'auth' | 'rate_limit' | 'quota' | 'unavailable' | 'timeout' | 'cancelled' | 'busy';
export interface ResearchSource {
  id: string;
  title: string;
  url: string;
  text: string;
  publishedAt?: string;
  fetchedAt: string;
  score: number;
}
export interface ResearchResult { status: ResearchStatus; sources: ResearchSource[]; cached: boolean }
export interface ResearchSearchOptions { signal?: AbortSignal; refresh?: boolean }
export interface PublicResearchProvider {
  searchResearch(query: string, options?: ResearchSearchOptions): Promise<ResearchResult>;
  getCachedResearch(query: string): ResearchResult | undefined;
  dispose(): void;
}

export function normalizePublicResearchQuery(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > RESEARCH_MAX_QUERY || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
  const q = value.trim().replace(/\s+/gu, ' ');
  // Defense in depth, not a general DLP classifier. The user confirms the exact query.
  if (!q || /(?:\b(?:tvly-|gh[pousr]_|github_pat_|sk-(?:proj-)?|AKIA)[\w-]{8,}|-----BEGIN |\b(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]\s*\S|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|https?:\/\/\S+\?\S)/i.test(q)) return null;
  return q;
}
export function isExplicitResearchCommand(message: unknown): boolean {
  return typeof message === 'string' && /^\s*research:/i.test(message);
}
export function parseExplicitResearchCommand(message: unknown): string | null {
  return isExplicitResearchCommand(message) ? normalizePublicResearchQuery((message as string).replace(/^\s*research:/i, '').trim()) : null;
}
type ResearchModeSnapshot = {templateType?: string; isCustom?: boolean; strictDocumentGroundedActive?: boolean; hasReferenceFiles?: boolean; hasCustomPrompt?: boolean; sourceContract?: {sourceAuthority?: string; evidenceRequired?: boolean; origin?: string; defaultOwner?: string; strictness?: string; groundingProfile?: {evidencePreference?: string}}};
/** Explicit public research is isolated from all private sources. Respect
 * restrictive modes without treating migrated empty General or the user's
 * mixed/clarify choice as an exclusive source policy. Never rewrite policy. */
export function publicResearchModeBlockReason(mode: ResearchModeSnapshot | null): string | null {
  if (!mode) return null;
  if (mode.templateType !== 'general' || mode.isCustom) return 'Public research requires the built-in General mode. Select General before retrying Research: public topic.';
  if (mode.hasReferenceFiles) return 'Public research is unavailable while General has reference files. Use an attachment-free General session; keep your existing files intact.';
  if (mode.hasCustomPrompt) return 'Public research is unavailable while General has custom instructions. Use a clean General session; do not overwrite your existing instructions just to run a search.';
  const contract = mode.sourceContract;
  if (mode.strictDocumentGroundedActive || contract?.strictness === 'files_only' || contract?.groundingProfile?.evidencePreference === 'required') return 'Public research is unavailable under the current strict evidence source policy.';
  if (!contract || (contract.sourceAuthority === 'general_mixed' && !contract.evidenceRequired)
    || (contract.sourceAuthority === 'reference_files_primary' && contract.origin === 'default_new_mode')
    || (contract.sourceAuthority === 'ask_if_ambiguous' && contract.evidenceRequired === false
      && (contract.defaultOwner === 'clarify' || contract.defaultOwner === 'mixed')
      && (contract.origin === 'migrated_from_prompt' || contract.origin === 'user_selected'))) return null;
  return 'Public research is unavailable under the current General source policy. Use a nonexclusive mixed or clarify policy in a clean General session.';
}
export function canUsePublicResearchMode(mode: ResearchModeSnapshot | null): boolean {
  return publicResearchModeBlockReason(mode) === null;
}
export function companyResearchQuery(name: unknown): string | null {
  const company = normalizePublicResearchQuery(name);
  return company && company.length <= 180 ? normalizePublicResearchQuery(`${company} company culture technology stack`) : null;
}

/** A citation is only a link; it is not an application fetch target or proof of
 * public DNS resolution. Reject non-HTTPS, IP literals, internal-looking names,
 * credentials, nonstandard ports, and sensitive query parameters. */
export function safeResearchUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1800 || /[\u0000-\u0020\u007f<>"'`\\]/u.test(value)) return null;
  try {
    const u = new URL(value);
    const host = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || u.username || u.password || u.port || isIP(host.replace(/^\[|\]$/g, '')) || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/i.test(host)
      || /(?:^|\.)(?:localhost|local|internal|lan|home|corp|onion|invalid)$/i.test(host)) return null;
    for (const name of [...u.searchParams.keys()]) {
      if (/token|secret|password|signature|credential|api[_-]?key|auth|session/i.test(name)) return null;
      if (/^utm_|^(?:fbclid|gclid|msclkid)$/i.test(name)) u.searchParams.delete(name);
    }
    u.hash = '';
    return u.href;
  } catch { return null; }
}
const STOP_WORDS = new Set('a an the of and or to in on for is are what which who how about latest current recent today research find explain compare information public company culture technology stack'.split(' '));
function terms(value: string): Set<string> {
  return new Set((value.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? []).filter(word => word.length > 1 && !STOP_WORDS.has(word)));
}
function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.slice(0, max * 4).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, max);
}
function publication(value: unknown, now: number): string | undefined {
  if (typeof value !== 'string' || value.length > 100) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) && time > 0 && time <= now ? new Date(time).toISOString() : undefined;
}
/** Bounded deterministic relevance ranking, not a publisher trust classifier.
 * Preserve disagreements as separate attributed excerpts; never merge claims.
 */
export function rankResearchSources(query: string, rows: unknown, now = Date.now()): ResearchSource[] {
  if (!Array.isArray(rows)) return [];
  const requested = terms(query);
  const recency = /\b(?:latest|current|recent|today|news|newest)\b/i.test(query);
  const candidates: ResearchSource[] = [];
  for (const row of rows.slice(0, 32)) {
    if (!row || typeof row !== 'object') continue;
    const url = safeResearchUrl(row.url);
    const text = cleanText(row.content ?? row.text, 1200);
    if (!url || !text) continue;
    const title = cleanText(row.title, 180) || new URL(url).hostname;
    const haystack = terms(`${title} ${text} ${new URL(url).hostname.replace(/\./g, ' ')}`);
    const overlap = [...requested].filter(term => haystack.has(term)).length;
    // Some languages do not have whitespace-delimited terms; do not claim
    // relevance when none of the extracted query terms matches.
    if (requested.size && !overlap) continue;
    const reported = typeof row.score === 'number' && Number.isFinite(row.score) ? Math.max(0, Math.min(1, row.score)) : 0;
    const publishedAt = publication(row.published_date ?? row.publishedAt, now);
    const fresh = recency && publishedAt && now - Date.parse(publishedAt) <= 30 * 86400000 ? 0.1 : 0;
    const score = Math.min(1, 0.7 * overlap / Math.max(1, requested.size) + 0.2 * reported + fresh);
    candidates.push({ id: `web:${createHash('sha256').update(url + '\0' + text).digest('hex')}`, title, url, text, publishedAt,
      fetchedAt: new Date(now).toISOString(), score });
  }
  candidates.sort((a,b) => b.score - a.score);
  const urls = new Set<string>(), snippets = new Set<string>(), hosts = new Map<string,number>();
  return candidates.filter(row => {
    const host = new URL(row.url).hostname.replace(/^www\./i, '');
    const normalized = row.text.toLowerCase();
    if (urls.has(row.url) || snippets.has(normalized) || (hosts.get(host) ?? 0) >= 2) return false;
    urls.add(row.url); snippets.add(normalized); hosts.set(host, (hosts.get(host) ?? 0) + 1);
    return true;
  }).slice(0, MAX_RESULTS);
}
export function researchStatusMessage(status: ResearchStatus): string {
  switch (status) {
    case 'not_configured': return 'Web research requires your Tavily API key in Profile → Tavily Search.';
    case 'invalid_query': return 'Enter a short public search topic without private data, secrets or credential-bearing links.';
    case 'auth': return 'Tavily rejected the configured key. Check the key in Tavily Search.';
    case 'quota': return 'Tavily search quota is exhausted. No alternative provider or AI-only research was used.';
    case 'rate_limit': return 'Tavily rate limited this search. Retry later.';
    case 'timeout': return 'The search timed out. No stale sources were substituted.';
    case 'cancelled': return 'Research cancelled.';
    case 'busy': return 'Too many research requests are active. Try again after they finish.';
    case 'empty': return 'No relevant cited public excerpts were returned. Try a more specific public topic.';
    default: return 'Web research is unavailable. No unsupported research claims were generated.';
  }
}
function failed(status: ResearchStatus): ResearchResult { return {status, sources: [], cached: false}; }
function statusForHttp(code: number): ResearchStatus {
  if (code === 401 || code === 403) return 'auth';
  if (code === 429) return 'rate_limit';
  if ([402,432,433].includes(code)) return 'quota';
  return 'unavailable';
}
async function boundedJson(response: Response): Promise<unknown> {
  const length = Number(response.headers.get('content-length'));
  if (length > MAX_RESPONSE_BYTES || !response.body) { void response.body?.cancel().catch(() => {}); throw new Error('response limit'); }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_RESPONSE_BYTES) throw new Error('response limit');
      chunks.push(next.value);
    }
    return JSON.parse(Buffer.concat(chunks, total).toString('utf8'));
  } finally { void reader.cancel().catch(() => {}); reader.releaseLock(); }
}

export class TavilyPublicResearchProvider implements PublicResearchProvider {
  private cache = new Map<string, { savedAt: number; result: ResearchResult }>();
  private active = new Set<AbortController>();
  private disposed = false;
  constructor(private readonly key: string, private readonly options: { fetch?: typeof fetch; now?: () => number; timeoutMs?: number; current?: () => boolean } = {}) {}
  private now() { return this.options.now?.() ?? Date.now(); }
  private valid() { return !this.disposed && (this.options.current?.() ?? true); }
  getCachedResearch(query: string): ResearchResult | undefined {
    const q = normalizePublicResearchQuery(query);
    if (!q || !this.valid()) return undefined;
    const cached = this.cache.get(q);
    if (!cached) return undefined;
    if (this.now() - cached.savedAt >= RESEARCH_TTL_MS || this.now() < cached.savedAt) { this.cache.delete(q); return undefined; }
    return { ...cached.result, cached: true, sources: cached.result.sources.map(s => ({...s})) };
  }
  dispose() { this.disposed = true; this.cache.clear(); for (const c of this.active) c.abort(); }
  async searchResearch(query: string, options: ResearchSearchOptions = {}): Promise<ResearchResult> {
    const q = normalizePublicResearchQuery(query);
    if (!q) return failed('invalid_query');
    if (!this.valid() || options.signal?.aborted) return failed('cancelled');
    if (!options.refresh) { const cached = this.getCachedResearch(q); if (cached) return cached; }
    if (this.active.size >= MAX_ACTIVE) return failed('busy');
    if (options.refresh) this.cache.delete(q);
    const c = new AbortController(); this.active.add(c);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const onAbort = () => c.abort();
    const deadline = new Promise<ResearchResult>(resolve => {
      const timeout = Math.max(1, Math.min(10000, this.options.timeoutMs ?? 8000));
      timer = setTimeout(() => { timedOut = true; c.abort(); }, timeout);
      c.signal.addEventListener('abort', () => resolve(failed(timedOut ? 'timeout' : 'cancelled')), { once:true });
    });
    options.signal?.addEventListener('abort', onAbort, { once:true });
    if (options.signal?.aborted) c.abort();
    const operation = async (): Promise<ResearchResult> => {
      if (c.signal.aborted || !this.valid()) return failed('cancelled');
      try {
        const response = await (this.options.fetch ?? fetch)('https://api.tavily.com/search', {
          method: 'POST', redirect: 'error', signal: c.signal,
          headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q, search_depth: 'basic', max_results: 8, topic: 'general',
            auto_parameters: false, include_answer: false, include_raw_content: false, include_images: false,
            include_published_date: true }),
        });
        if (c.signal.aborted || !this.valid()) { void response.body?.cancel().catch(()=>{}); return failed('cancelled'); }
        if (response.redirected || (response.url && response.url !== 'https://api.tavily.com/search')) { void response.body?.cancel().catch(()=>{}); return failed('unavailable'); }
        if (!response.ok) { void response.body?.cancel().catch(()=>{}); return failed(statusForHttp(response.status)); }
        const body = await boundedJson(response) as {results?: unknown};
        if (c.signal.aborted || !this.valid()) return failed('cancelled');
        const rows = Array.isArray(body?.results) ? body.results.filter(row => row && ![row.title,row.content,row.text,row.url].some(value => typeof value === 'string' && value.includes(this.key))) : [];
        const sources = rankResearchSources(q, rows, this.now());
        if (!sources.length) return failed('empty');
        return { status: 'ok', sources, cached: false };
      } catch { return failed(c.signal.aborted ? timedOut ? 'timeout' : 'cancelled' : 'unavailable'); }
    };
    try {
      const result = await Promise.race([operation(), deadline]);
      if (c.signal.aborted || !this.valid()) return failed(timedOut ? 'timeout' : 'cancelled');
      if (result.status === 'ok') {
        this.cache.delete(q);
        this.cache.set(q, { savedAt: this.now(), result: { ...result, sources: result.sources.map(s=>({...s})) } });
        while (this.cache.size > MAX_CACHE) this.cache.delete(this.cache.keys().next().value!);
      }
      return result;
    } finally {
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      this.active.delete(c);
    }
  }
  // Compatibility with the existing company-research seam. Explicit callers
  // use searchResearch for typed status and source metadata.
  async search(query: string, options: ResearchSearchOptions = {}): Promise<ResearchSource[]> {
    return (await this.searchResearch(query, options)).sources;
  }
}
