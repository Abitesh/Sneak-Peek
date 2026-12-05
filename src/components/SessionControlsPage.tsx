import { useEffect, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { motion } from 'framer-motion';
import { CODE_LANGUAGES, type SessionPreferences } from '../../electron/session/SessionPreferences';
import { PREVIEW_QUESTION_TYPES, sessionAnswerPreview } from '../lib/sessionAnswerPreview';
import { favoriteModelChoices, loadConfiguredModels, type ConfiguredModel } from '../utils/configuredModels';
import { Toast, ToastTitle } from './ui/toast';
import { WorkspaceHeading } from './desktop/DesktopShell';

type Retention = 'forever' | '7d' | '30d' | 'never';
interface Draft {
    preferences: SessionPreferences;
    mode: string;
    model: string;
    language: string;
    autoAnswer: boolean;
    retention: Retention;
}

async function readDraft(): Promise<Draft> {
    const api = window.electronAPI;
    const [preferences, mode, model, language, autoAnswer, retention] = await Promise.all([
        api.sessionPreferencesGet(), api.modesGetActive(), api.getCurrentModel(),
        api.getAiResponseLanguage(), api.getAutoAnswerEnabled(), api.getMeetingRetention(),
    ]);
    return { preferences, mode: mode?.id ?? '', model: model.model, language, autoAnswer, retention };
}

function requireSaved(result: { success: boolean; error?: string }, title: string) {
    if (!result.success) throw new Error(result.error || title + ' could not be saved.');
}

export default function SessionControlsPage({ onBack, onOpenAudioSettings, active }: {
    active: boolean; onBack: () => void; onOpenAudioSettings: () => void;
}) {
    const [saved, setSaved] = useState<Draft>();
    const [draft, setDraft] = useState<Draft>();
    const [modes, setModes] = useState<Array<{ id: string; name: string }>>([]);
    const [languages, setLanguages] = useState<Array<{ label: string; code: string }>>([]);
    const [models, setModels] = useState<ConfiguredModel[]>([]);
    const [question, setQuestion] = useState('Behavioral');
    const [expanded, setExpanded] = useState<'instructions' | 'languages' | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [savedToast, setSavedToast] = useState(false);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        if (!active || saved) return;
        let current = true;
        const api = window.electronAPI;
        void Promise.all([readDraft(), api.modesGetAll(), api.getAiResponseLanguages(), loadConfiguredModels()]).then(([settings, modeOptions, languageOptions, configured]) => {
            if (!current) return;
            setSaved(settings);
            setDraft(settings);
            setModes(modeOptions);
            setLanguages(languageOptions);
            setModels(favoriteModelChoices(configured, settings.preferences.favorites));
        }).catch(() => { if (current) setError('Could not load session preferences.'); });
        return () => { current = false; };
    }, [active, reload, saved]);

    if (!draft || !saved) return <div>
        <WorkspaceHeading title="Modes & Session" />
        {error ? <p role="alert">{error} <button onClick={() => { setError(''); setReload(value => value + 1); }}>Retry</button></p> : <p role="status">Loading preferences…</p>}
    </div>;

    const preferences = draft.preferences;
    const preview = sessionAnswerPreview(question, preferences);
    const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
    function update<K extends keyof Draft>(key: K, value: Draft[K]) {
        setDraft(current => current && ({ ...current, [key]: value }));
    }
    function presentation<K extends keyof SessionPreferences>(key: K, value: SessionPreferences[K]) {
        setDraft(current => current && ({ ...current, preferences: { ...current.preferences, [key]: value } }));
    }
    async function apply() {
        if (!draft || !saved || busy) return;
        const api = window.electronAPI;
        setBusy(true);
        setError('');
        setSavedToast(false);
        const undo: Array<() => Promise<unknown>> = [];
        const commit = async (write: () => Promise<unknown>, restore: () => Promise<unknown>) => {
            await write();
            undo.push(restore);
        };
        try {
            const current = await readDraft();
            const changed = <K extends keyof Draft>(key: K) => draft[key] !== saved[key];
            const requireResult = async (save: Promise<{ success: boolean; error?: string }>, title: string) => requireSaved(await save, title);
            const saveBehavior = (patch: Parameters<typeof api.setSessionBehaviorPreferences>[0]) =>
                requireResult(api.setSessionBehaviorPreferences(patch), 'Auto Answer and retention');

            if (changed('model') && !models.some(model => model.id === draft.model)) throw new Error('Choose a configured AI model.');
            if (changed('mode') && draft.mode && !modes.some(mode => mode.id === draft.mode)) throw new Error('Choose an available answer mode.');
            if (changed('language') && !languages.some(language => language.code === draft.language)) throw new Error('Choose an available response language.');

            if (changed('preferences')) {
                const patch = Object.fromEntries(Object.entries(draft.preferences).filter(([key, value]) =>
                    key !== 'favorites' && JSON.stringify(value) !== JSON.stringify(saved.preferences[key as keyof SessionPreferences])));
                if (Object.keys(patch).length) {
                    await commit(() => api.sessionPreferencesSave({ ...current.preferences, ...patch }, 'presentation'),
                        () => api.sessionPreferencesSave(current.preferences, 'presentation'));
                }
            }
            if (changed('language')) {
                await commit(() => requireResult(api.setAiResponseLanguage(draft.language), 'Response language'),
                    () => requireResult(api.setAiResponseLanguage(current.language), 'Response language'));
            }
            if (changed('model')) {
                await commit(() => requireResult(api.setDefaultModel(draft.model), 'AI model'),
                    () => requireResult(api.setDefaultModel(current.model), 'AI model'));
            }
            if (changed('autoAnswer') || changed('retention')) {
                const autoAnswer = changed('autoAnswer') ? { autoAnswerEnabled: draft.autoAnswer } : {};
                const retention = changed('retention') ? { meetingRetention: draft.retention } : {};
                await commit(() => saveBehavior({ ...autoAnswer, ...retention }), () => saveBehavior({
                    ...(changed('autoAnswer') ? { autoAnswerEnabled: current.autoAnswer } : {}),
                    ...(changed('retention') ? { meetingRetention: current.retention } : {}),
                }));
            }
            if (changed('mode')) await requireResult(api.modesSetActive(draft.mode || null), 'Answer mode');
        } catch (error) {
            let restored = true;
            for (const restore of undo.reverse()) {
                try { await restore(); }
                catch { restored = false; }
            }
            await readDraft().then(setSaved).catch(() => {});
            const message = error instanceof Error ? error.message : 'Could not save preferences.';
            setError(restored ? message : message + ' Some settings could not be restored. Review your draft before retrying.');
            setBusy(false);
            return;
        }
        try {
            const current = await readDraft();
            setSaved(current);
            setDraft(current);
            setSavedToast(true);
        } catch {
            setError('Preferences were saved, but could not be reloaded. Restart Sneak-Peek to reload them.');
        } finally {
            setBusy(false);
        }
    }

    function segments<K extends 'format' | 'length' | 'tone'>(label: string, key: K, options: Array<[SessionPreferences[K], string]>) {
        return <div className="sp-pref-row"><span>{label}</span><div role="group" aria-label={label} className="sp-segments">
            {options.map(([id, title]) => <button key={id} type="button" aria-pressed={preferences[key] === id} onClick={() => presentation(key, id)}>
                {preferences[key] === id && <motion.span className="sp-segment-active" aria-hidden="true"
                    layoutId={'session-preference-' + key} transition={{ duration: 0.16 }} />}
                <span>{title}</span>
            </button>)}
        </div></div>;
    }
    function toggle(label: string, value: boolean, onChange: (value: boolean) => void) {
        return <label className="sp-pref-row"><span>{label}</span>
            <input role="switch" type="checkbox" checked={value} aria-checked={value} onChange={event => onChange(event.currentTarget.checked)} /></label>;
    }

    return <div className="sp-modes-workspace">
        <WorkspaceHeading title="Modes & Session" description="Configure how Sneak-Peek responds in your next session." />
        <fieldset disabled={busy}>
            <div className="sp-modes-grid">
                <section className="sp-card sp-pref-card">
                    <h2>Session preferences</h2>
                    <div className="sp-pref-selectors">
                        <label>Answer mode<select value={draft.mode} onChange={event => update('mode', event.target.value)}>
                            <option value="">Off · General assistant</option>{modes.map(mode => <option value={mode.id} key={mode.id}>{mode.name}</option>)}
                        </select></label>
                        <label>AI model<select value={draft.model} onChange={event => update('model', event.target.value)}>
                            {!models.some(model => model.id === draft.model) && <option value={draft.model}>{draft.model || 'No selected model'}</option>}
                            {models.map(model => <option value={model.id} key={model.id}>{model.label}</option>)}
                        </select></label>
                        <label>Response language<select value={draft.language} onChange={event => update('language', event.target.value)}>
                            {languages.map(language => <option key={language.code} value={language.code}>{language.label}</option>)}
                        </select></label>
                    </div>
                    {segments('Answer format', 'format', [['script', 'Script'], ['script-bullets', 'Script + bullets'], ['bullets', 'Bullets']])}
                    {segments('Answer length', 'length', [['short', 'Short'], ['medium', 'Balanced'], ['long', 'Long']])}
                    {segments('Tone', 'tone', [['simple', 'Simple'], ['formal', 'Formal']])}
                </section>
                <section className="sp-card sp-pref-card">
                    <h2>Advanced preferences</h2>
                    {toggle('Enable STAR method', preferences.star, value => presentation('star', value))}
                    {toggle('Use filler words', preferences.fillerWords, value => presentation('fillerWords', value))}
                    {toggle('Auto Answer', draft.autoAnswer, value => update('autoAnswer', value))}
                    <label className="sp-pref-row"><span>Session retention</span>
                        <select value={draft.retention} onChange={event => update('retention', event.currentTarget.value as Retention)}>
                            <option value="never">Do not save</option>
                            <option value="7d">7 days</option>
                            <option value="30d">30 days</option>
                            <option value="forever">Keep indefinitely</option>
                        </select>
                    </label>
                    <div className="sp-advanced-links">
                        <button type="button" aria-expanded={expanded === 'instructions'} onClick={() => setExpanded(expanded === 'instructions' ? null : 'instructions')}>AI instructions <ChevronRight size={14} /></button>
                        <button type="button" aria-expanded={expanded === 'languages'} onClick={() => setExpanded(expanded === 'languages' ? null : 'languages')}>Code languages <ChevronRight size={14} /></button>
                    </div>
                </section>
            </div>
            {expanded === 'instructions' && <section className="sp-card sp-pref-card">
                <label>AI instructions<textarea maxLength={6000} value={preferences.instructions} onChange={event => presentation('instructions', event.target.value)} /></label>
            </section>}
            {expanded === 'languages' && <section className="sp-card sp-pref-card sp-pref-selectors">
                {(Object.keys(CODE_LANGUAGES) as Array<keyof typeof CODE_LANGUAGES>).map(key => <label key={key}>
                    {{ dsa: 'DSA', oop: 'Object-oriented programming', database: 'Database queries', ml: 'AI / Machine learning' }[key]}
                    <select value={preferences.codeLanguages[key]} onChange={event => presentation('codeLanguages', { ...preferences.codeLanguages, [key]: event.target.value })}>
                        {CODE_LANGUAGES[key].map(value => <option key={value}>{value}</option>)}
                    </select>
                </label>)}
            </section>}
            <section className="sp-card sp-pref-card sp-example" aria-label="Answer example">
                <header><div><h2>See an example</h2><p>Changes update this preview instantly.</p></div>
                    <label>Question type <select value={question} onChange={event => setQuestion(event.target.value)}>
                        {PREVIEW_QUESTION_TYPES.map(type => <option key={type}>{type}</option>)}
                    </select></label>
                </header>
                <div className="sp-example-question"><small>Example question</small><div>{preview.question}</div></div>
                {preview.fictional && <p className="sp-example-note">Fictional example. Replace it with your own experience.</p>}
                <div key={preview.answer} className="sp-example-answer"><ReactMarkdown>{preview.answer}</ReactMarkdown></div>
                {preview.code && <pre><code>{preview.code.text}</code></pre>}
            </section>
            <footer className="sp-mode-footer">
                <p>Settings apply to future requests.</p>
                <button type="button" className="sp-secondary" disabled={!dirty} onClick={() => { setDraft(saved); setError(''); }}>Reset changes</button>
                <button type="button" className="sp-primary" disabled={!dirty} onClick={() => void apply()}>{busy ? 'Saving…' : 'Save preferences'}</button>
            </footer>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <Toast className="sp-preferences-toast" open={savedToast} onOpenChange={setSavedToast} duration={2600}>
            <ToastTitle><Check size={15} /> Preferences saved</ToastTitle>
        </Toast>
        <div className="sp-mode-links">
            <button type="button" onClick={onOpenAudioSettings}>Transcription settings</button>
            <button type="button" onClick={onBack}>Back to workspace</button>
        </div>
    </div>;
}
