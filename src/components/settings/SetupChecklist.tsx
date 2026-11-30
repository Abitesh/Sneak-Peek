import { useEffect, useState } from 'react';
import { Check, Circle } from 'lucide-react';

export function SetupChecklist({ navigate }: { navigate: (tab: string) => void }) {
    const [checks, setChecks] = useState<Array<{ label: string; done?: boolean; tab: string }>>();
    useEffect(() => {
        const api = window.electronAPI;
        let current = true;
        void Promise.allSettled([api.checkPermissions(), api.getSttProvider(), api.getStoredCredentials()]).then(([permissions, speech, credentials]) => {
            if (!current) return;
            const scopes = permissions.status === 'fulfilled' ? permissions.value : undefined;
            const configured = credentials.status === 'fulfilled' ? credentials.value : undefined;
            setChecks([
                { label: 'Microphone permission', done: scopes?.microphone === 'granted', tab: 'audio' },
                { label: 'Screen recording permission', done: scopes?.screen === 'granted', tab: 'audio' },
                { label: 'Speech provider selected', done: speech.status === 'fulfilled' && !!speech.value && speech.value !== 'none', tab: 'audio' },
                { label: 'Cloud API key saved', done: configured && Object.entries(configured).some(([name, value]) => /^has.*key$/i.test(name) && value === true), tab: 'ai-providers' },
            ]);
        });
        return () => { current = false; };
    }, []);
    return <section className="sp-card sp-settings-card sp-setup">
        <h3>Setup checklist</h3>
        {!checks ? <p role="status">Checking local configuration…</p> : checks.map(({ label, done, tab }) =>
            <button type="button" className="sp-setting-row" key={label} onClick={() => navigate(tab)}>
                {done ? <Check size={17} /> : <Circle size={17} />}<span>{label}</span><small>{done === undefined ? 'Unknown' : done ? 'Ready' : 'Review'}</small>
            </button>)}
    </section>;
}
