import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { CustomProvider } from '../services/CredentialsManager';
export const LOCAL_AI_ID = 'custom-sneak-peek-ai';
/** Owns only the inference process. All answering still belongs to the canonical engine. */
export class LocalModelService {
  private child?: ChildProcess;
  private ready = false;
  private error = '';
  private token = '';
  private adapter = false;
  constructor(private root: string) {}
  status() { return { available: process.platform==='darwin' && process.arch==='arm64' && existsSync(path.join(this.root,'.local-ai/base/config.json')) && existsSync(path.join(this.root,'.local-ai-venv/bin/python')),
    running: this.ready, starting: Boolean(this.child)&&!this.ready, error: this.error, adapter: this.adapter,
    adapterAvailable: existsSync(path.join(this.root,'.local-ai/adapter/adapters.safetensors')),
    upstream: 'Qwen/Qwen3-1.7B-MLX-4bit', contextLimit: 4096 }; }
  provider(): CustomProvider {
    if(!this.ready)throw new Error('Start Sneak-Peek AI first');
    return {id:LOCAL_AI_ID,name:`Sneak-Peek AI · Qwen3 1.7B (${this.adapter?'experimental LoRA':'pretrained'})`,localOnly:true,multimodal:false,
      curlCommand:`curl http://127.0.0.1:43128/v1/chat/completions -H 'Content-Type: application/json' -H 'Authorization: Bearer ${this.token}' -d '{"model":"sneak-peek-ai","messages":[{"role":"system","content":"{{SYSTEM_PROMPT}}"},{"role":"user","content":"{{PROMPT}}"}],"stream":true,"max_tokens":512}'`};
  }
  async start(adapter=false) {
    if(this.child)throw new Error('Local model is already running or starting');
    if(!this.status().available || (adapter&&!this.status().adapterAvailable))throw new Error('Local model assets are unavailable. Follow local AI setup instructions.');
    this.token=randomBytes(32).toString('hex');this.adapter=adapter;this.error='';
    const child=spawn(path.join(this.root,'.local-ai-venv/bin/python'),[path.join(this.root,'scripts/local-ai/serve.py'),...(adapter?['--adapter']:[])],{
      cwd:this.root,env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,PYTHONUNBUFFERED:'1',HF_HUB_OFFLINE:'1',SNEAK_PEEK_INFERENCE_TOKEN:this.token},stdio:['ignore','pipe','pipe']});
    this.child=child;
    child.once('exit',()=>{if(this.child===child){this.child=undefined;this.ready=false;}});
    try { await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>{clean();reject(new Error('Local model startup timed out'));},60000);
      let text='';const data=(chunk:Buffer)=>{text=(text+chunk.toString()).slice(-4096);if(text.includes('"ready": true')){clean();this.ready=true;resolve();}};
      const fail=()=>{clean();reject(new Error('Local model failed to start; check installation and port 43128'));};
      const clean=()=>{clearTimeout(timer);child.stdout?.off('data',data);child.off('error',fail);child.off('exit',fail);};
      child.stdout?.on('data',data);child.once('error',fail);child.once('exit',fail);
      // Drain stderr without forwarding prompts, paths, or the transport credential.
      child.stderr?.on('data',()=>undefined);
    }); } catch(error) {this.error=error instanceof Error?error.message:'Startup failed';await this.stop();throw error;}
    return this.status();
  }
  async stop() {
    const child=this.child;this.ready=false;
    if(!child)return;
    await new Promise<void>(resolve=>{const timer=setTimeout(()=>child.kill('SIGKILL'),2000);child.once('exit',()=>{clearTimeout(timer);resolve();});child.kill('SIGTERM');});
    if(this.child===child)this.child=undefined;this.token='';
  }
}
