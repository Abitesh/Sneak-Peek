import { interleaveProjectCandidates } from './ProjectCandidateRanking';
import type { RagSearchResult } from '../storage/RagStorageTypes';
import type { CanonicalRagStorage } from './CanonicalRagStorage';
import { toLegacyRagSearchResult } from './CanonicalRagReadAdapter';
import { fuseRanked } from '../../intelligence/RrfFusion';
import { isRagRrfFusionEnabled } from '../../intelligence/intelligenceFlags';

export interface CanonicalRagReadRequest {
  query: string;
  sourceType: 'meeting' | 'mode' | 'personal';
  sourceId?: string;
  sourceIds?: readonly string[];
  fileType?: string;
  ownerId?: string;
  scopeId?: string;
  limit: number;
  queryEmbedding?: readonly number[];
  embeddingSpaceId?: string;
  fallback: () => Promise<RagSearchResult[]>;
}

export interface CanonicalRagReadResult {
  results: RagSearchResult[];
  usedCanonical: boolean;
  fallbackReason: 'disabled' | 'empty' | 'error' | null;
}

/**
 * Production Phase 8 read-authority boundary.
 *
 * Canonical lexical storage is attempted first. Change 26 may add a vector
 * search in one embedding space when RAGManager supplies a query embedding.
 * An empty canonical result falls back to the existing source reader.
 * Vector failures keep lexical hits. The fallback is source-local.
 *
 * This class does not write, gate, or mutate either backend.
 * Scoped project candidate scheduling preserves both lexical and vector ranks
 * for the existing reranker; other reads keep union order unless RRF is on.
 */
export class CanonicalRagReadService {
  constructor(private readonly storage: CanonicalRagStorage) {}

  async readSource(request: CanonicalRagReadRequest): Promise<CanonicalRagReadResult> {
    const query = String(request.query ?? '').trim();
    if (!query) {
      return { results: [], usedCanonical: true, fallbackReason: null };
    }

    // An explicitly empty source allowlist is a denied scope, not a signal to
    // search the unscoped legacy reader. Never invoke either backend here.
    if (request.sourceIds !== undefined && request.sourceIds.length === 0) {
      return { results: [], usedCanonical: false, fallbackReason: null };
    }

    let fallbackReason: 'empty' | 'error' = 'empty';
    try {
      const limit = Math.max(1, Math.min(200, Number(request.limit) || 1));
      const lexicalResults = await this.storage.searchLexical(query, {
        sourceType: request.sourceType,
        sourceId: request.sourceId,
        scopeId: request.scopeId,
        ...(request.sourceIds !== undefined ? { sourceIds: request.sourceIds } : {}),
        ...(request.fileType !== undefined ? { fileType: request.fileType } : {}),
        ...(request.ownerId !== undefined ? { ownerId: request.ownerId } : {}),
        limit,
      });
      let merged = this.mergeCanonicalHits(lexicalResults.map(toLegacyRagSearchResult), []);

      if (request.queryEmbedding && request.embeddingSpaceId) {
        try {
          const vectorResults = this.storage.searchVector(request.queryEmbedding, {
            embeddingSpaceId: request.embeddingSpaceId,
            sourceType: request.sourceType,
            sourceId: request.sourceId,
            scopeId: request.scopeId,
            ...(request.sourceIds !== undefined ? { sourceIds: request.sourceIds } : {}),
            ...(request.fileType !== undefined ? { fileType: request.fileType } : {}),
            ...(request.ownerId !== undefined ? { ownerId: request.ownerId } : {}),
            limit,
          }).map((hit) => {
            const result = toLegacyRagSearchResult({
              chunk: hit.chunk,
              document: hit.document,
              score: -hit.distance,
            });
            const { lexicalScore: _lexicalScore, ...vectorResult } = result;
            return { ...vectorResult, semanticScore: -hit.distance };
          });
          merged = this.mergeCanonicalHits(merged, vectorResults, request.sourceType === 'personal' && request.fileType === 'project' && (request.sourceId !== undefined || request.sourceIds !== undefined));
        } catch {
          // Retrieval errors can embed private question/document text.
          console.warn(`[CanonicalRagRead] ${request.sourceType} canonical vector read failed; keeping lexical hits`);
        }
      }

      if (merged.length > 0) {
        return {
          results: merged,
          usedCanonical: true,
          fallbackReason: null,
        };
      }

    } catch (_error) {
      // Do not log raw SQLite/provider error messages: they can include
      // private query or document content.
      console.warn(`[CanonicalRagRead] ${request.sourceType} canonical read failed; using source-local fallback`);
      fallbackReason = 'error';
    }

    // Outside the canonical try/catch: a failing fallback must propagate to
    // RetrievalCoordinator as a failure, never execute twice or masquerade as
    // an empty canonical result.
    const fallbackResults = await request.fallback();
    const allowedIds = request.sourceIds === undefined ? null : new Set(request.sourceIds);
    const scopedFallback = fallbackResults.filter((hit) => {
      if ((allowedIds || request.fileType !== undefined || request.ownerId !== undefined)
        && hit.source?.sourceType !== request.sourceType) return false;
      if (allowedIds && !allowedIds.has(String(hit.source?.id ?? ''))) return false;
      if (request.fileType !== undefined && hit.source?.metadata?.fileType !== request.fileType) return false;
      if (request.ownerId !== undefined) {
        const metadata = hit.source?.metadata;
        if (metadata?.ownerId !== request.ownerId && metadata?.canonicalOwnerId !== request.ownerId) return false;
      }
      return true;
    });
    return { results: scopedFallback, usedCanonical: false, fallbackReason };
  }

