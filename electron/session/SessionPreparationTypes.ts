import type { SessionPreferences } from './SessionPreferences';

export interface PreparationDraft {
    title: string;
    company: string;
    role: string;
    jobDescription: string;
    projectIds: string[];
    documentIds: string[];
    includeProfile: boolean;
    includeModeFiles: boolean;
    includeMemory: boolean;
    vocabulary: string;
    calendarEvent?: { id: string; title: string; startTime: string };
}

export interface PreparedProject {
    id: string;
    name: string;
    revision: number;
    commit?: string;
    sourceIds: string[];
    ready: boolean;
}
export interface PreparedDocument { id: string; name: string; version: string; ready: boolean }
interface PreparationConfiguration {
    modeId: string;
    modeName: string;
    modelId: string;
    provider?: string;
    modelConfigured?: boolean;
    answerStyle?: Pick<SessionPreferences, "format" | "length" | "codeLanguages">;
    autoAnswer?: boolean;
    retention?: string;
    speechProvider: string;
    speechLanguage: string;
    answerLanguage: string;
    preferencesVersion: string;
}
export interface PreparationInventory {
    configuration: PreparationConfiguration;
    projects: PreparedProject[];
    documents: PreparedDocument[];
    profile: Record<string, string>;
    modeFiles?: Record<string, string>;
}

export interface PreparedSessionSnapshot {
    version: 1;
    id: string;
    preparedAt: string;
    draft: PreparationDraft;
    configuration: PreparationConfiguration;
    projects: PreparedProject[];
    sourceVersions: Record<string, string>;
    profileVersions: Record<string, string>;
    modeFileVersions?: Record<string, string>;
    missing: string[];
}

export interface PreparationResult {
    snapshot: PreparedSessionSnapshot;
    state: 'Ready' | 'Partially ready' | 'Stale';
}

export interface PreparationView {
    drafts: PreparationResult[];
    configuration: PreparationConfiguration;
    projects: Array<Pick<PreparedProject, 'id' | 'name' | 'ready'>>;
    documents: Array<Pick<PreparedDocument, 'id' | 'name' | 'ready'>>;
}
