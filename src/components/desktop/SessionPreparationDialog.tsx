import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useState } from 'react';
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
    useEffect(() => {
        let active = true;
        window.electronAPI.getSessionPreparation().then(data => { if (active) setView(data); })
            .catch(() => { if (active) setError('Could not open your local preparation drafts.'); });
        return () => { active = false; };
    }, []);

    function choose(id: string) {
        const existing = view?.drafts.find(row => row.snapshot.id === id);
        setSelection(id);
        setDraft(existing?.snapshot.draft ?? emptyDraft);
        setStatus(existing?.state ?? '');
        setMissing(existing?.snapshot.missing ?? []);
        setError('');
    }
    function change<K extends keyof PreparationDraft>(key: K, value: PreparationDraft[K]) {
        setDraft(current => ({ ...current, [key]: value }));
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
        setSaving(true);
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
                    <label>Draft <select value={selection} onChange={event => choose(event.currentTarget.value)} disabled={saving || starting}>
                        <option value="">New preparation</option>
                        {view.drafts.map(row => <option key={row.snapshot.id} value={row.snapshot.id}>{row.snapshot.draft.title || 'Untitled preparation'} · {row.state}</option>)}
                    </select></label>
                    <fieldset className="grid gap-3" disabled={saving || starting}>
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
                    <div className="flex flex-wrap gap-2 justify-end">
                        <Dialog.Close type="button" className="sp-secondary" disabled={saving || starting}>Close</Dialog.Close>
                        <button type="submit" className="sp-secondary" disabled={saving || starting}>{saving ? 'Saving…' : 'Save preparation'}</button>
                        <button type="button" className="sp-primary" disabled={starting || saving || !selection || !['Ready','Partially ready'].includes(status)}
                            onClick={() => start(selection)}>{starting ? 'Starting…' : status === 'Partially ready' ? 'Start with ready sources' : 'Start prepared session'}</button>
                    </div>
                </form>}
                {(error || startError) && <p className="sp-error" role="alert">{error || startError}</p>}
            </Dialog.Content>
        </Dialog.Portal>
    </Dialog.Root>;
}
