import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Clock3, House, LayoutGrid, Search, Settings, UserRound } from 'lucide-react';
import { motion, MotionConfig, useReducedMotion } from 'framer-motion';
import WindowControls from '../WindowControls';
import logo from '../icon.png';
import './desktop.css';

export const desktopPages = [
    { id: 'home', label: 'Home', Icon: House },
    { id: 'sessions', label: 'Sessions', Icon: Clock3 },
    { id: 'profile', label: 'Profile', Icon: UserRound },
    { id: 'modes', label: 'Modes', Icon: LayoutGrid },
    { id: 'settings', label: 'Settings', Icon: Settings },
] as const;

export type DesktopPage = typeof desktopPages[number]['id'];
const spring = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.7 };
const magnification = [1.35, 1.15, 1.05, 1];

function Dock({ page, onNavigate, reduced }: { page: DesktopPage; onNavigate: (page: DesktopPage) => void; reduced: boolean }) {
    const [cursor, setCursor] = useState<number | null>(null);
    return <nav className="sp-dock" aria-label="Main navigation" onPointerLeave={() => setCursor(null)}>
        {desktopPages.map(({ id, label, Icon }, index) => {
            const distance = cursor === null || reduced ? 3 : Math.min(Math.abs(index - cursor), 3);
            const lower = Math.floor(distance);
            const scale = magnification[lower] + (magnification[Math.ceil(distance)] - magnification[lower]) * (distance - lower);
            return <motion.div className="sp-dock-slot" key={id} layout transition={reduced ? { duration: 0 } : spring}
                animate={{ height: 54 * scale }}
                onPointerMove={event => {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    setCursor(index + Math.max(-0.5, Math.min(0.5, (event.clientY - bounds.top) / bounds.height - 0.5)));
                }}>
                <motion.button type="button" aria-label={label} aria-current={page === id ? 'page' : undefined}
                    onClick={() => onNavigate(id)} animate={{ scale }} whileTap={reduced ? undefined : { scale: scale * 0.95 }}
                    transition={reduced ? { duration: 0 } : spring}>
                    <Icon size={21} strokeWidth={1.65} />
                </motion.button>
                <span className="sp-dock-tooltip" aria-hidden="true">{label}</span>
            </motion.div>;
        })}
    </nav>;
}

export function DesktopShell({ page, onNavigate, onSearch, searchKeys, canBack, canForward, onBack, onForward, children }: {
    page: DesktopPage;
    onNavigate: (page: DesktopPage) => void;
    onSearch: () => void;
    searchKeys: string[];
    canBack: boolean;
    canForward: boolean;
    onBack: () => void;
    onForward: () => void;
    children: ReactNode;
}) {
    const systemReduced = useReducedMotion();
    const [desktopReduced, setDesktopReduced] = useState(() => localStorage.getItem('sp-desktop-reduced-motion') === 'true');
    useEffect(() => {
        const read = () => setDesktopReduced(localStorage.getItem('sp-desktop-reduced-motion') === 'true');
        window.addEventListener('sp-desktop-motion-changed', read);
        return () => window.removeEventListener('sp-desktop-motion-changed', read);
    }, []);
    const reduced = Boolean(systemReduced || desktopReduced);
    useEffect(() => {
        document.documentElement.toggleAttribute('data-sp-reduced', reduced);
        return () => document.documentElement.removeAttribute('data-sp-reduced');
    }, [reduced]);
    return <MotionConfig reducedMotion={reduced ? 'always' : 'never'}><div className="sp-desktop" data-desktop-page={page} data-desktop-reduced={reduced || undefined}>
        <header className="sp-titlebar">
            <button type="button" className="sp-search-trigger" onClick={onSearch} aria-haspopup="dialog">
                <Search size={17} /><span>Search or ask anything…</span>
                {searchKeys.length > 0 && <kbd>{searchKeys.join(' ')}</kbd>}
            </button>
            <div className="sp-window-controls"><WindowControls /></div>
            <nav className="sp-navigation-history" aria-label="Navigation history">
                <button type="button" aria-label="Go back" title="Go back" disabled={!canBack} onClick={onBack}><ArrowLeft size={15} /></button>
                <button type="button" aria-label="Go forward" title="Go forward" disabled={!canForward} onClick={onForward}><ArrowRight size={15} /></button>
            </nav>
        </header>
        <button type="button" className="sp-brand" aria-label="Sneak-Peek Home" onClick={() => onNavigate('home')}>
            <img src={logo} alt="" draggable={false} />
            <span className="sp-dock-tooltip" aria-hidden="true">Sneak-Peek</span>
        </button>
        <Dock page={page} onNavigate={onNavigate} reduced={reduced} />
        <main className="sp-workspace" id="desktop-workspace">{children}</main>
    </div></MotionConfig>;
}

export function WorkspaceHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
    return <header className="sp-workspace-heading">
        <div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}
    </header>;
}
