import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import MeetingDetails from './MeetingDetails';
import GlobalChatOverlay from './GlobalChatOverlay';
import { CommandPalette } from './desktop/CommandPalette';
import { DesktopShell, type DesktopPage } from './desktop/DesktopShell';
import { SessionHistory, type SessionRow } from './desktop/SessionHistory';
import { analytics } from '../lib/analytics/analytics.service';
import { useShortcuts } from '../hooks/useShortcuts';
import { emitOrchestratorEvent, setUserState as setOrchestratorUserState } from './onboarding/OrchestratedToasterHost';

interface LauncherProps {
    onStartMeeting: () => void;
    onOpenSettings: (tab?: string) => void;
    onOpenProfile: (section?: string) => void;
    onOpenModes: () => void;
    onCloseWorkspace?: () => void;
    onPageChange?: (isMain: boolean) => void;
    externalPage?: 'profile' | 'modes' | 'settings' | null;
    externalWorkspace?: ReactNode;
}

export default function Launcher({ onStartMeeting, onOpenSettings, onOpenProfile, onOpenModes, onCloseWorkspace,
    onPageChange, externalPage, externalWorkspace }: LauncherProps) {
    const [page, setPage] = useState<'home' | 'sessions'>('home');
    const [sessions, setSessions] = useState<SessionRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [historyQuery, setHistoryQuery] = useState('');
    const [meeting, setMeeting] = useState<ComponentProps<typeof MeetingDetails>['meeting'] | null>(null);
    const [opening, setOpening] = useState(false);
    const [meetingError, setMeetingError] = useState('');
    const [active, setActive] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [chat, setChat] = useState<string | null>(null);
    const paletteOpener = useRef<HTMLElement | null>(null);
    const pendingMeeting = useRef(0);
    const { isShortcutPressed } = useShortcuts();
    const shownPage = externalPage ?? page;
    const refresh = useCallback(() => setRevision(value => value + 1), []);

    useEffect(() => {
        let current = true;
        setLoading(true);
        setError('');
        async function load() {
            try {
                const all = await window.electronAPI.getRecentMeetings();
                if (!current) return;
                setSessions([...all]);
                if (page === 'sessions') {
                    for (let offset = all.length; offset && offset % 50 === 0 && current;) {
                        const batch = await window.electronAPI.getRecentMeetings(offset);
                        if (!current || !batch.length) break;
                        offset += batch.length;
                        all.push(...batch);
                        if (batch.length < 50) break;
                    }
                    if (current) setSessions([...new Map(all.map(session => [session.id, session])).values()]);
                }
            } catch { if (current) setError('Could not load session history.'); }
            finally { if (current) setLoading(false); }
        }
        void load();
        return () => { current = false; };
    }, [page, revision]);

    useEffect(() => {
        let mounted = true;
        const api = window.electronAPI;
        if (!api) return;
        void api.getMeetingActive().then(value => { if (mounted) setActive(value); }).catch(() => {});
        const unsubscribe = api.onMeetingStateChanged(({ isActive }) => {
            setActive(isActive);
            emitOrchestratorEvent({ type: 'meeting:state', isActive });
        });
        const unsubscribeHistory = api.onMeetingsUpdated(refresh);
        setOrchestratorUserState({
            seenModesOnboarding: localStorage.getItem('natively_seen_modes_onboarding_v5') === 'true',
            seenProfileOnboarding: localStorage.getItem('natively_seen_profile_onboarding_v1') === 'true',
        });
        const focused = () => emitOrchestratorEvent({ type: 'foreground:change', isForeground: true });
        const blurred = () => emitOrchestratorEvent({ type: 'foreground:change', isForeground: false });
        window.addEventListener('focus', focused);
        window.addEventListener('blur', blurred);
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') emitOrchestratorEvent({ type: 'usage:tick', deltaMs: 30_000 });
        }, 30_000);
        return () => {
            mounted = false;
            unsubscribe?.();
            unsubscribeHistory?.();
            window.removeEventListener('focus', focused);
            window.removeEventListener('blur', blurred);
            window.clearInterval(timer);
        };
    }, [refresh]);

    useEffect(() => {
        const isMain = shownPage === 'home' && chat === null && !paletteOpen;
        onPageChange?.(isMain);
        emitOrchestratorEvent({ type: isMain ? 'launcher:mounted' : 'launcher:unmounted' });
        return () => emitOrchestratorEvent({ type: 'launcher:unmounted' });
    }, [shownPage, chat, paletteOpen, onPageChange]);

    const openPalette = useCallback(() => {
        if (paletteOpen) return;
        paletteOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setPaletteOpen(true);
    }, [paletteOpen]);

    useEffect(() => {
        function shortcut(event: KeyboardEvent) {
            if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                openPalette();
            } else if (isShortcutPressed(event, 'toggleVisibility')) {
                event.preventDefault();
                window.electronAPI.toggleWindow();
            } else if (isShortcutPressed(event, 'moveWindowUp')) window.electronAPI.moveWindowUp?.();
            else if (isShortcutPressed(event, 'moveWindowDown')) window.electronAPI.moveWindowDown?.();
            else if (isShortcutPressed(event, 'moveWindowLeft')) window.electronAPI.moveWindowLeft?.();
            else if (isShortcutPressed(event, 'moveWindowRight')) window.electronAPI.moveWindowRight?.();
        }
        window.addEventListener('keydown', shortcut);
        return () => window.removeEventListener('keydown', shortcut);
    }, [isShortcutPressed, openPalette]);

    function navigate(next: DesktopPage) {
        pendingMeeting.current++;
        setOpening(false);
        setMeeting(null);
        setMeetingError('');
        if (next === 'home' || next === 'sessions') {
            onCloseWorkspace?.();
            setPage(next);
        } else if (next === 'profile') onOpenProfile();
        else if (next === 'modes') onOpenModes();
        else onOpenSettings();
    }

    async function openMeeting(id: string) {
        navigate('sessions');
        const request = ++pendingMeeting.current;
        setOpening(true);
        analytics.trackCommandExecuted('open_meeting_details');
        try {
            const details = await window.electronAPI.getMeetingDetails(id);
            if (request !== pendingMeeting.current) return;
            if (!details) throw new Error('This session could not be found.');
            setMeeting(details);
        } catch {
            if (request === pendingMeeting.current) setMeetingError('Could not open the selected session.');
        } finally {
            if (request === pendingMeeting.current) setOpening(false);
        }
    }

    function start() {
        if (active) {
            void window.electronAPI?.setWindowMode?.('overlay', true);
            analytics.trackCommandExecuted('resume_meeting_from_launcher');
            return;
        }
        emitOrchestratorEvent({ type: 'turn:done', surface: 'meeting' });
        analytics.trackCommandExecuted('start_natively_cta');
        onStartMeeting();
    }

    return <DesktopShell page={shownPage} onNavigate={navigate} onSearch={openPalette}>
        {externalPage ? externalWorkspace : opening ? <p role="status">Loading session…</p>
            : meeting ? <div className="sp-session-detail" data-page="meeting-details">
                <button type="button" className="sp-back" onClick={() => setMeeting(null)}><ArrowLeft size={15} /> All sessions</button>
                <MeetingDetails key={meeting.id} meeting={meeting} onBack={() => setMeeting(null)} onOpenSettings={onOpenSettings} />
            </div> : <>
                {meetingError && <p role="alert">{meetingError}</p>}
                <SessionHistory home={page === 'home'} sessions={sessions} loading={loading} error={error}
                    query={historyQuery} onQuery={setHistoryQuery} onOpen={row => void openMeeting(row.id)}
                    onAll={() => { setHistoryQuery(''); navigate('sessions'); }} onStart={start} onRefresh={refresh} active={active} />
            </>}
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} sessions={sessions}
            restoreFocus={() => { if (paletteOpener.current?.isConnected) paletteOpener.current.focus(); }}
            onSession={id => void openMeeting(id)} onStart={start} onAsk={query => setChat(query)}
            onSessions={query => { navigate('sessions'); setHistoryQuery(query); }}
            onFiles={() => onOpenProfile('files')} onSettings={() => onOpenSettings()} />
        <GlobalChatOverlay isOpen={chat !== null} initialQuery={chat ?? ''} onClose={() => setChat(null)} />
    </DesktopShell>;
}
