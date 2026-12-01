import { createHash } from 'node:crypto';
import { isAssistantTurn } from './TranscriptNormalizer';

export interface ActionReviewSource {
    id: string;
    title: string;
    transcript?: Array<{ speaker: string; text: string; timestamp: number; origin?: string }>;
}
export interface ActionReviewEvidence { speaker: string; timestamp: number; quote: string }
export interface ActionReviewItem {
    kind: 'action' | 'decision' | 'question';
    text: string;
    owner: string | null;
    deadline: string | null;
    status: 'stated' | 'open' | 'completed' | 'cancelled' | 'review';
    evidence: ActionReviewEvidence[];
}
export interface MeetingActionReview {
    meetingId: string;
    version: string;
    items: ActionReviewItem[];
    warnings: string[];
    report: string;
    followUpDraft: string;
}

const MAX_ROWS = 2000;
const LIMIT_ERROR = 'Transcript exceeds the local action-review limit. No partial review was produced.';
const MAX_CHARS = 600_000;
const MAX_ITEMS = 60;
const MAX_SEGMENT = 1000;
const keyOf = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
const remote = /^(interviewer|them|other|system|audio|unknown|speaker(?:[_ ]\d+)?|participant(?:[_ ]\d+)?)$/i;
const nonName = /^(we|you|they|he|she|it|the|this|that|everyone|someone|team|anyone|nobody|maybe|perhaps|hopefully|please|tomorrow|today)(?:\s|$)/i;
const uncertain = /\b(?:if|unless|maybe|might|perhaps|probably|could|would|should|not|never|no longer|hypothetical|example|suppose)\b/i;
// Retain the deadline as spoken. Never resolve a relative date or infer a timezone.
const due = /\s+by\s+((?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?(?:\s+(?:UTC|GMT|IST|PST|PDT|EST|EDT|CET|CEST|[+-]\d{2}:\d{2}))?)?)$/i;

