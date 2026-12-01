import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { buildActiveProfileContext } from '../llm/ActiveProfileContext';
import { getProjectKnowledgeManager } from '../projects/ProjectKnowledgeManager';
import { getPersonalKnowledgeManager } from '../personalKnowledge';
import { DatabaseManager } from '../db/DatabaseManager';
import { SettingsManager } from '../services/SettingsManager';
import { routeGenerationProviders, type ProviderRouteOptions } from '../llm/ProviderRouter';
import type { PreparationDraft, PreparationInventory, PreparedSessionSnapshot, PreparationView, PreparationResult } from './SessionPreparationTypes';
export type { PreparedSessionSnapshot } from './SessionPreparationTypes';
import { SessionPreferencesStore } from './SessionPreferencesStore';

function text(input: unknown, max: number): string {
    return typeof input === 'string' ? input.trim().slice(0, max) : '';
}
function ids(input: unknown, max: number): string[] {
    if (!Array.isArray(input)) return [];
    return [...new Set(input.filter(id => typeof id === 'string' && /^[\w.:-]{1,200}$/.test(id)))].slice(0, max);
}
function normalize(input: unknown): PreparationDraft {
    const data = input && typeof input === 'object' ? input as Partial<PreparationDraft> : {};
    const event = data.calendarEvent;
    const calendarEvent = event && typeof event === 'object' && text(event.id, 200) && Number.isFinite(Date.parse(event.startTime))
        ? { id: text(event.id, 200), title: text(event.title, 120), startTime: new Date(event.startTime).toISOString() } : undefined;
    return {
        calendarEvent, title: text(data.title, 120), company: text(data.company, 120), role: text(data.role, 120),
        jobDescription: text(data.jobDescription, 6000), projectIds: ids(data.projectIds, 8),
        documentIds: ids(data.documentIds, 20), vocabulary: text(data.vocabulary, 500),
        includeProfile: data.includeProfile === true, includeModeFiles: data.includeModeFiles === true,
        includeMemory: data.includeMemory === true,
    };
}

export function modeReferenceVersions(files: readonly { id: string; content: string }[]): Record<string, string> {
    return Object.fromEntries(files.map(file => [String(file.id), createHash('sha256').update(file.content).digest('hex')]));
}

export function preparedProjects(snapshot: PreparedSessionSnapshot, current: readonly PreparationInventory['projects'][number][]) {
    const projects = new Map(current.map(project => [project.id, project]));
    return snapshot.projects.flatMap(expected => {
        const actual = projects.get(expected.id);
        if (!actual?.ready || actual.revision !== expected.revision || actual.commit !== expected.commit) return [];
        return [{ ...expected, sourceIds: expected.sourceIds.filter(id => actual.sourceIds.includes(id)) }];
    });
}

export function preparedSources(snapshot: PreparedSessionSnapshot, current: Pick<PreparationInventory, 'documents' | 'projects'>): Set<string> {
    const versions = new Map(current.documents.filter(item => item.ready).map(item => [item.id, item.version]));
    const linked = new Set(current.projects.flatMap(project => project.sourceIds));
    const authorized = new Set(snapshot.draft.documentIds.filter(id => !linked.has(id)));
    for (const project of preparedProjects(snapshot, current.projects)) {
        for (const id of project.sourceIds) authorized.add(id);
    }
    return new Set([...authorized].filter(id => versions.has(id) && versions.get(id) === snapshot.sourceVersions[id]));
}

