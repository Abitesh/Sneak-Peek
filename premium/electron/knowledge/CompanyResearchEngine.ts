/**
 * CompanyResearchEngine - Premium Implementation
 * 
 * Performs company research using search providers to gather intelligence
 * about companies mentioned in job descriptions or interviews.
 */

import { companyResearchQuery, rankResearchSources, RESEARCH_TTL_MS, type ResearchSource } from '../../../electron/services/PublicResearch';

export interface CompanyResearch {
  companyName: string;
  description?: string;
  industry?: string;
  size?: string;
  founded?: number;
  website?: string;
  culture?: string[];
  technologies?: string[];
  locations?: string[];
  recentNews?: string[];
  glassdoorRating?: number;
  linkedinFollowers?: number;
}

export interface ResearchResult {
  company: string;
  research: CompanyResearch;
  sources?: string[];
  timestamp?: string;
  confidence?: number;
  sourceExcerpts?: ResearchSource[];
}

/**
 * Search for company information using provided search provider
 */
/**
 * A search provider is optional and untrusted: cap foreground latency even if
 * its network operation never completes. AbortSignal is passed to providers
 * that support cancellation; late results are ignored and never cached.
 */
export interface CompanyResearchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_COMPANY_RESEARCH_TIMEOUT_MS = 2500;

export async function searchCompanyInfo(
  companyName: string,
  searchProvider: any,
  options: CompanyResearchOptions = {},
): Promise<ResearchResult | null> {
  if (!companyName || !searchProvider || typeof searchProvider.search !== 'function') {
    return null;
  }

  if (options.signal?.aborted) return null;
  const controller = new AbortController();
  const timeoutMs = Number.isFinite(options.timeoutMs)
    ? Math.max(1, Math.min(15000, Math.floor(options.timeoutMs!)))
    : DEFAULT_COMPANY_RESEARCH_TIMEOUT_MS;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let onParentAbort: (() => void) | undefined;

  try {
    const query = companyResearchQuery(companyName);
    if (!query) return null;
    const abortPromise = new Promise<null>((resolve) => {
      if (options.signal) {
        onParentAbort = () => { controller.abort(); resolve(null); };
        options.signal.addEventListener('abort', onParentAbort, { once: true });
        if (options.signal.aborted) onParentAbort();
      }
    });
    const deadline = new Promise<null>((resolve) => {
      timeout = setTimeout(() => { controller.abort(); resolve(null); }, timeoutMs);
    });
    const search = Promise.resolve().then(() => {
      if (controller.signal.aborted) return null;
      return searchProvider.search(query, { signal: controller.signal });
    });
    const results = await Promise.race([search, deadline, abortPromise]);
    if (controller.signal.aborted || !Array.isArray(results)) return null;

    // Only cited search hits may ground company claims. A provider returning
    // an unsourced snippet, malformed row or local/file URL is not evidence.
    const cited = rankResearchSources(query, results);
    return companyResultFromSources(companyName, cited);
  } catch {
    return null;
  } finally {
    if (timeout) clearTimeout(timeout);
    if (onParentAbort) options.signal?.removeEventListener('abort', onParentAbort);
  }
}

/** Observed snippet terms are not verified employer facts. Keep citations attached. */
export function companyResultFromSources(companyName: string, cited: ResearchSource[]): ResearchResult | null {
  if (!cited.length) return null;
  return {
    company: companyName,
    research: { companyName, description: cited[0].text.slice(0,500), technologies: extractTechnologies(cited) },
    sources: cited.map(row => row.url), timestamp: cited[0].fetchedAt,
    sourceExcerpts: cited.map(row => ({...row})),
  };
}

/**
 * Extract technologies from search results
 */
function extractTechnologies(results: any[]): string[] {
  const tech: Set<string> = new Set();

  const techKeywords = [
    'python', 'javascript', 'java', 'go', 'rust', 'c++',
    'react', 'angular', 'vue', 'node.js', 'django', 'flask',
    'kubernetes', 'docker', 'aws', 'gcp', 'azure',
    'postgresql', 'mongodb', 'redis', 'elasticsearch',
    'machine learning', 'ai', 'nlp', 'cv', 'tensorflow', 'pytorch'
  ];

  for (const result of results || []) {
    const text = (result.text || '').toLowerCase();
    for (const keyword of techKeywords) {
      if (new RegExp(`(?:^|[^\\p{L}\\p{N}_])${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}\\p{N}_])`, 'u').test(text)) {
        tech.add(keyword);
      }
    }
  }

  return Array.from(tech);
}

export class CompanyResearchEngine {
  private cache = new Map<string, {result: ResearchResult; savedAt: number}>();
  private provider: unknown;
  private epoch = 0;

  /**
   * Research a company with caching
   */
  async research(
    companyName: string,
    searchProvider: any,
    useCache: boolean = true,
    options: CompanyResearchOptions = {},
  ): Promise<ResearchResult | null> {
    if (searchProvider !== this.provider) { this.clearCache(); this.provider = searchProvider; }
    if (options.signal?.aborted || !searchProvider) return null;
    const epoch = this.epoch;
    const cached = useCache ? this.getCached(companyName) : undefined;
    if (cached) return cached;

    const result = await searchCompanyInfo(companyName, searchProvider, options);

    if (epoch !== this.epoch || options.signal?.aborted) return null;
    if (result && useCache) {
      this.cache.set(companyName, { result: structuredClone(result), savedAt: Date.now() });
      while (this.cache.size > 32) this.cache.delete(this.cache.keys().next().value!);
    }
    return result;
  }

  /**
   * Clear research cache
   */
  clearCache(): void {
    this.epoch++; this.cache.clear();
  }

  /**
   * Get cached research result
   */
  getCached(companyName: string): ResearchResult | undefined {
    const entry = this.cache.get(companyName);
    if (!entry) return undefined;
    if (Date.now() - entry.savedAt >= RESEARCH_TTL_MS || Date.now() < entry.savedAt) { this.cache.delete(companyName); return undefined; }
    return structuredClone(entry.result);
  }
}

export default CompanyResearchEngine;
