import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { onSourceChange, sourceChangeEpoch } from '../personalKnowledge/SourceChangeEpoch';

/** Completed retrieval only. No shared promises, answer text or provider calls. */
export class ProjectRetrievalCache<T> {
  private entries = new Map<string, {at: number; value: T}>();
  private unsubscribe: () => void;
  hits = 0;
  misses = 0;
  constructor(private db: Database.Database, private maxEntries = 64, private ttlMs = 120_000) {
    this.unsubscribe = onSourceChange(() => this.entries.clear());
  }
  dispose() {this.entries.clear(); this.unsubscribe();}
  isAvailable(ids: readonly string[]): boolean | undefined {
    try {
      const rows = this.db.prepare(`SELECT id,file_type FROM personal_files WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as any[];
      if(rows.length !== new Set(ids).size || rows.some(row=>row.file_type!=='project')) return false;
      if(!this.db.prepare("SELECT 1 FROM sqlite_master WHERE name='project_knowledge_sources'").get()) return true;
      const linked=this.db.prepare(`SELECT s.file_id,p.enabled,p.index_state FROM project_knowledge_sources s LEFT JOIN project_knowledge p ON p.id=s.project_id WHERE s.file_id IN (${ids.map(() => '?').join(',')})`).all(...ids) as any[];
      return ids.every(id=>!linked.some(row=>row.file_id===id)||linked.some(row=>row.file_id===id&&row.enabled&&row.index_state==='Ready'));
    } catch {return undefined;}
  }
  /** Fresh SQLite state, not a previously captured project selection. */
  key(ids: readonly string[], requestKey: unknown): string | undefined {
    if (!ids.length || ids.length > 128) return undefined;
    try {
      const files = this.db.prepare(`SELECT id,content_hash,updated_at,file_type FROM personal_files WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).all(...ids) as any[];
      if (files.length !== new Set(ids).size || files.some(file => file.file_type !== 'project')) return undefined;
      const hasProjects = this.db.prepare("SELECT 1 FROM sqlite_master WHERE name='project_knowledge_sources'").get();
      const availability = hasProjects ? this.db.prepare(`SELECT s.file_id,p.id,p.enabled,p.revision,p.index_state FROM project_knowledge_sources s LEFT JOIN project_knowledge p ON p.id=s.project_id WHERE s.file_id IN (${ids.map(() => '?').join(',')}) ORDER BY s.file_id,p.id`).all(...ids) as any[] : [];
      for (const id of ids) {
        const linked = availability.filter(row => row.file_id === id);
        if (linked.length && !linked.some(row => row.enabled && row.index_state === 'Ready')) return undefined;
      }
      const hasSnapshots=this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_repository_snapshots'").get();
      const parents=[...new Set(availability.map(row=>row.id).filter(Boolean))];
      const snapshots=hasSnapshots&&parents.length?this.db.prepare(`SELECT project_id,manifest_json FROM project_repository_snapshots WHERE project_id IN (${parents.map(()=>'?').join(',')}) ORDER BY project_id`).all(...parents).map((row:any)=>[row.project_id,createHash('sha256').update(row.manifest_json).digest('hex')]):[];
      const hasCanonical = this.db.prepare("SELECT 1 FROM sqlite_master WHERE name='rag_documents'").get();
      const revisions = hasCanonical ? this.db.prepare(`SELECT d.source_id,d.current_revision_id,d.deleted_at,d.content_hash,d.updated_at,
        s.status,s.chunk_count,s.embedded_chunk_count,s.updated_at AS status_updated_at
        FROM rag_documents d LEFT JOIN rag_canonical_index_status s ON s.document_id=d.id AND s.revision_id=d.current_revision_id
        WHERE d.source_type='personal' AND d.source_id IN (${ids.map(() => '?').join(',')}) ORDER BY d.source_id`).all(...ids) : [];
      const hasIndexStatus = this.db.prepare("SELECT 1 FROM sqlite_master WHERE name='rag_index_status'").get();
      const indexStatus = hasIndexStatus ? this.db.prepare(`SELECT * FROM rag_index_status WHERE source_type='personal' AND document_id IN (${ids.map(() => '?').join(',')}) ORDER BY document_id`).all(...ids) : [];
      return createHash('sha256').update(JSON.stringify([sourceChangeEpoch(), requestKey, files, availability, snapshots, revisions, indexStatus])).digest('hex');
    } catch {return undefined;} // Incomplete startup inventories are never cached.
  }
  get(key: string | undefined): T | undefined {
    if (!key) return undefined;
    const entry = this.entries.get(key);
    if (entry && Date.now() - entry.at <= this.ttlMs) {
      this.hits++; this.entries.delete(key); this.entries.set(key, entry);
      return structuredClone(entry.value);
    }
    this.entries.delete(key); this.misses++; return undefined;
  }
  put(key: string, value: T) {
    this.entries.delete(key);
    this.entries.set(key, {at: Date.now(), value: structuredClone(value)});
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
  }
}
