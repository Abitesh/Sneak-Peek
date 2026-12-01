import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { MEMORY_CATEGORIES, type RetainedMemoryEntry, type RetainedMemoryInput } from './RetainedMemoryTypes';

const MAX_ENTRIES = 200;
const DAY_MS = 86_400_000;
const COMMON = new Set(['what', 'about', 'were', 'from', 'with', 'that', 'this', 'your', 'their', 'have', 'which', 'project', 'memory', 'saved', 'remember']);
const terms = (value: string) => [...new Set((value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? [])
  .filter(term => !COMMON.has(term)))].slice(0, 20);
const fold = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
type MemoryRow = Omit<RetainedMemoryEntry, 'available'> & { sourceRevision?: string; supersededRevision?: number };
interface Authority {
  enabled(): boolean;
  projectRevision(id: string): string | undefined;
  meetingRevision(id: string): string | undefined;
}
const SELECT = `SELECT id, category, topic, content AS text, project_id AS projectId, meeting_id AS meetingId,
  source_revision AS sourceRevision, created_at AS createdAt, updated_at AS updatedAt, expires_at AS expiresAt,
  last_access_at AS lastAccessAt, expiry_days AS expiresInDays, revision, superseded_revision AS supersededRevision
  FROM retained_memory`;

function boundedText(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error('Enter a valid memory topic and note.');
  return value.trim();
}

/** Durable entries explicitly confirmed by the user, on the existing SQLite connection. */
export class RetainedMemoryStore {
  constructor(private readonly db: Database.Database, private readonly authority: Authority, private readonly now = Date.now) {
    db.exec(`CREATE TABLE IF NOT EXISTS retained_memory (
      id TEXT PRIMARY KEY, category TEXT NOT NULL, topic TEXT NOT NULL, topic_key TEXT NOT NULL,
      content TEXT NOT NULL, project_id TEXT, meeting_id TEXT, source_revision TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_access_at INTEGER, expires_at INTEGER NOT NULL,
      expiry_days INTEGER NOT NULL, revision INTEGER NOT NULL, superseded_revision INTEGER
    )`);
  }

  get enabled(): boolean { return this.authority.enabled(); }

  list(): RetainedMemoryEntry[] {
    return this.rows().map(({ sourceRevision, supersededRevision, ...row }) => {
      const available = this.authorized({ ...row, sourceRevision }) && row.expiresAt > this.now();
      return { ...row, available, text: available ? row.text : '', topic: available ? row.topic : 'Unavailable memory' };
    });
  }

