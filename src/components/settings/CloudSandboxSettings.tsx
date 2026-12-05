import React, { useEffect, useRef, useState } from 'react';
import type { Entitlement, PreviewAllowanceKind, PreviewEmbedding, PreviewTranscription, PreviewResearchResource, SourceMetadata } from '@sneak-peek/sdk';
import { CLOUD_SOURCE_SELECTION_LIMIT, type CloudAccountView, type CloudConnectionView, type CloudProfile } from '../../types/cloudSandbox';

const field = 'rounded-lg bg-[var(--ui2-control,#243C58)] px-3 py-2 text-text-primary';
const button = field + ' disabled:opacity-50';
const action = window.electronAPI.cloudSandboxControl;

const allowanceLabels: Record<PreviewAllowanceKind, string> = {
  'developer-credits': 'Developer microcredits',
  'developer-requests': 'Developer requests',
  'embedding-tokens': 'Embedding tokens',
  'audio-seconds': 'Audio seconds',
  'research-requests': 'Research requests',
};

function CloudAccountDetails({ details }: { details: CloudAccountView }) {
  return <div className="space-y-3 text-sm" aria-label="Cloud account and billing">
    {details.account && <p>
      {details.account.displayName && <>{details.account.displayName} · </>}
      {details.account.email} · {details.account.status}
      {details.account.methods?.length ? <> · {details.account.methods.join(', ')}</> : null}
    </p>}
    {details.subscription && <p>
      Subscription: {details.subscription.offering?.plan ?? 'none'} · {details.subscription.status}
      {details.subscription.expiresAt && <> · Ends {new Date(details.subscription.expiresAt).toLocaleString()}</>}
    </p>}
    {!!details.allowances?.data.length && <div aria-label="Remaining plan allowances">
      <p className="font-medium">Plan allowances</p>
      <ul className="space-y-1 pt-2">
        {details.allowances.data.map(({ kind, remaining, limit }) => <li key={kind}>
          {allowanceLabels[kind]} · {remaining.toLocaleString()} of {limit.toLocaleString()} remaining
        </li>)}
      </ul>
    </div>}
    {details.usage && <details>
      <summary>Recent usage ({details.usage.length})</summary>
      <ul className="space-y-1 pt-2">
        {details.usage.slice(0, 20).map(record => <li key={record.id}>
          {record.model} · {record.status} · {record.charged === null ? 'Charge pending or unavailable' : `${record.charged} synthetic microcredits`}
        </li>)}
      </ul>
    </details>}
    {details.billing && <details>
      <summary>Recent billing activity ({details.billing.length})</summary>
      <ul className="space-y-1 pt-2">
        {details.billing.map(invoice => <li key={invoice.id}>
          {invoice.offering.id} · {invoice.state}
          {invoice.amountMinor !== null && invoice.currency && <> · {invoice.amountMinor} minor units ({invoice.currency})</>}
        </li>)}
      </ul>
    </details>}
  </div>;
}

