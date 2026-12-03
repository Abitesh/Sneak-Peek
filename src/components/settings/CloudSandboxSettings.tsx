import React, { useEffect, useRef, useState } from 'react';

interface Allowances { creditsRemaining: number; requestsRemaining: number }
interface Connection { models: string[]; entitlements: Allowances }

export function CloudSandboxSettings() {
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:8787');
  const [connection, setConnection] = useState<Connection>();
  const [model, setModel] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stream, setStream] = useState(true);
  const key = useRef<HTMLInputElement>(null);
  const active = useRef<string | undefined>(undefined);
  const control = window.electronAPI.cloudSandboxControl;
  useEffect(() => {
    const release = window.electronAPI.onCloudSandboxToken((id, text) => {
      if (active.current === id) setAnswer(current => current + text);
    });
    return () => {
      active.current = undefined;
      release();
      void control('disconnect').catch(() => undefined);
    };
  }, [control]);
  const showError = (cause: unknown) => setError(cause instanceof Error ? cause.message : 'The Cloud sandbox operation failed.');

  async function connect() {
    const secret = key.current?.value;
    if (key.current) key.current.value = '';
    setError('');
    setBusy(true);
    try {
      const next: Connection = await control('connect', { endpoint, secret });
      setConnection(next);
      setModel('');
    } catch (cause) { showError(cause); }
    finally { setBusy(false); }
  }

  async function submit() {
    const id = crypto.randomUUID();
    active.current = id;
    setBusy(true);
    setError('');
    setAnswer('');
    try {
      const result = await control('answer', { id, model, question, stream });
      if (active.current !== id) return;
      if (result.status === 'completed') setAnswer(result.text);
      else setAnswer('');
    } catch (cause) {
      if (active.current === id) showError(cause);
    } finally {
      if (active.current === id) {
        active.current = undefined;
        setBusy(false);
        void control('allowances').then((entitlements: Allowances) => {
          setConnection(current => current && { ...current, entitlements });
        }).catch(() => undefined);
      }
    }
  }

  const field = 'rounded-lg bg-[var(--ui2-control,#243C58)] px-3 py-2 text-text-primary';
  const button = field + ' disabled:opacity-50';
  return <section className="mb-6 space-y-4 rounded-xl border border-white/10 bg-[var(--ui2-panel,#182943)] p-6">
    <h3 className="text-lg font-semibold">Sneak-Peek Cloud sandbox</h3>
    <p className="text-sm text-text-secondary">Connect to Cloud v0.2.0 on this computer. These are mock answers. The sandbox receives only the question you submit here and the app’s answer instructions. Your credential stays in memory until disconnect.</p>
    {!connection ? <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); void connect(); }}>
      <label className="grid gap-1 text-sm">Sandbox address<input className={field} value={endpoint} onChange={event => setEndpoint(event.target.value)} required /></label>
      <label className="grid gap-1 text-sm">Sandbox credential<input ref={key} className={field} type="password" autoComplete="off" required /></label>
      <button className={button} disabled={busy}>Connect</button>
    </form> : <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <p className="text-sm">{connection.entitlements.requestsRemaining} requests · {connection.entitlements.creditsRemaining} synthetic microcredits remaining</p>
      <label className="grid gap-1 text-sm">Sandbox model<select className={field} value={model} onChange={event => setModel(event.target.value)} disabled={busy} required>
        <option value="">Choose model</option>
        {connection.models.map(alias => <option key={alias} value={alias}>{alias}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Question<textarea className={field} maxLength={4096} value={question} onChange={event => setQuestion(event.target.value)} disabled={busy} required /></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={stream} disabled={busy} onChange={event => setStream(event.target.checked)} /> Stream the answer</label>
      <div className="flex flex-wrap gap-3">
        <button className={button} disabled={busy || !model || !question.trim()}>Send to sandbox</button>
        <button type="button" className={button} disabled={!busy} onClick={() => { void control('stop').catch(showError); }}>Stop sandbox answer</button>
        <button type="button" className={button} onClick={() => {
          active.current = undefined;
          setConnection(undefined);
          setBusy(false);
          setAnswer('');
          setQuestion('');
          void control('disconnect').catch(showError);
        }}>Disconnect</button>
      </div>
    </form>}
    {answer && <p className="whitespace-pre-wrap text-sm" aria-label="Sandbox answer">{answer}</p>}
    {busy && <p role="status" className="text-sm">Working…</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}
