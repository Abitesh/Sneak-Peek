import { useEffect, useState } from 'react';
import { MEMORY_CATEGORIES, type MemoryCategory, type RetainedMemoryEntry, type RetainedMemoryInput, type RetainedMemoryView } from '../../../electron/intelligence/memory/RetainedMemoryTypes';

const labels: Record<MemoryCategory, string> = {
  fact: 'Confirmed fact', preference: 'Preference', 'project-reference': 'Project reference',
  'meeting-decision': 'Meeting decision', 'open-task': 'Open task',
};
const empty: RetainedMemoryInput = { category: 'fact', topic: '', text: '', expiresInDays: 90 };

export function RetainedMemorySettings() {
  const [view, setView] = useState<RetainedMemoryView>();
  const [draft, setDraft] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [clearPending, setClearPending] = useState(false);

  useEffect(() => {
    let active = true;
    window.electronAPI.getRetainedMemory().then(data => { if (active) setView(data); })
      .catch(() => { if (active) setError('Saved memory is unavailable.'); });
    return () => { active = false; };
  }, []);

  async function apply(action: () => Promise<boolean | RetainedMemoryEntry>, success: string, after?: () => void) {
    setBusy(true);
    setStatus('');
    setError('');
    try {
      if (!await action()) throw new Error('The change could not be saved.');
      after?.();
      setView(await window.electronAPI.getRetainedMemory());
      setStatus(success);
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : 'The change could not be saved.');
    } finally { setBusy(false); }
  }

  return <section className="rounded-xl border border-border-subtle bg-bg-item-surface p-5 space-y-4" aria-label="Saved memory">
    <h3 className="text-sm font-semibold text-text-primary">Saved memory</h3>
    <p className="text-xs leading-relaxed text-text-secondary">Save short notes that you confirm. Session history is stored separately. To find a note, ask “recall saved memory about” followed by its topic. For project notes, add ‘for project “Project name”’ using straight quotes. For meeting notes, ask from that meeting’s chat.</p>
    {!view && !error && <p role="status">Loading saved memory…</p>}
    {view && <>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={view.enabled} disabled={busy} onChange={event => {
          const enabled = event.currentTarget.checked;
          void apply(() => window.electronAPI.setRetainedMemoryEnabled(enabled), enabled ? 'Saved memory enabled.' : 'Saved memory disabled.');
        }} /> Use saved memory
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={view.externalEnabled} disabled={busy} onChange={event => {
          const enabled = event.currentTarget.checked;
          void apply(() => window.electronAPI.setExternalMemoryDataEnabled(enabled), enabled ? 'Hindsight data access allowed.' : 'Hindsight data access disabled.');
        }} /> Allow configured Hindsight to process meeting summaries and recall queries
      </label>
      <p className="text-xs text-text-secondary">This permission works with your Hindsight setup and provider privacy settings. The notes below stay in the local database.</p>
      {view.enabled && <form className="grid gap-3" onSubmit={event => {
        event.preventDefault();
        void apply(() => window.electronAPI.saveRetainedMemory(draft), draft.id ? 'Memory corrected.' : 'Memory saved.', () => setDraft(empty));
      }}>
        <fieldset disabled={busy} className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">Category
              <select value={draft.category} onChange={event => {
                const category = event.currentTarget.value as MemoryCategory;
                setDraft(current => ({ ...current, category,
                  projectId: category === 'meeting-decision' && !current.id ? undefined : current.projectId,
                  meetingId: category === 'project-reference' && !current.id ? undefined : current.meetingId }));
              }}>{MEMORY_CATEGORIES.map(category => <option value={category} key={category}>{labels[category]}</option>)}</select>
            </label>
            <label className="grid gap-1 text-sm">Keep for
              <select value={draft.expiresInDays} onChange={event => {
                const expiresInDays = Number(event.currentTarget.value) as RetainedMemoryInput['expiresInDays'];
                setDraft(current => ({ ...current, expiresInDays }));
              }}><option value="30">30 days</option><option value="90">90 days</option><option value="365">One year</option></select>
            </label>
          </div>
          <label className="grid gap-1 text-sm">Topic<input value={draft.topic} maxLength={120} required onChange={event => setDraft({ ...draft, topic: event.currentTarget.value })} /></label>
          <label className="grid gap-1 text-sm">Note to remember<textarea value={draft.text} maxLength={600} required rows={3}
            className="rounded-lg border border-border-subtle bg-bg-input p-2" onChange={event => setDraft({ ...draft, text: event.currentTarget.value })} /></label>
          {draft.category !== 'meeting-decision' && <label className="grid gap-1 text-sm">Linked project
            <select value={draft.projectId ?? ''} disabled={Boolean(draft.id)} required={draft.category === 'project-reference'} onChange={event =>
              setDraft({ ...draft, projectId: event.currentTarget.value || undefined, meetingId: undefined })}>
              <option value="">None</option>{view.projects.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}
            </select>
          </label>}
          {draft.category !== 'project-reference' && <label className="grid gap-1 text-sm">Linked meeting
            <select value={draft.meetingId ?? ''} disabled={Boolean(draft.id)} required={draft.category === 'meeting-decision'} onChange={event =>
              setDraft({ ...draft, meetingId: event.currentTarget.value || undefined, projectId: undefined })}>
              <option value="">None</option>{view.meetings.map(meeting => <option value={meeting.id} key={meeting.id}>{meeting.title}</option>)}
            </select>
          </label>}
          <div className="flex gap-2">
            <button className="sp-primary" type="submit">{draft.id ? 'Save correction' : 'Save memory'}</button>
            {draft.id && <button type="button" className="sp-secondary" onClick={() => setDraft(empty)}>Cancel edit</button>}
          </div>
        </fieldset>
      </form>}
      {view.entries.length ? <ul className="divide-y divide-border-subtle">
        {view.entries.map(entry => <li key={entry.id} className="py-3 grid gap-2">
          <div><strong className="text-sm">{entry.topic}</strong> <span className="text-xs text-text-secondary">{labels[entry.category]}</span></div>
          {entry.available && <p className="text-sm whitespace-pre-wrap break-words">{entry.text}</p>}
          <p className="text-xs text-text-secondary">Expires {new Date(entry.expiresAt).toLocaleDateString()}</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !view.enabled || !entry.available} className="sp-secondary" aria-label={`Edit memory ${entry.topic}`}
              onClick={() => setDraft(entry)}>Edit</button>
            <button type="button" disabled={busy} className="sp-secondary" aria-label={`Delete memory ${entry.topic}`} onClick={() =>
              void apply(() => window.electronAPI.removeRetainedMemory(entry.id), 'Memory deleted.', () => { if (draft.id === entry.id) setDraft(empty); })}>Delete</button>
          </div>
        </li>)}
      </ul> : <p className="text-xs text-text-secondary">No local notes saved.</p>}
      {clearPending ? <div className="space-y-2">
        <p className="text-sm">Delete all local notes and block Sneak-Peek from recalling earlier Hindsight entries? This leaves session history intact. Entries stored on Hindsight may still exist there.</p>
        <div className="flex gap-2">
          <button type="button" className="sp-secondary" disabled={busy} onClick={() => setClearPending(false)}>Cancel</button>
          <button type="button" className="sp-primary" disabled={busy} onClick={() =>
            void apply(() => window.electronAPI.clearRetainedMemory(), 'Saved memory cleared.', () => { setDraft(empty); setClearPending(false); })}>Confirm clear memory</button>
        </div>
      </div> : <button type="button" className="sp-secondary" disabled={busy} onClick={() => setClearPending(true)}>Clear saved memory</button>}
    </>}
    {status && <p role="status" className="text-xs">{status}</p>}
    {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
  </section>;
}
