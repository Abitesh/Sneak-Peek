import { SETTINGS_DESTINATIONS } from './settingsDestinations';
import { SearchMatch } from './SearchMatch';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpLeft, Clock3, FileSearch, Folder, Plus, Search, Settings, Sparkles, type LucideIcon } from 'lucide-react';

export interface SearchSession { id: string; title: string }
interface Command { id: string; label: string; Icon: LucideIcon; run: () => void; group: string; detail?: string }

export function fuzzyScore(label: string, query: string) {
    const normalized = label.toLowerCase();
    const direct = normalized.indexOf(query);
    if (direct >= 0) return direct;
    let offset = 0;
    for (const letter of query) {
        const position = normalized.indexOf(letter, offset);
        if (position < 0) return Infinity;
        offset = position + 1;
    }
    return normalized.length + offset;
}

export function CommandPalette({ open, onOpenChange, sessions, restoreFocus, onSession, onStart, onAsk, onSessions, onFiles, onSettings }: {
    restoreFocus: () => void;
    open: boolean; onOpenChange: (open: boolean) => void; sessions: SearchSession[];
    onSession: (id: string) => void; onStart: () => void; onAsk: (query: string) => void;
    onSessions: (query: string) => void; onFiles: (query: string) => void; onSettings: (section?: string) => void;
}) {
    const [input, setInput] = useState('');
    const [active, setActive] = useState(0);
    const textField = useRef<HTMLInputElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const query = input.trim().toLowerCase();
    const [documentResult, setDocumentResult] = useState<{ query: string; results: Array<{ fileId: string; fileName: string; text: string }> }>();
    useEffect(() => {
        if (!open || query.length < 2) return;
        let current = true;
        const timer = window.setTimeout(async () => {
            const api = window.electronAPI;
            const [content, files] = await Promise.all([
                api?.personalFilesSearch?.(query, false).catch(() => undefined),
                api?.personalFilesList?.().catch(() => undefined),
            ]);
            const results = new Map<string, { fileId: string; fileName: string; text: string }>();
            for (const hit of content?.results ?? []) if (!results.has(hit.fileId)) results.set(hit.fileId, hit);
            for (const file of files?.files ?? []) {
                if (file.fileName.toLowerCase().includes(query) && !results.has(file.id)) {
                    results.set(file.id, { fileId: file.id, fileName: file.fileName, text: '' });
                }
            }
            if (current) setDocumentResult({ query, results: [...results.values()].slice(0, 5) });
        }, 160);
        return () => { current = false; window.clearTimeout(timer); };
    }, [open, query]);
    const commands = useMemo(() => {
        const quick: Command[] = [
            { id: 'start', label: 'Start new session', Icon: Plus, run: onStart, group: 'Quick actions' },
            { id: 'ask', label: 'Ask AI', Icon: Sparkles, run: () => onAsk(input.trim()), group: 'Quick actions' },
            { id: 'notes', label: 'Search meeting notes', Icon: FileSearch, run: () => onSessions(input.trim().slice(0, 200)), group: 'Quick actions' },
            { id: 'files', label: 'Find documents', Icon: Folder, run: () => onFiles(input.trim().slice(0, 200)), group: 'Quick actions' },
            { id: 'settings', label: 'Open settings', Icon: Settings, run: () => onSettings(), group: 'Quick actions' },
        ];
        const recent = (query ? sessions : sessions.slice(0, 4)).map(session => ({
            id: session.id, label: session.title, Icon: Clock3, run: () => onSession(session.id),
            group: query ? 'Sessions' : 'Recent sessions',
        }));
        const matches = (items: Command[]) => items.filter(command => !query || Number.isFinite(fuzzyScore(command.label, query)))
            .sort((a, b) => query ? fuzzyScore(a.label, query) - fuzzyScore(b.label, query) : 0).slice(0, 8);
        const settings: Command[] = query ? SETTINGS_DESTINATIONS.filter(([, label, keywords]) =>
            (label + ' ' + keywords).toLowerCase().includes(query)).map(([id, label]) => ({
            id: 'settings-' + id, label, Icon: Settings, run: () => onSettings(id), group: 'Settings',
        })) : [];
        const documents: Command[] = query && documentResult?.query === query ? documentResult.results.map(hit => {
            const position = hit.text.toLowerCase().indexOf(query);
            const start = Math.max(0, position - 35);
            return { id: 'file-' + hit.fileId, label: hit.fileName, detail: hit.text.slice(start, start + 150),
                Icon: Folder, group: 'Documents', run: () => onFiles(hit.fileName) };
        }) : [];
        const ranked = [...matches(quick), ...matches(recent), ...documents, ...settings];
        if (query) ranked.push({ ...quick[1], id: 'ask-query', label: 'Ask AI about this query', group: 'Search actions' },
            { ...quick[2], id: 'search-query', label: 'Find this query in meeting notes', group: 'Search actions' },
            { ...quick[3], id: 'files-query', label: 'Find this query in documents', group: 'Search actions' });
        return ranked;
    }, [query, input, sessions, documentResult, onSession, onStart, onAsk, onSessions, onFiles, onSettings]);

    useEffect(() => { if (!open) { setInput(''); setActive(0); setDocumentResult(undefined); } }, [open]);
    useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

    function run(command: Command | undefined) {
        if (!command) return;
        onOpenChange(false);
        command.run();
    }

    return <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Overlay className="sp-dialog-overlay" />
        <Dialog.Content className="sp-dialog sp-command" onOpenAutoFocus={event => { event.preventDefault(); textField.current?.focus(); }}
            onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
            <Dialog.Title className="sr-only">Global search</Dialog.Title>
            <Dialog.Description className="sr-only">Search sessions, document contents and settings, or open a quick action.</Dialog.Description>
            <div className="sp-command-input">
                <Search size={22} aria-hidden="true" />
                <input ref={textField} aria-label="Search or ask anything" placeholder="Search or ask anything…"
                    role="combobox" aria-controls="desktop-command-results" aria-expanded="true" aria-autocomplete="list"
                    aria-activedescendant={commands[active] ? 'desktop-command-' + commands[active].id : undefined}
                    value={input} maxLength={200} onChange={event => { setInput(event.currentTarget.value); setActive(0); }}
                    onKeyDown={event => {
                        if (commands.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                            event.preventDefault();
                            const step = event.key === 'ArrowDown' ? 1 : -1;
                            setActive(index => (index + step + commands.length) % commands.length);
                        } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            run(commands[active]);
                        }
                    }} />
                <Dialog.Close className="sp-kbd-close" aria-label="Close global search">ESC</Dialog.Close>
            </div>
            <div className="sp-command-results" id="desktop-command-results" role="listbox" ref={list}>
                {query && commands.every(command => command.group === 'Search actions') && <p className="sp-empty sp-command-empty">No direct matches. Search saved transcripts or documents, or ask AI.</p>}
                {commands.map(({ id, label, detail, Icon, group }, index) => <div role="presentation" key={id}>
                    {(index === 0 || commands[index - 1].group !== group) && <div className="sp-list-caption">{group}</div>}
                    <div id={'desktop-command-' + id} role="option" aria-selected={index === active}
                        className="sp-command-item" onPointerMove={() => setActive(index)}
                        onMouseDown={event => event.preventDefault()} onClick={() => run(commands[index])}>
                        <Icon size={19} /><span><SearchMatch text={label} query={query} />{detail && <small><SearchMatch text={detail} query={query} /></small>}</span>{index === active && <ArrowUpLeft size={16} />}
                    </div>
                </div>)}
            </div>
            <footer className="sp-command-footer">↑ ↓ Navigate　 ↵ Open</footer>
        </Dialog.Content>
    </Dialog.Root>;
}