  save(input: RetainedMemoryInput): RetainedMemoryEntry {
    if (!this.enabled) throw new Error('Enable saved memory before adding or correcting a record.');
    if (!input || !MEMORY_CATEGORIES.includes(input.category) || ![30, 90, 365].includes(input.expiresInDays)) {
      throw new Error('Choose a memory category and retention period.');
    }
    const topic = boundedText(input.topic, 120);
    const content = boundedText(input.text, 600);
    if (/-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:sk-(?:proj-)?[\w-]{20,}|gh[pousr]_[\w]{24,}|AKIA[A-Z0-9]{16})\b/.test(`${topic} ${content}`)) {
      throw new Error('Remove credentials before saving a memory.');
    }
    const projectId = input.projectId ? boundedText(input.projectId, 200) : null;
    const meetingId = input.meetingId ? boundedText(input.meetingId, 200) : null;
    if (projectId && meetingId || input.category === 'project-reference' && !projectId || input.category === 'meeting-decision' && !meetingId) {
      throw new Error('Choose the source needed by this memory category.');
    }
    const sourceRevision = projectId ? this.authority.projectRevision(projectId) : meetingId ? this.authority.meetingRevision(meetingId) : null;
    if ((projectId || meetingId) && !sourceRevision) throw new Error('The linked source is unavailable.');
    const now = this.now();
    return this.db.transaction(() => {
      this.prune(now);
      const topicKey = fold(topic);
      const duplicate = this.db.prepare(`${SELECT} WHERE category = ? AND topic_key = ? AND project_id IS ? AND meeting_id IS ?`)
        .get(input.category, topicKey, projectId, meetingId) as MemoryRow | undefined;
      const existing = input.id ? this.db.prepare(`${SELECT} WHERE id = ?`).get(input.id) as MemoryRow | undefined : duplicate;
      if (input.id && (!existing || !this.authorized(existing))) throw new Error('The original memory is no longer available.');
      if (existing && ((existing.projectId ?? null) !== projectId || (existing.meetingId ?? null) !== meetingId)) {
        throw new Error('Save a new memory to associate a different source.');
      }
      if (input.id && duplicate && duplicate.id !== input.id) throw new Error('A memory already exists for this topic and source.');
      const id = existing?.id ?? randomUUID();
      const expiresAt = now + input.expiresInDays * DAY_MS;
      const revision = (existing?.revision ?? 0) + 1;
      this.db.prepare(`INSERT INTO retained_memory
        (id, category, topic, topic_key, content, project_id, meeting_id, source_revision, created_at, updated_at,
         expires_at, expiry_days, revision, superseded_revision) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET category=excluded.category, topic=excluded.topic, topic_key=excluded.topic_key,
        content=excluded.content, source_revision=excluded.source_revision, updated_at=excluded.updated_at, last_access_at=NULL,
        expires_at=excluded.expires_at, expiry_days=excluded.expiry_days, revision=excluded.revision, superseded_revision=excluded.superseded_revision`)
        .run(id, input.category, topic, topicKey, content, projectId, meetingId, sourceRevision ?? null,
          existing?.createdAt ?? now, now, expiresAt, input.expiresInDays, revision, existing?.revision ?? null);
      this.db.prepare('DELETE FROM retained_memory WHERE id IN (SELECT id FROM retained_memory ORDER BY updated_at DESC, rowid DESC LIMIT -1 OFFSET ?)').run(MAX_ENTRIES);
      return { id, category: input.category, topic, text: content, projectId: projectId ?? undefined, meetingId: meetingId ?? undefined,
        createdAt: existing?.createdAt ?? now, updatedAt: now, expiresAt, expiresInDays: input.expiresInDays, revision, available: true };
    })();
  }

  recall(query: string, scope: { projectId?: string; meetingId?: string; signal?: AbortSignal } = {}): RetainedMemoryEntry[] {
    if (!this.enabled || scope.signal?.aborted || query.length > 500) return [];
    const queryTerms = terms(query);
    if (!queryTerms.length) return [];
    const now = this.now();
    const deadline = performance.now() + 30;
    this.prune(now);
    const rows = this.db.prepare(`${SELECT} WHERE project_id IS ? AND meeting_id IS ? ORDER BY updated_at DESC LIMIT ?`)
      .all(scope.projectId ?? null, scope.meetingId ?? null, MAX_ENTRIES) as MemoryRow[];
    const candidates = rows.map(row => {
      const name = new Set(terms(row.topic)), words = new Set(terms(row.text));
      const score = queryTerms.reduce((total, token) => total + (name.has(token) ? 3 : words.has(token) ? 1 : 0), 0);
      return { row, score };
    }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || b.row.updatedAt - a.row.updatedAt);
    const results: RetainedMemoryEntry[] = [];
    const seen = new Set<string>();
    for (const { row } of candidates) {
      if (scope.signal?.aborted || performance.now() > deadline || !this.enabled) break;
      const key = fold(row.text);
      if (seen.has(key) || !this.authorized(row) || performance.now() > deadline) continue;
      seen.add(key);
      this.db.prepare('UPDATE retained_memory SET last_access_at=? WHERE id=?').run(now, row.id);
      const { sourceRevision: _source, supersededRevision: _old, ...entry } = row;
      results.push({ ...entry, lastAccessAt: now, available: true });
      if (results.length === 4) break;
    }
    return results;
  }

  remove(id: string): void { this.db.prepare('DELETE FROM retained_memory WHERE id=?').run(id); }
  clear(): void { this.db.prepare('DELETE FROM retained_memory').run(); }

  private prune(now: number): void { this.db.prepare('DELETE FROM retained_memory WHERE expires_at <= ?').run(now); }
  private rows(): MemoryRow[] {
    this.prune(this.now());
    return this.db.prepare(`${SELECT} ORDER BY updated_at DESC, rowid DESC LIMIT ?`).all(MAX_ENTRIES) as MemoryRow[];
  }
  private authorized(row: MemoryRow): boolean {
    if (row.projectId) return Boolean(row.sourceRevision && row.sourceRevision === this.authority.projectRevision(row.projectId));
    if (row.meetingId) return Boolean(row.sourceRevision && row.sourceRevision === this.authority.meetingRevision(row.meetingId));
    return true;
  }
}