export class SessionPreparationStore {
    constructor(private readonly db: Database.Database, private readonly inventory: () => PreparationInventory) {
        db.exec('CREATE TABLE IF NOT EXISTS session_preparations (id TEXT PRIMARY KEY, prepared_at TEXT NOT NULL, snapshot_json TEXT NOT NULL)');
    }
    getView(): PreparationView {
        const inventory = this.inventory();
        const rows = this.db.prepare('SELECT snapshot_json FROM session_preparations ORDER BY prepared_at DESC, rowid DESC LIMIT 8').all() as Array<{ snapshot_json: string }>;
        return {
            drafts: rows.flatMap(({ snapshot_json }) => {
                const snapshot = this.decode(snapshot_json);
                return snapshot ? [snapshot] : [];
            }).map(snapshot => ({
                snapshot, state: this.status(snapshot, inventory),
            })),
            configuration: inventory.configuration,
            projects: inventory.projects.map(({ id, name, ready }) => ({ id, name, ready })),
            documents: inventory.documents.filter(doc => !inventory.projects.some(project => project.sourceIds.includes(doc.id)))
                .map(({ id, name, ready }) => ({ id, name, ready })),
        };
    }
    save(value: unknown, existingId?: string): PreparationResult {
        const inventory = this.inventory(), draft = normalize(value);
        const snapshot: PreparedSessionSnapshot = {
            version: 1, id: existingId && this.get(existingId) ? existingId : randomUUID(),
            draft, preparedAt: new Date().toISOString(), configuration: structuredClone(inventory.configuration),
            projects: inventory.projects.filter(project => draft.projectIds.includes(project.id) && project.ready)
                .map(project => ({ ...project, sourceIds: [...project.sourceIds] })),
            sourceVersions: {}, profileVersions: draft.includeProfile ? { ...inventory.profile } : {},
            modeFileVersions: draft.includeModeFiles ? { ...inventory.modeFiles } : {}, missing: [],
        };
        const linked = new Set(inventory.projects.flatMap(project => project.sourceIds));
        const sourceIds = new Set(snapshot.projects.flatMap(project => project.sourceIds));
        for (const id of draft.documentIds) if (!linked.has(id)) sourceIds.add(id);
        for (const doc of inventory.documents) if (doc.ready && sourceIds.has(doc.id)) snapshot.sourceVersions[doc.id] = doc.version;
        for (const id of draft.projectIds) if (!snapshot.projects.some(project => project.id === id)) snapshot.missing.push('A selected project needs attention.');
        if ([...sourceIds].some(id => !Object.hasOwn(snapshot.sourceVersions, id)) || draft.documentIds.some(id => linked.has(id))) {
            snapshot.missing.push('A selected document is unavailable or still indexing.');
        }
        if (draft.includeProfile && !Object.keys(snapshot.profileVersions).length) snapshot.missing.push('The selected profile has no ready sources.');
        if (draft.includeModeFiles && !Object.keys(snapshot.modeFileVersions ?? {}).length) snapshot.missing.push('The selected mode has no reference files.');
        if (!inventory.configuration.modelId || inventory.configuration.modelConfigured === false) {
            snapshot.missing.push('Configure the selected answer model to generate answers.');
        }
        this.db.transaction(() => {
            this.db.prepare('INSERT INTO session_preparations VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET prepared_at=excluded.prepared_at, snapshot_json=excluded.snapshot_json')
                .run(snapshot.id, snapshot.preparedAt, JSON.stringify(snapshot));
            this.db.prepare('DELETE FROM session_preparations WHERE id NOT IN (SELECT id FROM session_preparations ORDER BY prepared_at DESC, rowid DESC LIMIT 8)').run();
        })();
        return { snapshot, state: this.status(snapshot, inventory) };
    }
    private get(id: string): PreparedSessionSnapshot | undefined {
        const row = this.db.prepare('SELECT snapshot_json FROM session_preparations WHERE id = ?').get(id) as { snapshot_json: string } | undefined;
        return row ? this.decode(row.snapshot_json) : undefined;
    }
    private decode(value: string): PreparedSessionSnapshot | undefined {
        try {
            const snapshot = JSON.parse(value) as PreparedSessionSnapshot;
            return snapshot?.version === 1 && snapshot.draft && snapshot.configuration && Array.isArray(snapshot.projects)
                && Array.isArray(snapshot.missing) && snapshot.sourceVersions && snapshot.profileVersions ? snapshot : undefined;
        } catch { return undefined; }
    }
    private status(snapshot: PreparedSessionSnapshot, inventory: PreparationInventory): 'Ready' | 'Partially ready' | 'Stale' {
        const current = inventory.configuration, frozen = snapshot.configuration;
        if (current.modeId !== frozen.modeId || current.modelId !== frozen.modelId ||
            current.speechProvider !== frozen.speechProvider || current.speechLanguage !== frozen.speechLanguage ||
            current.answerLanguage !== frozen.answerLanguage || current.provider !== frozen.provider ||
            current.modelConfigured !== frozen.modelConfigured || current.preferencesVersion !== frozen.preferencesVersion) return 'Stale';
        if (snapshot.draft.includeModeFiles && (!snapshot.modeFileVersions ||
            Object.entries(snapshot.modeFileVersions).some(([id, version]) => inventory.modeFiles?.[id] !== version))) return 'Stale';
        const available = preparedSources(snapshot, inventory);
        if (Object.keys(snapshot.sourceVersions).some(id => !available.has(id))) return 'Stale';
        if (snapshot.projects.some(project => !inventory.projects.some(p => p.id === project.id && p.ready && p.revision === project.revision && p.commit === project.commit))) return 'Stale';
        if (Object.entries(snapshot.profileVersions).some(([id, version]) => inventory.profile[id] !== version)) return 'Stale';
        return snapshot.missing.length ? 'Partially ready' : 'Ready';
    }
    start(id: string): PreparedSessionSnapshot {
        const snapshot = this.get(id);
        if (!snapshot || this.status(snapshot, this.inventory()) === 'Stale') {
            throw new Error('This preparation is stale. Review the sources and save it again.');
        }
        return snapshot;
    }
}