export function CloudSandboxSettings() {
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:8787');
  const [profile, setProfile] = useState<CloudProfile>('0.2.0');
  const [loginMethod, setLoginMethod] = useState<'credential' | 'password'>('credential');
  const [connection, setConnection] = useState<CloudConnectionView>();
  const [details, setDetails] = useState<CloudAccountView>();
  const [sources, setSources] = useState<SourceMetadata[]>();
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [modelDetails, setModelDetails] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [workKind, setWorkKind] = useState<'answer' | 'capability'>();
  const [stream, setStream] = useState(true);
  const [includePrevious, setIncludePrevious] = useState(false);
  const [operation, setOperation] = useState<'embeddings' | 'transcription'>();
  const [capabilityInput, setCapabilityInput] = useState('');
  const [consent, setConsent] = useState(false);
  const [research, setResearch] = useState<PreviewResearchResource[]>();
  const [evidenceStatus, setEvidenceStatus] = useState('');
  const [capabilityResult, setCapabilityResult] = useState<PreviewEmbedding | PreviewTranscription>();
  const key = useRef<HTMLInputElement>(null);
  const email = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const evidenceConsent = useRef<HTMLInputElement>(null);
  const researchConsent = useRef<HTMLInputElement>(null);
  const requestOwner = useRef<{ id?: string; generation: number }>({ generation: 0 });
  useEffect(() => {
    const ownership = requestOwner.current;
    const release = window.electronAPI.onCloudSandboxToken((id, text) => {
      if (ownership.id === id) setAnswer(current => current + text);
    });
    return () => {
      ownership.generation++;
      ownership.id = undefined;
      release();
      void action('disconnect').catch(() => undefined);
    };
  }, []);

  const showError = (cause: unknown) => setError(cause instanceof Error ? cause.message : 'The Cloud sandbox operation failed.');

  async function connect() {
    const generation = ++requestOwner.current.generation;
    const secret = key.current?.value;
    const address = email.current?.value;
    if (key.current) key.current.value = '';
    setError('');
    setBusy(true);
    try {
      const next: CloudConnectionView = loginMethod === 'password'
        ? await action('login', { endpoint, profile, email: address, password: secret })
        : await action('connect', { endpoint, profile, secret });
      if (requestOwner.current.generation !== generation) return;
      setConnection(next);
      setModel('');
    } catch (cause) { if (requestOwner.current.generation === generation) showError(cause); }
    finally { if (requestOwner.current.generation === generation) setBusy(false); }
  }

  function refreshAllowances(generation: number) {
    void action('allowances').then((entitlements: Entitlement) => {
      if (requestOwner.current.generation === generation) setConnection(current => current && { ...current, entitlements });
    }).catch(() => undefined);
  }

  async function submit(replace = false) {
    const generation = requestOwner.current.generation;
    const id = crypto.randomUUID();
    requestOwner.current.id = id;
    setWorkKind('answer');
    setBusy(true);
    setError('');
    setAnswer('');
    setModelDetails('');
    setIncludePrevious(false);
    try {
      const result = await action('answer', { id, model, question, stream, sourceIds, replace, includePrevious });
      if (requestOwner.current.id !== id || requestOwner.current.generation !== generation) return;
      if (result.status === 'completed') {
        setAnswer(result.text);
        const { provider, actualModel } = result.metadata;
        setModelDetails(`${provider} · ${actualModel}`);
      } else setAnswer('');
    } catch (cause) {
      if (requestOwner.current.id === id && requestOwner.current.generation === generation) {
        setAnswer('');
        showError(cause);
      }
    } finally {
      if (requestOwner.current.id === id && requestOwner.current.generation === generation) {
        requestOwner.current.id = undefined;
        setWorkKind(undefined);
        setBusy(false);
        refreshAllowances(generation);
      }
    }
  }

  async function showDetails() {
    const generation = requestOwner.current.generation;
    setBusy(true);
    setError('');
    try {
      const value = await action('details', { billing: true });
      if (requestOwner.current.generation === generation) setDetails(value);
    } catch (cause) { if (requestOwner.current.generation === generation) showError(cause); }
    finally { if (requestOwner.current.generation === generation) setBusy(false); }
  }

  async function loadSources() {
    const generation = requestOwner.current.generation;
    setBusy(true);
    setError('');
    try {
      const value: SourceMetadata[] = await action('sources');
      if (requestOwner.current.generation === generation) {
        setSources(value);
        setSourceIds(ids => ids.filter(id => value.some(source => source.id === id)));
      }
    } catch (cause) { if (requestOwner.current.generation === generation) showError(cause); }
    finally { if (requestOwner.current.generation === generation) setBusy(false); }
  }

  async function runCapability() {
    if (!operation || !consent) return;
    const generation = requestOwner.current.generation;
    const id = crypto.randomUUID();
    const isCurrent = () => requestOwner.current.generation === generation && requestOwner.current.id === id;
    requestOwner.current.id = id;
    setWorkKind('capability');
    setBusy(true);
    setError('');
    setCapabilityResult(undefined);
    setConsent(false);
    try {
      let input = capabilityInput;
      if (operation === 'transcription') {
        const selected = file.current?.files?.[0];
        if (!selected || selected.size > 65_536) throw new Error('Select a PCM WAV file of at most 64 KiB.');
        const bytes = new Uint8Array(await selected.arrayBuffer());
        if (!isCurrent()) return;
        input = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
        if (file.current) file.current.value = '';
      }
      const response = await action(operation, { model, input, consent: true });
      if (isCurrent() && response.status === 'completed') setCapabilityResult(response.result);
    } catch (cause) { if (isCurrent()) showError(cause); }
    finally {
      if (isCurrent()) {
        requestOwner.current.id = undefined;
        setWorkKind(undefined);
        setBusy(false);
        refreshAllowances(generation);
      }
    }
  }

  async function loadResearch() {
    const generation=requestOwner.current.generation;
    setBusy(true);
    setError('');
    try {
      const result=await action('research-catalog');
      if(requestOwner.current.generation===generation)setResearch(result.data);
    } catch(cause) {
      if(requestOwner.current.generation===generation)showError(cause);
    } finally {
      if(requestOwner.current.generation===generation)setBusy(false);
    }
  }

  async function runEvidence(operation:'evidence-upload'|'evidence-research', data:FormData) {
    const generation=requestOwner.current.generation;
    const id=crypto.randomUUID();
    const isCurrent=()=>requestOwner.current.generation===generation&&requestOwner.current.id===id;
    requestOwner.current.id=id;
    setBusy(true);
    setWorkKind('capability');
    setError('');
    setEvidenceStatus('');
    try {
      if(!data.has('authorize'))throw new Error('Authorize the selected Cloud transfer.');
      let payload:Record<string,unknown>={authorize:true,resourceId:data.get('resourceId')};
      if(operation==='evidence-upload') {
        const document=data.get('document');
        if(!(document instanceof File)||document.size<1||document.size>24_000)
          throw new Error('Select a document no larger than 24 KB.');
        const format=document.name.split('.').at(-1)?.toLowerCase();
        if(!format||!['txt','md','csv','json'].includes(format))
          throw new Error('Select TXT, Markdown, CSV or JSON.');
        const input=new Uint8Array(await document.arrayBuffer());
        if(!isCurrent())return;
        payload={authorize:true,label:String(data.get('label')??'').trim(),format,
          content:btoa(Array.from(input,byte=>String.fromCharCode(byte)).join(''))};
      }
      const result=await action(operation,payload);
      if(!isCurrent()||result.status!=='completed')return;
      const sources=await action('sources');
      if(!isCurrent())return;
      setSources(sources);
      setEvidenceStatus(result.result.duplicate?'Existing Cloud evidence is ready to select.':'Cloud evidence is ready to select.');
    } catch(cause) {
      if(isCurrent())showError(cause);
    } finally {
      if(isCurrent()) {
        requestOwner.current.id=undefined;
        setWorkKind(undefined);
        setBusy(false);
      }
    }
  }

  async function stop() {
    const generation = requestOwner.current.generation;
    requestOwner.current.id = undefined;
    setWorkKind(undefined);
    if (workKind === 'answer') setAnswer('');
    try { await action('stop'); }
    catch (cause) { if (requestOwner.current.generation === generation) showError(cause); }
    finally {
      if (requestOwner.current.generation === generation && !requestOwner.current.id) {
        setBusy(false);
        refreshAllowances(generation);
      }
    }
  }

  function close(logout: boolean) {
    const generation = ++requestOwner.current.generation;
    requestOwner.current.id = undefined;
    setWorkKind(undefined);
    setConnection(undefined);
    setDetails(undefined);
    setSources(undefined);
    setSourceIds([]);
    setAnswer('');
    setModelDetails('');
    setQuestion('');
    setIncludePrevious(false);
    setOperation(undefined);
    setCapabilityInput('');
    setCapabilityResult(undefined);
    setConsent(false);
    setResearch(undefined);
    setEvidenceStatus('');
    setError('');
    setBusy(logout);
    void action(logout ? 'logout' : 'disconnect').catch(cause => {
      if (requestOwner.current.generation === generation) showError(cause);
    }).finally(() => {
      if (requestOwner.current.generation === generation) setBusy(false);
    });
  }

  const selected = connection?.models.find(entry => entry.id === model);
  const capabilities = connection?.kind === 'session' && selected?.provider === 'fixture' ? selected.capabilities : [];
  return <section className="mb-6 space-y-4 rounded-xl border border-white/10 bg-[var(--ui2-panel,#182943)] p-6">
    <h3 className="text-lg font-semibold">Sneak-Peek Cloud sandbox</h3>
    <p className="text-sm text-text-secondary">
      Use a local Cloud test server. Answers and charges are synthetic. Send questions, selected Cloud sources or a separate capability input. Your credential stays in memory until disconnect.
    </p>
    {!connection ? <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); void connect(); }}>
      <label className="grid gap-1 text-sm">Cloud contract<select className={field} value={profile}
        onChange={event => setProfile(event.target.value as CloudProfile)} disabled={busy}>
        <option value="0.2.0">Account sandbox (0.2.0)</option>
        <option value="0.3.0-fixture.2">Customer preview (0.3.0-fixture.2)</option>
        <option value="0.3.0-fixture.3">Customer preview (0.3.0-fixture.3)</option>
        <option value="0.3.0-fixture.4">Evidence preview (0.3.0-fixture.4)</option>
        <option value="0.3.0-fixture.5">Plan allowances preview (0.3.0-fixture.5)</option>
      </select></label>
      <label className="grid gap-1 text-sm">Sandbox address<input className={field} value={endpoint}
        onChange={event => setEndpoint(event.target.value)} disabled={busy} required /></label>
      <label className="grid gap-1 text-sm">Connection method<select className={field} value={loginMethod}
        onChange={event => setLoginMethod(event.target.value as 'credential' | 'password')} disabled={busy}>
        <option value="credential">Session or test API key</option><option value="password">Email and password</option>
      </select></label>
      {loginMethod === 'password' && <label className="grid gap-1 text-sm">Cloud email<input ref={email} className={field}
        type="email" maxLength={254} autoComplete="username" required /></label>}
      <label className="grid gap-1 text-sm">{loginMethod === 'password' ? 'Cloud password' : 'Sandbox credential'}
        <input key={loginMethod} ref={key} className={field} type="password" autoComplete={loginMethod === 'password' ? 'current-password' : 'off'} required />
      </label>
      <button type="submit" className={button} disabled={busy}>{loginMethod === 'password' ? 'Sign in' : 'Connect'}</button>
    </form> : <>
      <p className="text-sm">
        {connection.entitlements.requestsRemaining} requests · {connection.entitlements.creditsRemaining} synthetic microcredits remaining
        {connection.entitlements.expiresAt && <> · Allowance expires {new Date(connection.entitlements.expiresAt).toLocaleString()}</>}
        {connection.expiresAt && <> · Session expires {new Date(connection.expiresAt).toLocaleString()}</>}
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={button} disabled={busy} onClick={() => void showDetails()}>Account, usage and billing</button>
        {connection.kind === 'session' && <button type="button" className={button} onClick={() => close(true)}>Sign out</button>}
        <button type="button" className={button} onClick={() => close(false)}>Disconnect</button>
      </div>
      {details && <CloudAccountDetails details={details} />}
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label className="grid gap-1 text-sm">Sandbox model<select className={field} value={model} onChange={event => {
          setModel(event.target.value); setOperation(undefined); setConsent(false); setCapabilityResult(undefined); setIncludePrevious(false);
        }} disabled={busy} required>
          <option value="">Choose model</option>
          {connection.models.map(entry => <option key={entry.id} value={entry.id}>{entry.id}</option>)}
        </select></label>
        {connection.models.length === 0 && <p className="text-sm">Cloud has no available models for this account.</p>}
        <label className="grid gap-1 text-sm">Question<textarea className={field} maxLength={4096} value={question}
          onChange={event => setQuestion(event.target.value)} required /></label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={includePrevious} disabled={busy}
          onChange={event => setIncludePrevious(event.target.checked)} /> Include the last source-free Cloud turn in this request</label>
        {connection.profile !== '0.2.0' && connection.kind === 'session' && <div className="space-y-2">
          <button type="button" className={button} disabled={busy} onClick={() => void loadSources()}>Load Cloud sources</button>
          {sources && <fieldset className="space-y-1" disabled={busy}>
            <legend className="text-sm">Include saved Cloud sources in this answer</legend>
            {sources.length === 0 && <p className="text-sm">No Cloud sources are available.</p>}
            {sources.map(source => <label key={source.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sourceIds.includes(source.id)}
                disabled={sourceIds.length >= CLOUD_SOURCE_SELECTION_LIMIT && !sourceIds.includes(source.id)}
                onChange={event => setSourceIds(ids => event.target.checked ? [...ids, source.id] : ids.filter(id => id !== source.id))} />
              {source.label} · {source.kind}
            </label>)}
          </fieldset>}
        </div>}
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={stream} disabled={busy}
          onChange={event => setStream(event.target.checked)} /> Stream the answer</label>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className={button} disabled={busy || !model || !question.trim()}>Send to sandbox</button>
          <button type="button" className={button} disabled={workKind !== 'answer' || !question.trim()} onClick={() => void submit(true)}>Replace answer</button>
          <button type="button" className={button} disabled={!workKind} onClick={() => { void stop(); }}>Stop sandbox answer</button>
        </div>
      </form>
      {(connection.profile==='0.3.0-fixture.4'||connection.profile==='0.3.0-fixture.5')&&connection.kind==='session'&&<section className="space-y-3" aria-label="Cloud evidence transfer">
        <form className="space-y-2" onSubmit={event=>{
          event.preventDefault();
          const form=event.currentTarget;
          const data=new FormData(form);
          form.reset();
          void runEvidence('evidence-upload',data);
        }}>
          <fieldset className="space-y-2" disabled={busy}>
            <legend>Import a selected document</legend>
            <label className="grid gap-1 text-sm">Evidence label<input name="label" className={field} maxLength={108} required /></label>
            <label className="grid gap-1 text-sm">TXT, Markdown, CSV or JSON<input name="document" className={field} type="file" accept=".txt,.md,.csv,.json" onChange={()=>{if(evidenceConsent.current)evidenceConsent.current.checked=false;}} required /></label>
            <label className="flex gap-2 text-sm"><input ref={evidenceConsent} name="authorize" type="checkbox" required /> Send this selected document to Cloud</label>
            <button type="submit" className={button}>Import document</button>
          </fieldset>
        </form>
        <button type="button" className={button} disabled={busy} onClick={()=>void loadResearch()}>Load approved research</button>
        {research?.length===0&&<p className="text-sm">No approved research resources are available.</p>}
        {Boolean(research?.length)&&<form className="space-y-2" onSubmit={event=>{
          event.preventDefault();
          const form=event.currentTarget;
          const data=new FormData(form);
          form.reset();
          void runEvidence('evidence-research',data);
        }}>
          <fieldset className="space-y-2" disabled={busy}>
            <legend>Retrieve approved research</legend>
            <label className="grid gap-1 text-sm">Approved resource<select className={field} name="resourceId" onChange={()=>{if(researchConsent.current)researchConsent.current.checked=false;}}>
              {research?.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
            </select></label>
            <label className="flex gap-2 text-sm"><input ref={researchConsent} name="authorize" type="checkbox" required /> Save selected research to Cloud evidence</label>
            <button type="submit" className={button}>Retrieve resource</button>
          </fieldset>
        </form>}
        {evidenceStatus&&<p role="status" className="text-sm">{evidenceStatus}</p>}
      </section>}
      {capabilities.some(value => value === 'embeddings' || value === 'transcription') && <form className="space-y-3"
        onSubmit={event => { event.preventDefault(); void runCapability(); }}>
        <label className="grid gap-1 text-sm">Cloud capability<select className={field} value={operation ?? ''} disabled={busy} onChange={event => {
          setOperation(event.target.value ? event.target.value as 'embeddings' | 'transcription' : undefined);
          setConsent(false); setCapabilityResult(undefined);
        }}>
          <option value="">Choose capability</option>
          {capabilities.includes('embeddings') && <option value="embeddings">Text embedding</option>}
          {capabilities.includes('transcription') && <option value="transcription">Audio transcription</option>}
        </select></label>
        {operation === 'embeddings' && <label className="grid gap-1 text-sm">Text to embed<textarea className={field} value={capabilityInput}
          disabled={busy} maxLength={8192} onChange={event => { setCapabilityInput(event.target.value); setConsent(false); }} required /></label>}
        {operation === 'transcription' && <label className="grid gap-1 text-sm">PCM WAV file (64 KiB max)<input ref={file}
          className={field} type="file" accept=".wav,audio/wav" disabled={busy} onChange={() => setConsent(false)} required /></label>}
        {operation && <label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} disabled={busy}
          onChange={event => setConsent(event.target.checked)} /> Send this selected input to Cloud</label>}
        <button type="submit" className={button} disabled={busy || !consent || !operation}>Run capability</button>
      </form>}
      {capabilityResult && <div className="text-sm" aria-label="Cloud capability result">
        <p>{capabilityResult.actual_model} · {capabilityResult.usage.count} {capabilityResult.usage.unit}</p>
        {'text' in capabilityResult ? <p className="whitespace-pre-wrap">{capabilityResult.text}</p> : <details>
          <summary>Embedding vector ({capabilityResult.embedding.length} dimensions)</summary>
          <p className="break-all">{JSON.stringify(capabilityResult.embedding)}</p>
        </details>}
      </div>}
    </>}
    {answer && <p className="whitespace-pre-wrap text-sm" aria-label="Sandbox answer">{answer}</p>}
    {modelDetails && <p className="text-sm text-text-secondary">{modelDetails}</p>}
    {busy && <p role="status" className="text-sm">Working…</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}
