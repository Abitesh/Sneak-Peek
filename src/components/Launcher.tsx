import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import MeetingDetails from './MeetingDetails';
import GlobalChatOverlay from './GlobalChatOverlay';
import { CommandPalette } from './desktop/CommandPalette';
import { useDesktopHistory } from './desktop/useDesktopHistory';
import { DesktopShell, type DesktopPage } from './desktop/DesktopShell';
import { SessionHistory, type SessionRow } from './desktop/SessionHistory';
import { SessionPreparationDialog } from './desktop/SessionPreparationDialog';
import { analytics } from '../lib/analytics/analytics.service';
import { useShortcuts } from '../hooks/useShortcuts';
import { emitOrchestratorEvent, setUserState as setOrchestratorUserState } from './onboarding/OrchestratedToasterHost';

interface LauncherProps {
    onStartMeeting: (preparationId?: string) => void | Promise<void | { success: boolean; error?: string }>;
    onOpenSettings: (tab?: string) => void;
    onOpenProfile: (section?: string, query?: string) => void;
    onOpenModes: () => void;
    onCloseWorkspace?: () => void;
    onPageChange?: (isMain: boolean) => void;
    desktop?: ReturnType<typeof useDesktopHistory>;
    persistentModes?: ReactNode;
    externalWorkspace?: ReactNode;
}

export default function Launcher({ onStartMeeting, onOpenSettings, onOpenProfile, onOpenModes, onCloseWorkspace,
    onPageChange, desktop, persistentModes, externalWorkspace }: LauncherProps) {
    const localHistory = useDesktopHistory();
    const history = desktop ?? localHistory;
    const { route, push } = history;
    const { page, meetingId } = route;
    const [sessions, setSessions] = useState<SessionRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [meeting, setMeeting] = useState<ComponentProps<typeof MeetingDetails>['meeting'] | null>(null);
    const [opening, setOpening] = useState(false);
    const [meetingError, setMeetingError] = useState('');
    const [active, setActive] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [preparationOpen, setPreparationOpen] = useState(false);
    const [chat, setChat] = useState<string | null>(null);
    const paletteOpener = useRef<HTMLElement | null>(null);
    const { isShortcutPressed, shortcuts } = useShortcuts();
    const shownPage = page;
    const refresh = useCallback(() => setRevision(value => value + 1), []);

    const loadFullHistory = page === 'sessions' || paletteOpen;
    useEffect(() => {
        let current = true;
        setLoading(true);
        setError('');
        async function load() {
            try {
                const all = await window.electronAPI.getRecentMeetings();
                if (!current) return;
                setSessions([...all]);
                if (loadFullHistory) {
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
    }, [loadFullHistory, revision]);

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
            if (!event.defaultPrevented && isShortcutPressed(event, 'openGlobalSearch')) {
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
        if (next === 'profile') onOpenProfile();
        else if (next === 'modes') onOpenModes();
        else if (next === 'settings') onOpenSettings();
        else {
            if (!desktop) onCloseWorkspace?.();
            push({ page: next });
        }
    }

    useEffect(() => {
        let current = true;
        setMeeting(null);
        setMeetingError('');
        setOpening(Boolean(meetingId));
        if (!meetingId) return;
        analytics.trackCommandExecuted('open_meeting_details');
        void window.electronAPI.getMeetingDetails(meetingId).then(details => {
            if (!details) throw new Error('This session could not be found.');
            if (current) setMeeting(details);
        }).catch(() => {
            if (current) setMeetingError('Could not open the selected session.');
        }).finally(() => {
            if (current) setOpening(false);
        });
        return () => { current = false; };
    }, [meetingId]);

    const openMeeting = (id: string) => push({ page: 'sessions', meetingId: id });

    const startingRef = useRef(false);
    const [starting, setStarting] = useState(false);
    const [startError, setStartError] = useState('');
    async function start(preparationId?: string) {
        if (startingRef.current) return;
        setStartError('');
        if (active) {
            void window.electronAPI?.setWindowMode?.('overlay', true);
            analytics.trackCommandExecuted('resume_meeting_from_launcher');
            return;
        }
        emitOrchestratorEvent({ type: 'turn:done', surface: 'meeting' });
        analytics.trackCommandExecuted('start_natively_cta');
        startingRef.current = true;
        setStarting(true);
        try {
            const result = await onStartMeeting(preparationId);
            if (result && !result.success) setStartError(result.error || 'Could not start the session.');
            else if (preparationId) setPreparationOpen(false);
        } catch {
            setStartError('Could not start the session. Check your audio settings and try again.');
        } finally {
            startingRef.current = false;
            setStarting(false);
        }
    }

    return <DesktopShell page={shownPage} onNavigate={navigate} onSearch={openPalette} searchKeys={shortcuts.openGlobalSearch}
        canBack={history.canBack} canForward={history.canForward} onBack={() => history.step(-1)} onForward={() => history.step(1)}>
        {persistentModes && <div hidden={page !== 'modes'}>{persistentModes}</div>}
        {page === 'modes' && persistentModes ? null : page === 'profile' || page === 'settings' ? externalWorkspace : opening ? <p role="status">Loading session…</p>
            : meeting && meeting.id === meetingId ? <div className="sp-session-detail sp-enter-workspace" data-page="meeting-details">
                <button type="button" className="sp-back" onClick={() => navigate('sessions')}><ArrowLeft size={15} /> All sessions</button>
                <MeetingDetails key={meeting.id} meeting={meeting} onBack={() => navigate('sessions')} onOpenSettings={onOpenSettings} />
            </div> : <>
                {meetingError && <p role="alert">{meetingError}</p>}
                <SessionHistory home={page === 'home'} sessions={sessions} loading={loading} error={error}
                    revision={revision} query={route.query ?? ''} onQuery={history.updateQuery} onOpen={row => void openMeeting(row.id)}
                    onAll={() => navigate('sessions')} onPrepare={() => { setStartError(''); setPreparationOpen(true); }} onStart={() => void start()} onRefresh={refresh} active={active} starting={starting} startError={startError} />
            </>}
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} sessions={sessions}
            restoreFocus={() => { if (paletteOpener.current?.isConnected) paletteOpener.current.focus(); }}
            onSession={id => void openMeeting(id)} onStart={() => void start()} onAsk={query => setChat(query)}
            onSessions={query => push({ page: 'sessions', query, transcriptSearch: true })}
            onFiles={query => onOpenProfile('files', query)} onSettings={section => onOpenSettings(section)} />
        {preparationOpen && <SessionPreparationDialog close={() => setPreparationOpen(false)}
            start={id => void start(id)} starting={starting} startError={startError} />}
        <GlobalChatOverlay isOpen={chat !== null} initialQuery={chat ?? ''} onClose={() => setChat(null)} />
    </DesktopShell>;
}