  private mergeCanonicalHits(lexical: RagSearchResult[], vector: RagSearchResult[], scopedProject = false): RagSearchResult[] {
    const united = unionCanonicalHits(lexical, vector);
    if (!isRagRrfFusionEnabled()) return scopedProject && vector.length ? interleaveProjectCandidates(lexical, vector, united) : united;
    return mergeCanonicalHitsByRrf(lexical, vector, united);
  }
}

function unionCanonicalHits(lexical: RagSearchResult[], vector: RagSearchResult[]): RagSearchResult[] {
  const byId = new Map<string, RagSearchResult>();
  for (const hit of lexical) byId.set(hit.chunk.id, hit);
  for (const hit of vector) {
    const existing = byId.get(hit.chunk.id);
    if (existing) {
      byId.set(hit.chunk.id, { ...existing, semanticScore: hit.semanticScore });
    } else {
      byId.set(hit.chunk.id, hit);
    }
  }
  return [...byId.values()];
}

function rankedItems(results: RagSearchResult[]): Array<{ id: string; text: string }> {
  return results
    .filter((hit) => Boolean(hit.chunk?.id) && typeof hit.chunk?.text === 'string' && hit.chunk.text.trim())
    .map((hit) => ({ id: hit.chunk.id, text: hit.chunk.text }));
}

function mergeCanonicalHitsByRrf(
  lexical: RagSearchResult[],
  vector: RagSearchResult[],
  united: RagSearchResult[],
): RagSearchResult[] {
  const { fused } = fuseRanked([
    { source: 'lexical', items: rankedItems(lexical) },
    { source: 'vector', items: rankedItems(vector) },
  ]);
  if (fused.length === 0) return united;
  const byId = new Map(united.filter((hit) => hit.chunk?.id).map((hit) => [hit.chunk.id, hit]));
  const out: RagSearchResult[] = [];
  const seen = new Set<string>();
  for (const item of fused) {
    const hit = byId.get(item.id);
    if (!hit) continue;
    seen.add(item.id);
    out.push({ ...hit, rrfScore: item.rrfScore });
  }
  for (const hit of united) {
    if (!hit.chunk?.id || seen.has(hit.chunk.id)) continue;
    out.push(hit);
  }
  return out;
}
