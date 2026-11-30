import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { buildProjectSourceChunks } from './RepositoryEvidence';
import { parseGitHubRepository, safeRepositoryPath } from './GitHubProjectImporter';
import type { RepositoryIndexEntry, RepositoryIndexSnapshot } from './RepositoryIndexPlan';

/** Internal import authority. Never deserialize this from renderer fields. */
export interface RepositoryProvenance {
  url: string;
  entry: RepositoryIndexEntry;
}
export const repositoryBodyHash = (text: string) => createHash('sha256').update(text.replace(/\r\n?/g, '\n').trim()).digest('hex');
/** Bind the actual released excerpt, not just its caller-supplied line labels.
 * JSON array keeps field order stable across legacy/canonical storage adapters. */
export function repositoryChunkProof(text: string, metadata: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify([text, metadata.repositoryPath, metadata.repositoryCommit,
    metadata.repositoryBlob, metadata.lineStart, metadata.lineEnd, metadata.columnStart, metadata.columnEnd,
    metadata.sourceCategory, metadata.symbol, metadata.truncated])).digest('hex');
}
const SHA = /^[a-f0-9]{40}$/i;
const SHA256 = /^[a-f0-9]{64}$/i;
const isPositiveInt = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
function validEntry(entry: RepositoryIndexEntry, sourceId: string): boolean {
  return !!entry && entry.sourceId === sourceId && !!entry.path && safeRepositoryPath(entry.path)
    && SHA.test(entry.anchorCommit) && SHA.test(entry.blob) && SHA256.test(entry.excerptHash);
}

/** The persisted per-file import record, not README markers, owns provenance. */
export function readRepositoryProvenance(db: Database.Database, sourceId: string): RepositoryProvenance | undefined {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_repository_snapshots'").get()) return;
  const rows = db.prepare(`SELECT r.manifest_json FROM project_repository_snapshots r
    JOIN project_knowledge_sources s ON s.project_id=r.project_id
    WHERE s.file_id=? AND s.kind='repository' AND s.owned=1`).all(sourceId) as Array<{manifest_json:string}>;
  if (rows.length !== 1) return;
  try {
    const snapshot = JSON.parse(rows[0].manifest_json) as RepositoryIndexSnapshot;
    if (snapshot.accessRevoked || !SHA.test(snapshot.commit)) return;
    const url = parseGitHubRepository(snapshot.url).url;
    const matches = snapshot.entries.filter(e => validEntry(e, sourceId));
    if (matches.length !== 1) return;
    const entry=matches[0];
    const file=db.prepare('SELECT content_hash FROM personal_files WHERE id=?').get(sourceId) as {content_hash:string}|undefined;
    if (!file || !entry.indexedContentHash || file.content_hash!==entry.indexedContentHash) return;
    return {url, entry};
  } catch { /* malformed record grants no provenance */ }
}

function verifiedLocator(metadata: Record<string, unknown>, provenance: RepositoryProvenance | undefined, text?: string): string | undefined {
  if (!provenance) return;
  const {entry,url}=provenance;
  if (!validEntry(entry, entry.sourceId) || metadata.repositoryPath !== entry.path || metadata.repositoryBlob !== entry.blob
    || metadata.repositoryCommit !== entry.anchorCommit || !isPositiveInt(metadata.lineStart) || !isPositiveInt(metadata.lineEnd)
    || metadata.lineStart > metadata.lineEnd || typeof text !== 'string'
    || !Array.isArray(entry.chunkProofs) || entry.chunkProofs.length>16000
    || !entry.chunkProofs.includes(repositoryChunkProof(text,metadata))) return;
  return `${parseGitHubRepository(url).url}/blob/${entry.anchorCommit}/${entry.path.split('/').map(encodeURIComponent).join('/')}#L${metadata.lineStart}-L${metadata.lineEnd}`;
}

/** Preserve unverified structural labels for search, but never mint a GitHub locator from them. */
export function constrainRepositoryMetadata(metadata: Record<string, unknown>, provenance?: RepositoryProvenance, text?: string): Record<string, unknown> {
  const hasMarkers = metadata.repositoryOrigin === 'verified-import' || metadata.repositoryFlowObservation !== undefined || metadata.repositoryPath !== undefined || metadata.repositoryCommit !== undefined || metadata.repositoryBlob !== undefined
    || (typeof metadata.sourceLocator === 'string' && /^https:\/\/github\.com\//i.test(metadata.sourceLocator));
  if (!hasMarkers) return metadata;
  const locator=verifiedLocator(metadata,provenance,text);
  if (locator) return {...metadata,repositoryOrigin:'verified-import',sourceLocator:locator};
  const {repositoryPath,repositoryCommit:_commit,repositoryBlob:_blob,sourceLocator:_locator,lineStart,lineEnd,columnStart,columnEnd,repositoryFlowObservation:_flow,...rest}=metadata;
  return {...rest, repositoryOrigin:'user-supplied-or-unverified', ...(typeof repositoryPath==='string'?{unverifiedRepositoryPath:repositoryPath}:{}),
    ...(isPositiveInt(lineStart)?{excerptLineStart:lineStart}:{}), ...(isPositiveInt(lineEnd)?{excerptLineEnd:lineEnd}:{})};
}

/** Validate the complete normalized per-file body before assigning trusted locations. */
export function validateRepositoryBody(text: string, sourceId: string, provenance?: RepositoryProvenance): void {
  if (provenance && (!validEntry(provenance.entry,sourceId) || provenance.entry.bodyHash !== repositoryBodyHash(text))) {
    throw new Error('Repository source text does not match its verified import. Refresh GitHub before indexing.');
  }
}
export function buildIndexedProjectChunks(text: string, sourceId: string, provenance?: RepositoryProvenance) {
  validateRepositoryBody(text,sourceId,provenance);
  return buildProjectSourceChunks(text).map(chunk => {
    const metadata = constrainRepositoryMetadata(chunk.metadata ?? {},provenance,chunk.text);
    if (provenance && metadata.repositoryOrigin !== 'verified-import') throw new Error('Repository source locations do not match the verified import.');
    if (metadata.repositoryOrigin === 'user-supplied-or-unverified') {
      // The parser's synthetic commit header is not source text. Replace it, not the supplied excerpt.
      const lines=chunk.text.split('\n');
      if (lines[2]?.startsWith('Commit: ')) lines[2]='User-supplied excerpt; repository, revision and original line locations are not verified.';
      return {...chunk,text:lines.join('\n'),metadata};
    }
    return {...chunk,metadata};
  });
}
