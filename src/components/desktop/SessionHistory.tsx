import { createPortal } from 'react-dom';
import { SearchMatch } from './SearchMatch';
import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, CalendarDays, FileText, LoaderCircle, MoreHorizontal, Search, X } from 'lucide-react';
import { generateMeetingPDF } from '../../utils/pdfGenerator';
import { fuzzyScore } from './CommandPalette';
import { WorkspaceHeading } from './DesktopShell';

export interface SessionRow {
    id: string;
    title: string;
    date: string;
    duration: string;
    summary: string;
    source?: string;
    summaryStatus?: string;
    detailedSummary?: { overview?: string; keyPoints?: string[] };
}

function formatDate(date: string) {
    const parsed = new Date(date);
    return Number.isNaN(+parsed) ? date : parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function SessionHistory({ home, sessions, loading, error, query, onQuery, onOpen, onAll, onStart, onPrepare, onRefresh, active, starting, startError, revision }: {
    home: boolean; sessions: SessionRow[]; loading: boolean; error: string; query: string;
    onQuery: (query: string) => void; onOpen: (session: SessionRow) => void; onAll: () => void;
    onStart: () => void; onPrepare: () => void; onRefresh: () => void; active: boolean; starting?: boolean; startError?: string; revision: number;
}) {
    const [source, setSource] = useState('');
    const [dateRange, setDateRange] = useState('');
    const [sort, setSort] = useState('new');
    const [limit, setLimit] = useState(30);
    const [menu, setMenu] = useState<{ id: string; x: number; y: number; above: boolean; trigger: HTMLButtonElement } | null>(null);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [operation, setOperation] = useState<{ type: 'rename' | 'delete'; session: SessionRow } | null>(null);
    const [title, setTitle] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const transcriptQuery = !home ? query.trim() : '';
    const [transcriptResult, setTranscriptResult] = useState<{ query: string; revision: number; hits: Map<string, string>; error?: boolean }>();
    const [searchRetry, setSearchRetry] = useState(0);
    useEffect(() => {
        if (!transcriptQuery) return;
        let current = true;
        const timer = window.setTimeout(() => {
            void window.electronAPI.searchSavedTranscripts(transcriptQuery).then(results => {
                if (current) setTranscriptResult({ query: transcriptQuery, revision, hits: new Map(results.map(result => [result.meetingId, result.excerpt])) });
            }).catch(() => {
                if (current) setTranscriptResult({ query: transcriptQuery, revision, hits: new Map(), error: true });
            });
        }, 160);
        return () => { current = false; window.clearTimeout(timer); };
    }, [transcriptQuery, revision, searchRetry]);
    const searchResult = transcriptQuery && transcriptResult?.query === transcriptQuery && transcriptResult.revision === revision
        ? transcriptResult : undefined;
    const searchingTranscripts = Boolean(transcriptQuery && !searchResult);

    const sources = useMemo(() => [...new Set(sessions.flatMap(session => session.source ? [session.source] : []))].sort(), [sessions]);
    const filtered = useMemo(() => {
        if (home) return sessions.slice(0, 4);
        const needle = query.trim().toLowerCase();
        const earlier = (date: string) => new Date(date + 'T00:00:00').getTime();
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (dateRange === '7' || dateRange === '30') today.setDate(today.getDate() - Number(dateRange) + 1);
        const min = dateRange === 'custom' ? (startDate ? earlier(startDate) : -Infinity)
            : dateRange ? +today : -Infinity;
        let max = Infinity;
        if (dateRange === 'custom' && endDate) {
            const end = new Date(earlier(endDate));
            end.setDate(end.getDate() + 1);
            max = +end;
        } else if (dateRange === 'today') {
            today.setDate(today.getDate() + 1);
            max = +today;
        }
        const elapsed = (duration: string) => duration.split(':').reduce((seconds, part) => seconds * 60 + (Number(part) || 0), 0);
        return sessions.filter(session =>
            (!needle || searchResult?.hits.has(session.id) || Number.isFinite(fuzzyScore(session.title, needle)) || [session.summary, session.detailedSummary?.overview, ...(session.detailedSummary?.keyPoints ?? [])].some(value => typeof value === 'string' && value.toLowerCase().includes(needle))) &&
            (!source || session.source === source) && (!dateRange || +new Date(session.date) >= min && +new Date(session.date) < max)
        ).sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title)
            : sort === 'duration' ? elapsed(b.duration) - elapsed(a.duration)
            : sort === 'old' ? +new Date(a.date) - +new Date(b.date) : +new Date(b.date) - +new Date(a.date));
    }, [sessions, home, query, source, dateRange, startDate, endDate, sort, searchResult]);

    useEffect(() => {
        if (!menu) return;
        const close = () => setMenu(null);
        const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { close(); menu.trigger.focus(); } };
        window.addEventListener('click', close);
        window.addEventListener('keydown', escape);
        window.addEventListener('scroll', close, true);
        window.addEventListener('resize', close);
        return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', escape); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
    }, [menu]);
    useEffect(() => { setLimit(30); setMenu(null); }, [query, source, dateRange, startDate, endDate, sort, home]);

    async function run(action: 'copy' | 'export' | 'rename' | 'delete', session: SessionRow) {
        if (busy) return;
        setMenu(null);
        setNotice('');
        setBusy(true);
        try {
            if (action === 'rename') {
                if (!title.trim()) return;
                if (!await window.electronAPI.updateMeetingTitle(session.id, title.trim())) throw new Error('The session could not be renamed.');
            } else if (action === 'delete') {
                if (!await window.electronAPI.deleteMeeting(session.id)) throw new Error('The session could not be deleted.');
            } else {
                const details = await window.electronAPI.getMeetingDetails(session.id);
                if (!details) throw new Error('Session details could not be loaded.');
                if (action === 'export') generateMeetingPDF(details);
                else {
                    const lines = [details.title, details.summary, ...(details.transcript ?? []).map(
                        ({ speaker, text }: { speaker: string; text: string }) => speaker + ': ' + text)];
                    await navigator.clipboard.writeText(lines.filter(Boolean).join('\n'));
                    setNotice('Session copied.');
                }
            }
            if (action === 'rename' || action === 'delete') {
                setOperation(null);
                onRefresh();
            }
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'The session action failed.');
        } finally { setBusy(false); }
    }

    return <div key={home ? 'home' : 'sessions'} className={'sp-enter-workspace sp-session-workspace ' + (home ? 'sp-home' : '')}>
        <WorkspaceHeading title={home ? 'SNEAK PEEK' : 'All sessions'}
            description={home ? undefined : 'Search, revisit and manage your session history.'}
            action={<div className="flex flex-wrap justify-end items-center gap-3">
                {home && !active && <button className="sp-secondary" type="button" onClick={onPrepare}>Prepare session</button>}
                <button type="button" className="sp-start sp-primary" disabled={starting} aria-busy={starting} onClick={onStart}>{starting && <LoaderCircle size={16} className="sp-working" />}<span>{starting ? 'STARTING…' : active ? 'RESUME SESSION' : 'START SESSION'}</span></button></div>} />
        {startError && <p className="sp-error" role="alert">{startError}</p>}
        {home ? <div className="sp-section-heading">
            <h2>Recent sessions</h2><button type="button" onClick={onAll}>View all <ArrowRight size={16} /></button>
        </div> : <div className="sp-session-filters">
            <div className="sp-input-with-icon"><Search size={17} /><input aria-label="Search sessions" maxLength={200} placeholder="Search sessions and transcripts…" value={query}
                onChange={event => onQuery(event.target.value)} />{query && <button aria-label="Clear session search" type="button" onClick={() => onQuery('')}><X size={16} /></button>}</div>
            <select aria-label="Session type" value={source} onChange={event => setSource(event.target.value)}>
                <option value="">All types</option>{sources.map(value => <option key={value} value={value}>{value === 'calendar' ? 'Calendar' : value === 'manual' ? 'Manual' : value}</option>)}
            </select>
            <select aria-label="Session date" value={dateRange} onChange={event => setDateRange(event.target.value)}>
                <option value="">All dates</option><option value="today">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="custom">Custom range</option>
            </select>
            <select aria-label="Sort sessions" value={sort} onChange={event => setSort(event.target.value)}>
                <option value="new">Newest first</option><option value="old">Oldest first</option><option value="title">Alphabetical</option><option value="duration">Longest first</option>
            </select>
        </div>}
        {!home && dateRange === 'custom' && <div className="sp-date-range"><label>From <input aria-label="From date" type="date" value={startDate} max={endDate || undefined} onChange={event => setStartDate(event.target.value)} /></label>
            <label>Through <input aria-label="Through date" type="date" value={endDate} min={startDate || undefined} onChange={event => setEndDate(event.target.value)} /></label></div>}
        {!home && !loading && !searchingTranscripts && <p className="sp-result-count" role="status">{filtered.length} {filtered.length === 1 ? 'session' : 'sessions'}</p>}
        <div className="sp-card sp-session-list" aria-busy={loading || searchingTranscripts}>
            <div className="sp-session-columns sp-list-caption"><span>Session</span><span>Date</span><span>Duration</span><span className="sr-only">Actions</span></div>
            {filtered.slice(0, limit).map(session => <div className="sp-session-columns sp-session-row" key={session.id} onClick={() => onOpen(session)}>
                <button type="button" className="sp-session-name" onClick={event => { event.stopPropagation(); onOpen(session); }}>
                    <span className="sp-file-icon">{session.source === 'calendar' ? <CalendarDays size={19} /> : <FileText size={19} />}</span><span>
                        <span className="sp-session-title"><SearchMatch text={session.title || 'Untitled session'} query={home ? '' : query} /></span>
                        {searchResult?.hits.has(session.id) && <small className="sp-transcript-match">Transcript · <SearchMatch text={searchResult.hits.get(session.id) || ''} query={query} /></small>}
                    </span>
                </button>
                <span>{formatDate(session.date)}</span><span>{session.duration}</span>
                <div className="sp-row-actions">
                    <button type="button" aria-label={'Actions for ' + session.title} aria-expanded={menu?.id === session.id}
                        onClick={event => {
                            event.stopPropagation();
                            const r = event.currentTarget.getBoundingClientRect();
                            const above = window.innerHeight - r.bottom < 170;
                            setMenu(menu?.id === session.id ? null : { id: session.id, x: r.right, y: above ? r.top : r.bottom, above, trigger: event.currentTarget });
                        }}><MoreHorizontal size={19} /></button>
                    {menu?.id === session.id && createPortal(<div className="sp-portal sp-row-menu"
                        style={{ right: window.innerWidth - menu.x, top: menu.above ? undefined : menu.y, bottom: menu.above ? window.innerHeight - menu.y : 'auto' }}
                        onClick={event => event.stopPropagation()}>
                        <button autoFocus onClick={() => { setNotice(''); setOperation({ type: 'rename', session }); setTitle(session.title); setMenu(null); }}>Rename</button>
                        <button onClick={() => void run('copy', session)}>Copy session</button><button onClick={() => void run('export', session)}>Export PDF</button>
                        <button className="sp-danger" onClick={() => { setNotice(''); setOperation({ type: 'delete', session }); setMenu(null); }}>Delete…</button>
                    </div>, document.body)}
                </div>
            </div>)}
            {loading && !filtered.length && <div aria-hidden="true">{[0,1,2,3].map(row => <div key={row} className="sp-session-skeleton" />)}</div>}
            {!filtered.length && <p className="sp-empty">{searchingTranscripts ? 'Searching saved transcripts…' : loading ? 'Loading sessions…' : error || (sessions.length ? 'No sessions match your filters.' : 'No saved sessions yet.')}</p>}
        </div>
        {searchResult?.error && <p role="alert">Could not search transcripts. <button type="button" onClick={() => {
            setTranscriptResult(undefined); setSearchRetry(value => value + 1);
        }}>Retry</button></p>}
        {error && <p role="alert">{error} <button type="button" onClick={onRefresh}>Retry</button></p>}
        {notice && !operation && <p role="status">{notice}</p>}
        {filtered.length > limit && <button className="sp-secondary" onClick={() => setLimit(limit + 30)}>Show more sessions</button>}
        <Dialog.Root open={!!operation} onOpenChange={open => { if (!open && !busy) setOperation(null); }}>
            <Dialog.Overlay className="sp-dialog-overlay" />
            <Dialog.Content className="sp-dialog sp-confirm">
                <Dialog.Title>{operation?.type === 'rename' ? 'Rename session' : 'Delete session?'}</Dialog.Title>
                <Dialog.Description>{operation?.type === 'rename' ? 'Enter a title for this session.' : 'This removes the saved session and its associated content.'}</Dialog.Description>
                {operation?.type === 'rename' && <input aria-label="Session title" value={title} maxLength={200} onChange={event => setTitle(event.target.value)} />}
                {notice && <p role="alert">{notice}</p>}
                <div><Dialog.Close className="sp-secondary" disabled={busy}>Cancel</Dialog.Close>
                    <button type="button" className={operation?.type === 'delete' ? 'sp-secondary sp-danger' : 'sp-primary'}
                        disabled={busy || operation?.type === 'rename' && !title.trim()}
                        onClick={() => { if (operation) void run(operation.type, operation.session); }}>
                        {busy ? 'Working…' : operation?.type === 'rename' ? 'Save title' : 'Delete session'}
                    </button></div>
            </Dialog.Content>
        </Dialog.Root>
    </div>;
}
