/** Explicit, pre-session briefing. Never called by answer planning or capture. */
import { companyResearchQuery, researchStatusMessage, type PublicResearchProvider, type ResearchResult } from '../services/PublicResearch';
import type { PreparedSessionSnapshot } from './SessionPreparationTypes';

export interface PreparationBriefing {
    draftId: string;
    preparedAt: string;
    role: string;
    company: string;
    projects: Array<{ id: string; name: string; revision: number; commit?: string; readySources: number }>;
    readySourceCount: number;
    missing: string[];
    questions: string[];
    research?: ResearchResult;
    researchQuery?: string;
    researchError?: string;
}
export type PreparationBriefingResponse = { success: true; briefing: PreparationBriefing } | { success: false; error: string };

const TOPICS: Array<[RegExp, string]> = [
    [/\b(?:sql|postgres(?:ql)?|mysql|database[s]?)\b/i, 'Explain how you would model data, query it efficiently and protect consistency.'],
    [/\b(?:rest|api[s]?|backend|microservices?)\b/i, 'Walk through a service request, including validation, errors and security.'],
    [/\b(?:python|java|typescript|javascript|c\+\+|coding)\b/i, 'Explain a language-specific trade-off with a small, correct code example.'],
    [/\b(?:algorithm[s]?|data structures|complexity|dsa)\b/i, 'Solve a representative data-structure problem and justify its time and space complexity.'],
    [/\b(?:react|frontend|ui|web)\b/i, 'Explain state management, accessibility and how you would test a user interaction.'],
    [/\b(?:cloud|docker|kubernetes|deployment|devops|ci\/cd)\b/i, 'Describe how you would deploy, observe and recover a service.'],
    [/\b(?:machine learning|ml|ai|data science)\b/i, 'Explain how you would evaluate a model and detect unreliable results.'],
];

/** Local prompts are practice suggestions, not claims about the employer or user. */
export function buildPreparationBriefing(snapshot: PreparedSessionSnapshot): PreparationBriefing {
    const { draft } = snapshot;
    const topics = `${draft.role}\n${draft.jobDescription}`;
    const questions = [
        'Give a concise introduction relevant to the selected role or meeting purpose.',
        'Explain one relevant decision, the evidence for it, and a trade-off you considered.',
        ...TOPICS.filter(([pattern]) => pattern.test(topics)).map(([, question]) => question),
    ];
    if (snapshot.projects.length) questions.push('Choose a selected project. Walk through its implementation and distinguish your own documented contribution from the team’s work.');
    if (draft.company) questions.push('What would you like to clarify about the company, team and role? Verify public facts before using them.');
    return {
        draftId: snapshot.id, preparedAt: snapshot.preparedAt, role: draft.role, company: draft.company,
        projects: snapshot.projects.map(project => ({ id: project.id, name: project.name, revision: project.revision, commit: project.commit,
            readySources: project.sourceIds.filter(id => Object.hasOwn(snapshot.sourceVersions, id)).length })),
        readySourceCount: Object.keys(snapshot.sourceVersions).length,
        missing: [...snapshot.missing], questions: questions.slice(0, 10),
    };
}

interface JobPorts {
    load: () => PreparedSessionSnapshot;
    resolveProvider: () => PublicResearchProvider | null;
    confirm: (query: string, signal: AbortSignal) => Promise<boolean>;
    ownerAlive: () => boolean;
}
const stopped = (): PreparationBriefingResponse => ({ success: false, error: 'Preparation cancelled or changed. Review the saved draft and try again.' });

/** Per-renderer ownership with no persistent search excerpts or second answer pipeline.
 * The exact saved snapshot is checked after consent and again before release.
 * A local briefing never resolves a provider or requests consent. */
export class PreparationBriefingJobs {
    private jobs = new Map<number, AbortController>();
    cancel(owner: number) { this.jobs.get(owner)?.abort(); this.jobs.delete(owner); }
    async run(owner: number, research: boolean, ports: JobPorts): Promise<PreparationBriefingResponse> {
        this.cancel(owner);
        if (this.jobs.size >= 2) return { success: false, error: 'Another preparation is active. Try again later.' };
        const controller = new AbortController();
        this.jobs.set(owner, controller);
        try {
            if (!ports.ownerAlive()) return stopped();
            const snapshot = ports.load();
            const identity = JSON.stringify(snapshot);
            const current = () => {
                if (controller.signal.aborted || this.jobs.get(owner) !== controller || !ports.ownerAlive()) return false;
                try { return JSON.stringify(ports.load()) === identity; } catch { return false; }
            };
            const briefing = buildPreparationBriefing(snapshot);
            if (!research) return current() ? { success: true, briefing } : stopped();
            // Only the saved public company field is used. Never include JD,
            // role, calendar, profile, project names, documents or memory.
            const query = companyResearchQuery(snapshot.draft.company);
            if (!query) return { success: true, briefing: { ...briefing, researchError: 'Enter and save a public company name before researching.' } };
            const provider = ports.resolveProvider();
            if (!provider) return { success: true, briefing: { ...briefing, researchError: researchStatusMessage('not_configured') } };
            if (!await ports.confirm(query, controller.signal) || !current() || ports.resolveProvider() !== provider) return stopped();
            const result = await provider.searchResearch(query, { signal: controller.signal });
            if (!current() || ports.resolveProvider() !== provider) return stopped();
            if (result.status !== 'ok' || !result.sources.length) {
                return { success: true, briefing: { ...briefing, researchError: researchStatusMessage(result.status === 'ok' ? 'empty' : result.status) } };
            }
            return { success: true, briefing: { ...briefing, researchQuery: query, research: result } };
        } catch {
            return { success: false, error: 'Preparation is unavailable or stale. Review sources and save again.' };
        } finally {
            if (this.jobs.get(owner) === controller) this.jobs.delete(owner);
        }
    }
}