export function readPreparationSources() {
    const projectManager = getProjectKnowledgeManager();
    const projects = projectManager.list().map(project => ({
        id: project.id, name: project.name, revision: project.revision, commit: project.repositoryCommit,
        sourceIds: project.sources.map(source => source.id), ready: project.enabled && project.indexState === 'Ready',
    }));
    const documents = getPersonalKnowledgeManager().listFiles().map((file: import('../personalKnowledge/PersonalKnowledgeManager').PersonalFileRecord) => ({
        id: file.id, name: file.fileName, version: file.updatedAt, ready: file.indexStatus === 'done' && projectManager.isSourceAvailable(file.id),
    }));
    return { projects, documents };
}

export function sessionPreparationStore(helper: { getCurrentModelId(): string; getSneakPeekGenerationRouteOptions(): ProviderRouteOptions | null;
    getKnowledgeOrchestrator?(): Parameters<typeof buildActiveProfileContext>[0] }) {
    const db = DatabaseManager.getInstance().getDb();
    if (!db) throw new Error('Session preparation is unavailable while the local store is offline.');
    const { CredentialsManager } = require('../services/CredentialsManager') as typeof import('../services/CredentialsManager');
    const { ModesManager } = require('../services/ModesManager') as typeof import('../services/ModesManager');
    return new SessionPreparationStore(db, () => {
        const { favorites: _favorites, ...prefs } = new SessionPreferencesStore(db).get();
        const settings = SettingsManager.getInstance();
        const autoAnswer = settings.get('autoAnswerEnabled') ?? false;
        const retention = settings.get('meetingRetention') ?? 'forever';
        const route = helper.getSneakPeekGenerationRouteOptions();
        const modelConfigured = route ? routeGenerationProviders(route).length > 0 : false;
        const credentials = CredentialsManager.getInstance(), modes = ModesManager.getInstance();
        const mode = modes.getActiveMode();
        const modeFiles = mode ? modeReferenceVersions(modes.getReferenceFiles(mode.id)) : {};
        const { activeResume, activeJD } = buildActiveProfileContext(helper.getKnowledgeOrchestrator?.());
        const profile: Record<string, string> = {};
        for (const doc of [activeResume, activeJD]) if (doc) profile[doc.sourceId] = doc.documentHash;
        return { ...readPreparationSources(), profile, modeFiles, configuration: {
            modeId: mode?.id ?? '', modeName: mode?.name ?? '', modelId: helper.getCurrentModelId(),
            provider: route?.preferredProvider, modelConfigured, autoAnswer, retention,
            answerStyle: { format: prefs.format, length: prefs.length, codeLanguages: prefs.codeLanguages },
            speechProvider: credentials.getSttProvider(), speechLanguage: credentials.getSttLanguage(),
            answerLanguage: credentials.getAiResponseLanguage(),
            preferencesVersion: createHash('sha256').update(JSON.stringify({ prefs, autoAnswer, retention })).digest('hex'),
        } };
    });
}
