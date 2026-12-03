import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

/** Explicit owner controls; viewing this panel never starts inference or a server. */
export function LocalAiSettings() {
  const [state,setState]=useState<any>();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const [secret,setSecret]=useState('');const [port,setPort]=useState(43127);const [adapter,setAdapter]=useState(false);
  const [chatScope,setChatScope]=useState(true);
  const refresh=useCallback(async()=>setState(await window.electronAPI.localAiControl('status')),[]);
  useEffect(()=>{void refresh().catch(()=>setError('Could not read local AI status.'));},[refresh]);
  const run=async(action:string,value?:unknown)=>{
    setBusy(true);setError('');setSecret('');
    try{const result=await window.electronAPI.localAiControl(action,value);if(result?.secret)setSecret(result.secret);await refresh();}
    catch(e){setError(e instanceof Error?e.message:'The operation failed.');}
    finally{setBusy(false);}
  };
  const button='px-3 py-2 rounded-lg bg-[var(--ui2-control,#243C58)] text-text-primary disabled:opacity-50';
  return <section className="space-y-4 mb-6 p-6 rounded-xl border border-white/10 bg-[var(--ui2-panel,#182943)]" aria-label="Local AI and API">
    <h3 className="text-lg font-semibold text-text-primary">Sneak-Peek AI &amp; local API</h3>
    <p className="text-sm text-text-secondary">Qwen3 1.7B · MLX · Apache 2.0. Runs locally on supported Apple silicon Macs. Starting makes the model available; select it explicitly in the model picker. Both services stop when the app closes.</p>
    <p className="text-sm">{state?.model.running?'Model ready':state?.model.available?'Model installed, stopped':'Model unavailable. See the local AI setup guide.'} · {state?.model.adapter?'Experimental LoRA':'Pretrained model'} · 4,096 input tokens</p>
    <div className="flex flex-wrap gap-3 items-center">
      {state?.model.adapterAvailable&&<label className="text-sm flex gap-2"><input type="checkbox" checked={adapter} disabled={busy||state?.model.running} onChange={e=>setAdapter(e.target.checked)}/> Use experimental trained adapter (failed quality acceptance)</label>}
      <button className={button} disabled={busy||!state?.model.available} onClick={()=>void run(state?.model.running?'model-stop':'model-start',adapter)}>{state?.model.running?'Stop local model':'Start local model'}</button>
      <button className={button} disabled={busy} onClick={()=>void run('status')}>Refresh status</button>
    </div>
    <div className="border-t border-white/10 pt-4 space-y-3">
      <h4 className="font-medium">Local Intelligence API</h4>
      <p className="text-sm text-text-secondary">Authenticated chat with the selected local model. No private files, saved meetings, memory, capture or research access. Nothing starts automatically.</p>
      <div className="flex flex-wrap gap-3 items-center"><label className="text-sm">Port <input className="w-24 rounded bg-[var(--ui2-control,#243C58)] p-2 ml-2" type="number" min={1024} max={65535} value={port} disabled={busy||state?.api.running} onChange={e=>setPort(Number(e.target.value))}/></label>
        <button className={button} disabled={busy} onClick={()=>void run(state?.api.running?'api-stop':'api-start',port)}>{state?.api.running?'Stop API':'Start API'}</button></div>
      <p className="text-sm">{state?.api.running?state.api.endpoint:'API stopped'} · {state?.api.active??0} active · {state?.api.completed??0} completed · {state?.api.failed??0} failed</p>
      <p className="text-sm text-text-secondary">Available model: {state?.models?.map((m:any)=>m.name).join(', ')||'Select a ready local model in AI Providers.'}</p>
      <label className="text-sm flex gap-2"><input type="checkbox" checked={chatScope} onChange={e=>setChatScope(e.target.checked)}/> Allow chat generation (model discovery is always included)</label>
      <button className={button} disabled={busy} onClick={()=>void run('key-create',chatScope?['models:read','chat:write']:['models:read'])}>Create 30-day API key</button>
      {secret&&<div className="space-y-2"><p className="text-sm">Shown once. Save securely. Rotation revokes the previous key immediately.</p><input aria-label="New API key" type="password" readOnly value={secret} className="w-full p-2 rounded bg-[var(--ui2-control,#243C58)]"/><button className={button} onClick={()=>{void navigator.clipboard.writeText(secret).catch(()=>setError('Clipboard unavailable; select and copy the key manually.'));}}>Copy new key</button><button className={button} onClick={()=>setSecret('')}>Dismiss key</button></div>}
      <ul className="space-y-2">{state?.api.keys?.map((key:any)=><li key={key.id} className="flex flex-wrap gap-3 items-center text-sm"><span>{key.id.slice(0,8)} · {key.scopes.join(', ')} · expires {new Date(key.expiresAt).toLocaleDateString()}</span><button className={button} disabled={busy} onClick={()=>void run('key-rotate',key.id)}>Rotate</button><button className={button} disabled={busy} onClick={()=>void run('key-revoke',key.id)}>Revoke</button></li>)}</ul>
    </div>
    {busy&&<p role="status" className="text-sm flex gap-2"><Loader2 className="animate-spin" size={16}/> Working…</p>}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}
