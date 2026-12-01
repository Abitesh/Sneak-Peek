import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useRef, useState } from 'react';
import type { PreparationBriefing } from '../../../electron/session/PreparationBriefing';
import type { PreparationDraft } from '../../../electron/session/SessionPreparationTypes';

type View = Awaited<ReturnType<Window['electronAPI']['getSessionPreparation']>>;

const emptyDraft: PreparationDraft = {
    title: '', company: '', role: '', jobDescription: '', projectIds: [], documentIds: [],
    includeProfile: false, includeModeFiles: false, includeMemory: false, vocabulary: '',
};

export function SessionPreparationDialog({ close, start, starting, startError }: {
    close: () => void; start: (id: string) => void; starting: boolean; startError: string;
}) {
    const [view, setView] = useState<View>();
    const [draft, setDraft] = useState(emptyDraft);
    const [selection, setSelection] = useState('');
    const [status, setStatus] = useState('');
    const [missing, setMissing] = useState<string[]>([]);
    const [events, setEvents] = useState<Awaited<ReturnType<Window['electronAPI']['getUpcomingEvents']>>>();
    const [calendarStatus, setCalendarStatus] = useState('');
    const [calendarBusy, setCalendarBusy] = useState(false);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [briefing, setBriefing] = useState<PreparationBriefing>();
    const [briefingBusy, setBriefingBusy] = useState(false);
    const briefingJob = useRef({ generation: 0, active: false });
    useEffect(() => {
        let active = true;
        const job = briefingJob.current;
        window.electronAPI.getSessionPreparation().then(data => { if (active) setView(data); })
            .catch(() => { if (active) setError('Could not open your local preparation drafts.'); });
        return () => {
            active = false;
            if (job.active) {
                job.active = false;
                job.generation++;
                void window.electronAPI.cancelSessionBriefing().catch(() => {});
            }
        };
    }, []);

    function choose(id: string) {
        const existing = view?.drafts.find(row => row.snapshot.id === id);
        setSelection(id);
        setBriefing(undefined);
        setDraft(existing?.snapshot.draft ?? emptyDraft);
        setStatus(existing?.state ?? '');
        setMissing(existing?.snapshot.missing ?? []);
        setError('');
    }
    function change<K extends keyof PreparationDraft>(key: K, value: PreparationDraft[K]) {
        setDraft(current => ({ ...current, [key]: value }));
        setBriefing(undefined);
        setStatus('');
        setMissing([]);
    }
    function sources(label: string, key: 'projectIds' | 'documentIds', rows: View['projects'], max: number) {
        return <fieldset className="sp-setting-row !block">
            <legend className="font-semibold">{label}</legend>
            {!rows.length && <p>No sources available.</p>}
            <div className="max-h-36 overflow-y-auto space-y-1">
                {rows.map(({ id, name, ready }) => {
                    const selected = draft[key].includes(id);
                    return <label className="flex items-center gap-2" key={id}>
                        <input type="checkbox" checked={selected} disabled={!selected && draft[key].length >= max} onChange={event =>
                            change(key, event.currentTarget.checked ? [...draft[key], id] : draft[key].filter(value => value !== id))} />
                        <span>{name}{ready ? '' : ' · Needs attention'}</span>
                    </label>;
                })}
            </div>
        </fieldset>;
    }
    async function loadEvents() {
        setCalendarBusy(true);
        setCalendarStatus('');
        try {
            const connected = await window.electronAPI.getCalendarStatus();
            if (!connected.connected) { setCalendarStatus('Connect a calendar in Settings to load upcoming events.'); return; }
            const upcoming = await window.electronAPI.getUpcomingEvents();
            setEvents(upcoming);
            if (!upcoming.length) setCalendarStatus('No upcoming events.');
        } catch { setCalendarStatus('Could not load upcoming events.'); }
        finally { setCalendarBusy(false); }
    }
    async function save() {
        if (briefingJob.current.active) return;
        setSaving(true);
        setBriefing(undefined);
        setStatus('');
        setMissing([]);
        setError('');
        try {
            const result = await window.electronAPI.saveSessionPreparation(draft, selection || undefined);
            setSelection(result.snapshot.id);
            setDraft(result.snapshot.draft);
            setStatus(result.state);
            setMissing(result.snapshot.missing);
            setView(await window.electronAPI.getSessionPreparation());
        } catch {
            setError('Could not save the preparation. Your edits are still available.');
        } finally { setSaving(false); }
    }
    async function prepareBriefing(research: boolean) {
        if (!selection || briefingJob.current.active || saving || starting || !['Ready', 'Partially ready'].includes(status)) return;
        const generation = ++briefingJob.current.generation;
        briefingJob.current.active = true;
        setBriefingBusy(true);
        setBriefing(undefined);
        setError('');
        try {
            const result = await window.electronAPI.getSessionBriefing(selection, research);
            if (briefingJob.current.generation !== generation) return;
            if (result.success) setBriefing(result.briefing);
            else setError(result.error);
        } catch {
            if (briefingJob.current.generation === generation) setError('Could not prepare the briefing. Review the saved draft and try again.');
        } finally {
            if (briefingJob.current.generation === generation) {
                briefingJob.current.active = false;
                setBriefingBusy(false);
            }
        }
    }
    function cancelBriefing() {
        briefingJob.current.generation++;
        briefingJob.current.active = false;
        setBriefingBusy(false);
        setBriefing(undefined);
        setError('Preparation cancelled.');
        void window.electronAPI.cancelSessionBriefing().catch(() => {});
    }
    const inputs = [
        ['title', 'Session name', 120], ['company', 'Company', 120], ['role', 'Role', 120],
        ['vocabulary', 'Technical terms for compatible local speech models', 500],
    ] as const;

    return <Dialog.Root open onOpenChange={open => { if (!open && !starting && !saving) close(); }}>
        <Dialog.Portal>
            <Dialog.Overlay className="sp-dialog-overlay" />
            <Dialog.Content className="sp-dialog sp-file-preview max-h-[85vh] overflow-y-auto">
                <Dialog.Title className="text-lg font-semibold">Prepare session</Dialog.Title>
                <Dialog.Description className="text-sm">Choose context and check readiness before starting a session.</Dialog.Description>
                {!view && !error && <p role="status">Loading preparations…</p>}
                {view && <form className="grid gap-3 mt-3" onSubmit={event => { event.preventDefault(); void save(); }}>
                    <label>Draft <select value={selection} onChange={event => choose(event.currentTarget.value)} disabled={saving || starting || briefingBusy}>
                        <option value="">New preparation</option>
                        {view.drafts.map(row => <option key={row.snapshot.id} value={row.snapshot.id}>{row.snapshot.draft.title || 'Untitled preparation'} · {row.state}</option>)}
                    </select></label>
                    <fieldset className="grid gap-3" disabled={saving || starting || briefingBusy}>
                        {inputs.map(([key, label, max]) => <label key={key} className="grid gap-1">{label}
                            <input maxLength={max} value={draft[key]} onChange={event => change(key, event.currentTarget.value)} />
                        </label>)}
                        <label className="grid gap-1">Job description<textarea rows={3} maxLength={6000} value={draft.jobDescription}
                            className="bg-bg-input border border-border-subtle rounded-lg p-2" onChange={event => change('jobDescription', event.currentTarget.value)} /></label>
                        <div className="flex flex-wrap items-center gap-2">
                            <button type="button" className="sp-secondary" onClick={() => void loadEvents()} disabled={calendarBusy}>
                                {calendarBusy ? 'Loading calendar…' : 'Load calendar events'}
                            </button>
                            {calendarStatus && <span role="status">{calendarStatus}</span>}
                            {(draft.calendarEvent || Boolean(events?.length)) && <label>Calendar event
                                <select value={draft.calendarEvent?.id ?? ''} onChange={event => {
                                    const item = events?.find(candidate => candidate.id === event.currentTarget.value);
                                    change('calendarEvent', item ? { id: item.id, title: item.title, startTime: item.startTime } : undefined);
                                }}>
                                    <option value="">None</option>
                                    {draft.calendarEvent && !events?.some(item => item.id === draft.calendarEvent?.id)
                                        && <option value={draft.calendarEvent.id}>{draft.calendarEvent.title}</option>}
                                    {events?.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                                </select>
                            </label>}
                        </div>
                        {sources('Projects', 'projectIds', view.projects, 8)}
                        {sources('Supporting documents', 'documentIds', view.documents, 20)}
                        {([['includeProfile', 'Use current profile and résumé'], ['includeModeFiles', 'Use current mode documents'], ['includeMemory', 'Allow opted-in long-term recall']] as const).map(([key,label]) =>
                            <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={draft[key]}
                                onChange={event => change(key, event.currentTarget.checked)} />{label}</label>)}
                    </fieldset>
                    <dl className="sp-setup-rows">
                        <div><dt>Mode</dt><dd>{view.configuration.modeName || 'Default'}</dd></div>
                        <div><dt>Answer model</dt><dd>{view.configuration.modelId || 'Unavailable'}{view.configuration.provider ? ` · ${view.configuration.provider}` : ''}</dd></div>
                        <div><dt>Speech</dt><dd>{view.configuration.speechProvider} · {view.configuration.speechLanguage}</dd></div>
                        <div><dt>Answer language</dt><dd>{view.configuration.answerLanguage}</dd></div>
                        {view.configuration.answerStyle && <>
                            <div><dt>Answer style</dt><dd>{view.configuration.answerStyle.length} · {view.configuration.answerStyle.format}</dd></div>
                            <div><dt>Code languages</dt><dd>{Object.values(view.configuration.answerStyle.codeLanguages).join(' · ')}</dd></div>
                        </>}
                        <div><dt>Auto Answer</dt><dd>{view.configuration.autoAnswer ? 'On' : 'Off'}</dd></div>
                    </dl>
                    {status && <p role="status">{status === 'Stale' ? 'Stale. Review sources and save again.' : status}</p>}
                    {missing.length > 0 && <ul className="list-disc ps-5">{missing.map((item,index) => <li key={index}>{item}</li>)}</ul>}
                    <section className="grid gap-2" aria-label="Preparation briefing">
                        <h3 className="font-semibold">Preparation briefing</h3>
                        <p className="text-sm">Save the draft first. Build a local checklist and practice questions without model calls. Company research is optional and requires confirmation of the public query.</p>
                        <div className="flex flex-wrap gap-2">
                            <button type="button" className="sp-secondary" disabled={saving || starting || briefingBusy || !selection || !['Ready', 'Partially ready'].includes(status)}
                                onClick={() => void prepareBriefing(false)}>Build local briefing</button>
                            <button type="button" className="sp-secondary" disabled={saving || starting || briefingBusy || !selection || !draft.company.trim() || !['Ready', 'Partially ready'].includes(status)}
                                onClick={() => void prepareBriefing(true)}>Research company</button>
                            {briefingBusy && <button type="button" className="sp-secondary" onClick={cancelBriefing}>Cancel briefing</button>}
                        </div>
                        {briefingBusy && <p role="status">Preparing briefing…</p>}
                        {briefing && <div className="sp-setting-row !block space-y-2">
                            <p>Saved draft checked · {briefing.readySourceCount} ready selected personal sources</p>
                            {briefing.projects.length > 0 && <><h4 className="font-semibold">Selected project references</h4>
                                <ul className="list-disc ps-5">{briefing.projects.map(project => <li key={project.id}>{project.name} · {project.readySources} ready sources · revision {project.revision}{project.commit ? ` · ${project.commit.slice(0, 12)}` : ''}</li>)}</ul></>}
                            <h4 className="font-semibold">Practice questions (local suggestions)</h4>
                            <ol className="list-decimal ps-5">{briefing.questions.map(question => <li key={question}>{question}</li>)}</ol>
                            {briefing.researchError && <p role="status">{briefing.researchError}</p>}
                            {briefing.research && <><h4 className="font-semibold">Public research excerpts{briefing.research.cached ? ' (cached)' : ''}</h4>
                                <p className="text-sm">Search-provider excerpts, not verified page contents. Review the sources before using them. Research stays in this preview; it is not automatically sent to the answer model or saved in the draft.</p>
                                {briefing.research.sources.map(source => <article key={source.id} className="border-t border-border-subtle pt-2 space-y-1 break-words">
                                    <p className="font-semibold">{source.title}</p><p className="text-sm">{source.text}</p>
                                    <p className="text-xs">Provider publication date: {source.publishedAt || 'unknown'} · Retrieved: {source.fetchedAt}</p>
                                    <button type="button" className="sp-secondary" onClick={() => void window.electronAPI.openExternal(source.url)}>Open source</button>
                                </article>)}
                            </>}
                            <p className="text-xs">This is a point-in-time preview. Start still revalidates the saved source selection.</p>
                        </div>}
                    </section>
                    <div className="flex flex-wrap gap-2 justify-end">
                        <Dialog.Close type="button" className="sp-secondary" disabled={saving || starting}>Close</Dialog.Close>
                        <button type="submit" className="sp-secondary" disabled={saving || starting || briefingBusy}>{saving ? 'Saving…' : 'Save preparation'}</button>
                        <button type="button" className="sp-primary" disabled={starting || saving || briefingBusy || !selection || !['Ready','Partially ready'].includes(status)}
                            onClick={() => start(selection)}>{starting ? 'Starting…' : status === 'Partially ready' ? 'Start with ready sources' : 'Start prepared session'}</button>
                    </div>
                </form>}
                {(error || startError) && <p className="sp-error" role="alert">{error || startError}</p>}
            </Dialog.Content>
        </Dialog.Portal>
    </Dialog.Root>;
}
