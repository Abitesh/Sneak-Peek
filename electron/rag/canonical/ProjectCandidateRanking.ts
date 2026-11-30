import type { RagSearchResult } from '../storage/RagStorageTypes';

// Only used for an explicitly scoped project. Query words rather than FTS
// syntax; preserve names and technical terms, and never add unrequested terms.
const QUESTION_WORDS = new Set('a an the and or not is are was were be been what which who when where why how do does did can could would should will please tell me my our your this that these those it its of to in on for from with by about explain'.split(' '));
export function projectLexicalTerms(query: string): string[] {
  const words = String(query).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  return [...new Set(words.filter(word => word.length > 1 && !QUESTION_WORDS.has(word)))].slice(0, 32);
}

/** Fair candidate scheduling before the existing cross-encoder. Scores and
 * admission policy are unchanged; this is NOT a second relevance score. */
export function interleaveProjectCandidates(lexical: readonly RagSearchResult[], vector: readonly RagSearchResult[], united: readonly RagSearchResult[]): RagSearchResult[] {
  const byId = new Map(united.map(hit => [hit.chunk.id, hit]));
  const ordered: RagSearchResult[] = [];
  for (let i = 0; i < Math.max(lexical.length, vector.length); i++) {
    for (const candidate of [lexical[i], vector[i]]) {
      if (!candidate) continue;
      const hit = byId.get(candidate.chunk.id);
      if (hit) { ordered.push(hit); byId.delete(candidate.chunk.id); }
    }
  }
  return [...ordered, ...byId.values()];
}
