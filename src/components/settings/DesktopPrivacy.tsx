import { useEffect, useState } from 'react';

type Retention = Awaited<ReturnType<Window['electronAPI']['getMeetingRetention']>>;
export function DesktopPrivacy({ navigate, openFiles }: { navigate: (tab: string) => void; openFiles?: () => void }) {
    const [permissions, setPermissions] = useState<Awaited<ReturnType<Window['electronAPI']['checkPermissions']>>>();
    const [active, setActive] = useState<boolean>();
    const [retention, setRetention] = useState<Retention>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        const api = window.electronAPI;
        let current = true;
        void Promise.allSettled([
            api.checkPermissions().then(value => { if (current) setPermissions(value); }),
            api.getMeetingActive().then(value => { if (current) setActive(value); }),
            api.getMeetingRetention().then(value => { if (current) setRetention(value); }),
        ]);
        const retentionOff = api.onMeetingRetentionChanged(setRetention);
        const activeOff = api.onMeetingStateChanged(value => setActive(value.isActive));
        return () => { current = false; retentionOff(); activeOff(); };
    }, []);
    return <section className="sp-settings-stack">
        <section className="sp-card sp-settings-card">
            <h3>Capture permissions</h3>
            <p>{active === true ? 'A session is active.' : active === false ? 'No session is active.' : 'Session status unavailable.'} Grant access only for sessions you are authorized to capture.</p>
            <dl className="sp-setup-rows"><div><dt>Microphone</dt><dd>{permissions?.microphone ?? 'Unknown'}</dd></div>
                <div><dt>Screen recording</dt><dd>{permissions?.screen ?? 'Unknown'}</dd></div></dl>
            <button type="button" className="sp-secondary" onClick={() => navigate('help')}>Manage permissions</button>
        </section>
        <section className="sp-card sp-settings-card">
            <h3>Session retention</h3>
            <label className="sp-setting-row"><span>Keep saved sessions and transcripts</span><select aria-label="Session retention" disabled={!retention || busy} value={retention ?? ''} onChange={async event => {
                const next = event.target.value as Retention;
                setBusy(true);
                setError('');
                try {
                    const result = await window.electronAPI.setMeetingRetention(next);
                    if (!result.success) throw new Error('Could not save retention.');
                    setRetention(next);
                } catch { setError('Could not save retention. Try again.'); }
                finally { setBusy(false); }
            }}><option value="" disabled>Checking…</option><option value="never">Do not save</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="forever">Keep indefinitely</option></select></label>
            {error && <p role="alert" className="sp-error">{error}</p>}
        </section>
        <section className="sp-card sp-settings-card">
            <h3>Local storage</h3><p>Manage saved sessions in Sessions and uploaded documents in My Files.</p>
            {openFiles && <button type="button" className="sp-secondary" onClick={openFiles}>Open My Files</button>}
        </section>
        <section className="sp-card sp-settings-card">
            <h3>Provider data sharing</h3><p>Review what data each configured provider can receive in its provider settings.</p>
            <button type="button" className="sp-secondary" onClick={() => navigate('ai-providers')}>Open AI Providers</button>
        </section>
    </section>;
}