function ownerOf(actor: string, speaker: string): string | null {
    if (actor === 'I') return /^(user|me)$/i.test(speaker) ? 'Me (microphone)' : null;
    return nonName.test(actor) ? null : actor;
}
function displaySpeaker(raw: string): string {
    if (/^(user|me)$/i.test(raw)) return 'Microphone (me)';
    return remote.test(raw) ? 'Remote/unknown speaker' : raw;
}
function observation(text: string, speaker: string): { item: Omit<ActionReviewItem, 'evidence'>; corrected: boolean } | null {
    // Supported literal clauses only, not multi-sentence paraphrase or inferred commitments.
    if (/^["'“‘>`]/.test(text) || /[\n\r;"“”]/.test(text) || /\?/.test(text) && !/^Open question:\s/i.test(text)) return null;
    const line = text.replace(/[.!?]$/, '').trim()
        .replace(/^I['’]ll\s+/, 'I will ')
        .replace(/^((?:I|We|You|[A-Z][a-z]{1,30}(?: [A-Z][a-z]{1,30})?))\s+won['’]t\s+/, '$1 will not ');
    if (/[.!?]\s+[A-Z]/.test(line)) return null;
    const labelled = /^(Decision|Open question|Action):\s+(.+)$/i.exec(line);
    if (labelled) {
        const label = labelled[1].toLowerCase();
        if (label !== 'open question' && uncertain.test(labelled[2])) return null;
        const kind = label === 'decision' ? 'decision' : label === 'action' ? 'action' : 'question';
        const match = kind === 'action' ? due.exec(labelled[2]) : null;
        const body = match ? labelled[2].slice(0, match.index).trim() : labelled[2];
        if (!body || body.length > 500) return null;
        return { item: { kind, text: body, owner: null, deadline: match?.[1] ?? null, status: kind === 'action' ? 'open' : 'stated' }, corrected: false };
    }
    const decided = /^(?:We decided to|We agreed to)\s+(.+)$/i.exec(line);
    if (decided && !uncertain.test(decided[1])) return { item: { kind: 'decision', text: decided[1], owner: null, deadline: null, status: 'stated' }, corrected: false };
    const action = /^(I|We|You|[A-Z][a-z]{1,30}(?: [A-Z][a-z]{1,30})?)\s+(will no longer|will not|will|completed:|cancelled:|canceled:)\s+(.+)$/.exec(line);
    if (!action) return null;
    const actor = action[1];
    if (nonName.test(actor) && !/^(We|You)$/.test(actor)) return null;
    const verb = action[2];
    const corrected = /\s+instead$/i.test(action[3]);
    const body = action[3].replace(/\s+instead$/i, '');
    if (uncertain.test(body) || /\b(?:and then|or|but|will|won['’]t|completed:)\b/i.test(body)) return null;
    const match = due.exec(body);
    const task = (match ? body.slice(0, match.index) : body).trim();
    // Unparsed date/compound clauses are preserved as text, never promoted to a deadline.
    if (!task || task.length > 500 || /^(?:be|have been|not|never|probably|maybe)\b/i.test(task)) return null;
    const status = verb === 'will' ? 'open' : verb === 'completed:' ? 'completed' : 'cancelled';
    return { item: { kind: 'action', text: task, owner: ownerOf(actor, speaker), deadline: match?.[1] ?? null, status }, corrected };
}

/** Explicit, local saved-transcript review. No generated summary is used as evidence. */
export function buildMeetingActionReview(source: ActionReviewSource): MeetingActionReview {
    const rows = source.transcript ?? [];
    if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw new Error(LIMIT_ERROR);
    let chars = 0;
    for (const row of rows) {
        if (typeof row?.text === 'string') chars += row.text.length;
        if (typeof row?.speaker === 'string') chars += row.speaker.length;
        if (typeof row?.origin === 'string') chars += row.origin.length;
        if (chars > MAX_CHARS) throw new Error(LIMIT_ERROR);
    }
    if (typeof source.title !== 'string' || source.title.length > 2000) throw new Error(LIMIT_ERROR);
    const version = createHash('sha256').update(JSON.stringify([source.id, source.title, rows])).digest('hex');
    const warnings = ['Literal transcript observations only. Review wording, speakers and current commitments before use. Unrecognized or ambiguous speech is not resolved automatically.'];
    const groups = new Map<string, ActionReviewItem>();
    const actionsByTask = new Map<string, ActionReviewItem[]>();
    const seen = new Set<string>();
    let omitted = false;
    // The saved-source query orders by timestamp/id. Stable ordering also handles imported fixtures.
    const sorted = [...rows].sort((a,b) => (a?.timestamp ?? 0) - (b?.timestamp ?? 0));
    for (const row of sorted) {
        if (isAssistantTurn(row)) continue;
        if (!row || typeof row.text !== 'string' || typeof row.speaker !== 'string' || !row.speaker.trim()) { omitted = true; continue; }
        if (!Number.isFinite(row.timestamp) || row.timestamp < 0 || row.text.length > MAX_SEGMENT) { omitted = true; continue; }
        if (row.speaker.length > 200) { omitted = true; continue; }
        const eventKey = JSON.stringify([row.speaker, row.timestamp, row.text]);
        if (seen.has(eventKey)) continue;
        seen.add(eventKey);
        const parsed = observation(row.text.trim(), row.speaker.trim());
        if (!parsed) continue;
        const { item, corrected } = parsed;
        const evidence = { speaker: displaySpeaker(row.speaker.trim()), timestamp: row.timestamp, quote: row.text };
        // Never collapse two unknown owners merely because remote audio was mixed.
        const taskKey = keyOf(item.text);
        const key = JSON.stringify([item.kind, item.owner ?? (item.kind === 'action' ? `unknown@${row.timestamp}:${groups.size}` : ''), taskKey]);
        const prior = groups.get(key);
        // A mixed/unknown actor cannot resolve someone else's commitment. If
        // another observation could refer to that same task, require review.
        const related = item.kind === 'action' ? actionsByTask.get(taskKey) ?? [] : [];
        for (const other of related) {
            if (other === prior || (other.owner && item.owner)) continue;
            if (other.status === 'open') other.status = 'review';
            if (item.status === 'open') item.status = 'review';
        }
        if (!prior) {
            // An isolated negation/cancellation is not an open task. Keep it for review.
            const entry = { ...item, evidence: [evidence] };
            groups.set(key, entry);
            if (item.kind === 'action') { related.push(entry); actionsByTask.set(taskKey, related); }
            continue;
        }
        if (item.status === 'review') prior.status = 'review';
        if (prior.evidence.some(e => e.quote === evidence.quote && e.timestamp === evidence.timestamp && e.speaker === evidence.speaker)) continue;
        if (prior.evidence.length >= 8) { omitted = true; prior.status = 'review'; continue; }
        const last = prior.evidence[prior.evidence.length - 1];
        prior.evidence.push(evidence);
        if (item.kind !== 'action') continue;
        if (last.timestamp === evidence.timestamp && (prior.status !== item.status || (item.deadline && prior.deadline && keyOf(item.deadline) !== keyOf(prior.deadline)))) { prior.status = 'review'; continue; }
        if (item.status === 'cancelled' || item.status === 'completed') {
            // An explicit terminal statement for the same literal task/owner wins;
            // conflicting terminal states are retained as review-required.
            prior.status = prior.status === 'open' || prior.status === item.status ? item.status : 'review';
        } else if (prior.status !== 'open') {
            prior.status = 'review'; // do not silently reopen a completed/cancelled task
        } else if (item.deadline && prior.deadline && keyOf(item.deadline) !== keyOf(prior.deadline)) {
            if (corrected) prior.deadline = item.deadline;
            else prior.status = 'review';
        } else if (item.deadline) prior.deadline = item.deadline;
    }
    if (omitted) warnings.push('Some transcript segments or repeated observations exceeded review bounds. Confirm task status in the full transcript.');
    if (groups.size > MAX_ITEMS) warnings.push(`Only the first ${MAX_ITEMS} observations are displayed. Review the full transcript.`);
    const items = [...groups.values()].slice(0, MAX_ITEMS);
    if (omitted) for (const item of items) if (item.kind === 'action' && item.status === 'open') item.status = 'review';
    if (!items.length) warnings.push('No supported explicit decisions, commitments or open-question labels were detected. This does not prove there were none.');
    const lines = items.flatMap(item => [
        `${item.kind.toUpperCase()} · ${item.status}: ${item.text}${item.kind === 'action' ? ` | Owner: ${item.owner ?? 'Not established'} | Due (as stated): ${item.deadline ?? 'Not established'}` : ''}`,
        ...item.evidence.map(e => `  [${e.timestamp} ms] ${e.speaker}: ${e.quote}`),
    ]);
    const report = [`Meeting action review: ${source.title}`, ...warnings, '', ...lines].join('\n');
    // The draft is not a factual verification; it requests confirmation, omits terminal/ambiguous tasks.
    const pending = omitted || groups.size > MAX_ITEMS ? [] : items.filter(item => item.kind === 'action' && item.status === 'open');
    const decisions = omitted || groups.size > MAX_ITEMS ? [] : items.filter(item => item.kind === 'decision');
    const followUpDraft = pending.length || decisions.length ? [
        'Draft — review before sharing', 'Hi everyone,', 'Please confirm these observations from our meeting:',
        ...decisions.map(item => `- Decision to confirm: ${item.text}`),
        ...pending.map(item => `- Action to confirm: ${item.text}; owner: ${item.owner ?? 'please confirm'}; due: ${item.deadline ?? 'please confirm'}.`),
        'Please correct any wording, ownership or deadlines before we treat these as agreed.',
    ].join('\n') : '';
    return { meetingId: source.id, version, items, warnings, report, followUpDraft };
}

/** Read exact current saved meeting; copying requires the displayed version to still match. */
export function readMeetingActionReview(id: unknown, expectedVersion: unknown, read: (id: string) => ActionReviewSource | null) {
    if (typeof id !== 'string' || !id.trim() || id.length > 200 || (expectedVersion !== undefined && (typeof expectedVersion !== 'string' || !/^[a-f0-9]{64}$/.test(expectedVersion)))) return { success: false as const, error: 'Invalid meeting review request.' };
    try {
        const meeting = read(id);
        if (!meeting || meeting.id !== id) return { success: false as const, error: 'Saved meeting is no longer available.' };
        const value = buildMeetingActionReview(meeting);
        if (expectedVersion !== undefined && value.version !== expectedVersion) return { success: false as const, error: 'The meeting changed. Refresh the action review before copying.' };
        return { success: true as const, value };
    } catch (error) {
        return { success: false as const, error: error instanceof Error && error.message === LIMIT_ERROR ? error.message : 'Could not read the saved meeting action review.' };
    }
}

/** Read only the exact local meeting and transcript, never summary/usage or other meetings. */
interface ActionReviewDatabase {
    prepare(sql: string): { get(...args: any[]): unknown; all(...args: any[]): unknown[] };
    transaction<T>(fn: () => T): () => T;
}
export function loadMeetingActionReviewSource(db: ActionReviewDatabase | null, id: string): ActionReviewSource | null {
    if (!db) throw new Error('Saved meeting database unavailable.');
    return db.transaction(() => {
        const meeting = db.prepare('SELECT id, title FROM meetings WHERE id = ?').get(id) as { id: string; title: string } | undefined;
        if (!meeting) return null;
        const size = db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(COALESCE(length(CAST(content AS BLOB)), 0) + COALESCE(length(CAST(speaker AS BLOB)), 0)), 0) AS bytes FROM transcripts WHERE meeting_id = ?`).get(id) as { count: number; bytes: number };
        if (!size || size.count > MAX_ROWS || size.bytes > MAX_CHARS) throw new Error(LIMIT_ERROR);
        const transcript = db.prepare('SELECT speaker, content AS text, timestamp_ms AS timestamp FROM transcripts WHERE meeting_id = ? ORDER BY timestamp_ms ASC, id ASC LIMIT ?').all(id, MAX_ROWS + 1) as NonNullable<ActionReviewSource['transcript']>;
        return { ...meeting, transcript };
    })();
}

/** A version-bound, explicit copy. Read and write are synchronous on the main process. */
export function copyMeetingActionReview(id: unknown, expectedVersion: unknown, kind: unknown, read: (id: string) => ActionReviewSource | null, write: (text: string) => void) {
    if (typeof expectedVersion !== 'string' || (kind !== 'report' && kind !== 'followUpDraft')) return { success: false as const, error: 'Invalid meeting review copy request.' };
    const result = readMeetingActionReview(id, expectedVersion, read);
    if (!result.success) return result;
    const text = result.value[kind];
    if (!text) return { success: false as const, error: 'No supported follow-up draft is available.' };
    try { write(text); return { success: true as const }; }
    catch { return { success: false as const, error: 'Could not copy the current meeting review.' }; }
}
