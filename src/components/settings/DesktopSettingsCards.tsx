import { useEffect, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { acceleratorToKeys, keysToAccelerator } from '../../utils/keyboardUtils';
import { KeyRecorder } from '../ui/KeyRecorder';

type Theme = 'system' | 'light' | 'dark';
export function ThemeCards({ value, change }: { value: Theme; change: (theme: Theme) => void }) {
    return <div className="sp-theme-cards" role="group" aria-label="Theme">
        {(['system', 'light', 'dark'] as const).map(theme => <button type="button" key={theme} aria-pressed={theme === value} onClick={() => change(theme)}>
            <span className="sp-theme-preview" data-preview={theme} aria-hidden="true"><i /><i /><i /><i /><i /></span>
            <span className="sp-theme-label">{theme[0].toUpperCase() + theme.slice(1)}{theme === value && <Check size={16} />}</span>
        </button>)}
    </div>;
}

type Binding = Awaited<ReturnType<Window['electronAPI']['getKeybinds']>>[number];
export function DesktopShortcuts() {
    const [bindings, setBindings] = useState<Binding[]>([]);
    const [failures, setFailures] = useState<string[]>([]);
    const [query, setQuery] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        const api = window.electronAPI;
        let current = true;
        const loadFailures = () => void api.getKeybindRegistrationFailures().then(rows => {
            if (current) setFailures(rows.map(row => row.id));
        }).catch(() => {});
        void api.getKeybinds().then(rows => { if (current) setBindings(rows); })
            .catch(() => { if (current) setError('Could not read the saved shortcuts.'); })
            .finally(() => { if (current) setLoading(false); });
        loadFailures();
        const off = api.onKeybindsUpdate(rows => { setBindings(rows); loadFailures(); });
        return () => { current = false; off(); };
    }, []);
    const visible = bindings.filter(binding => (binding.label + ' ' + binding.accelerator).toLowerCase().includes(query.trim().toLowerCase()));
    return <section className="sp-shortcuts">
        <div className="sp-section-heading"><h2>Keyboard shortcuts</h2><button className="sp-secondary" type="button" onClick={async () => {
            setError('');
            try { setBindings(await window.electronAPI.resetKeybinds()); }
            catch { setError('Could not restore default shortcuts.'); }
        }}>Restore defaults</button></div>
        <label className="sp-input-with-icon"><Search size={17} /><input aria-label="Find a shortcut" placeholder="Find a shortcut…" value={query} onChange={event => setQuery(event.target.value)} /></label>
        {error && <p role="alert" className="sp-error">{error}</p>}
        {loading && <p role="status">Loading shortcuts…</p>}
        {!loading && !visible.length && !error && <p className="sp-empty">No matching shortcuts.</p>}
        {visible.map(binding => <div key={binding.id} className="sp-shortcut-row">
            <div>{binding.label}{failures.includes(binding.id) && <small className="sp-error">In use by another app</small>}</div>
            <KeyRecorder className="sp-shortcut-keys" label={'Edit ' + binding.label} currentKeys={acceleratorToKeys(binding.accelerator)}
                onSave={async keys => {
                    setError('');
                    const accelerator = keysToAccelerator(keys);
                    if (!keys.slice(0, -1).length) { setError('Include a modifier such as Command, Ctrl, Alt or Shift.'); return; }
                    if (bindings.some(row => row.id !== binding.id && acceleratorToKeys(row.accelerator).join('+').toLowerCase()
                        === acceleratorToKeys(accelerator).join('+').toLowerCase())) { setError('That shortcut is already assigned.'); return; }
                    try {
                        if (!await window.electronAPI.setKeybind(binding.id, accelerator)) throw new Error();
                        setBindings(await window.electronAPI.getKeybinds());
                    } catch { setError('Could not save this shortcut.'); }
                }} />
        </div>)}
    </section>;
}
