import { useCallback, useState } from 'react';
import type { DesktopPage } from './DesktopShell';

export interface DesktopRoute {
    page: DesktopPage;
    section?: string;
    query?: string;
    meetingId?: string;
    transcriptSearch?: boolean;
}

export function useDesktopHistory() {
    const [{ entries, index }, setHistory] = useState({ entries: [{ page: 'home' } as DesktopRoute], index: 0 });
    const push = useCallback((route: DesktopRoute) => setHistory(current => {
        const active = current.entries[current.index];
        if (active.page === route.page && active.section === route.section && active.query === route.query
            && active.meetingId === route.meetingId && active.transcriptSearch === route.transcriptSearch) return current;
        return { entries: [...current.entries.slice(0, current.index + 1), route].slice(-100), index: Math.min(99, current.index + 1) };
    }), []);
    const updateQuery = useCallback((query: string) => setHistory(current => {
        const active = current.entries[current.index];
        if (query === (active.query ?? '')) return current;
        return { ...current, entries: current.entries.map((route, index) => index === current.index ? { ...route, query } : route) };
    }), []);
    const step = useCallback((direction: -1 | 1) => setHistory(current => {
        const next = current.index + direction;
        return next >= 0 && next < current.entries.length ? { ...current, index: next } : current;
    }), []);
    return { route: entries[index], push, step, updateQuery, canBack: index > 0, canForward: index < entries.length - 1 };
}
