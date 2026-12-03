import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { CustomProvider } from '../services/CredentialsManager';
import { resolveMlxRuntime, verifyInstalledModel } from './InstalledMlxRuntime';

export const LOCAL_AI_ID = 'custom-sneak-peek-ai';
export const managedLocalModelMetadata: CustomProvider = Object.freeze({
  id: LOCAL_AI_ID, name: 'Sneak-Peek AI · Qwen3 1.7B', localOnly: true, multimodal: false, curlCommand: '',
});
let activeTransport: { owner: LocalModelService; provider: CustomProvider } | undefined;

/** The transport token remains in main-process memory and never enters settings or preload. */
export function getManagedLocalModelProvider() {
  if (!activeTransport) throw new Error('Start Sneak-Peek AI first');
  return activeTransport.provider;
}

export class LocalModelService {
  private child?: ChildProcess;
  private starting?: AbortController;
  private stopping?: Promise<void>;
  private closed?: Promise<void>;
  private error = '';
  private adapter = false;
  constructor(private readonly root: string, private readonly installed?: { profile: string; resources: string }) {}

  status() {
    const supported = process.platform === 'darwin' && process.arch === 'arm64';
    let available = false;
    let adapterAvailable = false;
    if (supported) try {
      const runtime = resolveMlxRuntime(this.root, this.installed);
      available = [runtime.python, runtime.script, path.join(runtime.model, 'config.json')].every(item => existsSync(item));
      adapterAvailable = Boolean(runtime.adapter && existsSync(path.join(runtime.adapter, 'adapters.safetensors')));
    } catch { /* Not yet provisioned. */ }
    return {
      supported, installedMode: Boolean(this.installed), available,
      running: activeTransport?.owner === this, starting: Boolean(this.starting), error: this.error,
      adapter: this.adapter, adapterAvailable, upstream: 'Qwen/Qwen3-1.7B-MLX-4bit', contextLimit: 4096,
    };
  }

  provider() {
    if (activeTransport?.owner !== this) throw new Error('Start Sneak-Peek AI first');
    return activeTransport.provider;
  }

  async start(adapter = false) {
    if (this.child || this.starting || this.stopping || activeTransport) throw new Error('Local model is already running or starting');
    const status = this.status();
    if (!status.available || adapter && !status.adapterAvailable) throw new Error('Verified local runtime or model assets are unavailable.');
    const runtime = resolveMlxRuntime(this.root, this.installed);
    const start = new AbortController();
    this.starting = start;
    this.error = '';
    this.adapter = adapter;
    try {
      if (runtime.packaged) await verifyInstalledModel(runtime.model, start.signal);
      start.signal.throwIfAborted();
      const token = randomBytes(32).toString('hex');
      const child = spawn(runtime.python, [runtime.script, '--model-dir', runtime.model, '--port', '0',
        ...(adapter && runtime.adapter ? ['--adapter', '--adapter-dir', runtime.adapter] : [])], {
        cwd: runtime.model,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
          PYTHONUNBUFFERED: '1', HF_HUB_OFFLINE: '1', SNEAK_PEEK_INFERENCE_TOKEN: token,
          SNEAK_PEEK_WATCH_PARENT: '1' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.child = child;
      child.stdin?.on('error', () => undefined);
      this.closed = new Promise<void>(resolve => child.once('close', () => {
        if (this.child === child) this.child = undefined;
        if (activeTransport?.owner === this) activeTransport = undefined;
        resolve();
      }));
      child.stderr?.resume(); // Never forward model input, environment or transport credentials.
      const port = await new Promise<number>((resolve, reject) => {
        const finish = (error?: Error, port?: number) => {
          clearTimeout(timer);
          child.stdout?.off('data', data);
          child.off('error', failed);
          child.off('close', failed);
          start.signal.removeEventListener('abort', cancelled);
          if (error) reject(error);
          else resolve(port!);
        };
        const failed = () => finish(new Error('MLX could not start. Verify the Python runtime and its dependencies.'));
        const cancelled = () => finish(new Error('Model startup cancelled.'));
        const data = (chunk: Buffer) => {
          pending += chunk.toString('utf8');
          if (pending.length > 4096) return failed();
          const match = /"ready": true, "port": (\d+)/.exec(pending);
          if (match && Number(match[1]) > 0 && Number(match[1]) <= 65535) finish(undefined, Number(match[1]));
        };
        let pending = '';
        const timer = setTimeout(failed, 60_000);
        child.stdout?.on('data', data);
        child.once('error', failed);
        child.once('close', failed);
        start.signal.addEventListener('abort', cancelled, { once: true });
      });
      start.signal.throwIfAborted();
      const address = `http://127.0.0.1:${port}`;
      const probe = await fetch(address + '/v1/models', { redirect: 'error',
        signal: AbortSignal.any([start.signal, AbortSignal.timeout(2000)]),
        headers: { Authorization: 'Bearer ' + token },
      });
      if (!probe.ok || !(await probe.json()).data?.some((item: { id: string }) => item.id === 'sneak-peek-ai')) {
        throw new Error('MLX readiness verification failed.');
      }
      start.signal.throwIfAborted();
      if (this.child !== child) throw new Error('MLX process stopped during startup.');
      activeTransport = { owner: this, provider: {
        ...managedLocalModelMetadata,
        name: adapter ? 'Sneak-Peek AI · Experimental LoRA' : managedLocalModelMetadata.name,
        curlCommand: `curl ${address}/v1/chat/completions -H 'Content-Type: application/json' -H 'Authorization: Bearer ${token}' -d '{"model":"sneak-peek-ai","messages":[{"role":"system","content":"{{SYSTEM_PROMPT}}"},{"role":"user","content":"{{PROMPT}}"}],"stream":true,"max_tokens":512}'`,
      }};
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Model startup failed.';
      await this.stop();
      throw error;
    } finally {
      if (this.starting === start) this.starting = undefined;
    }
    return this.status();
  }

  stop() {
    this.starting?.abort();
    if (activeTransport?.owner === this) activeTransport = undefined;
    if (this.stopping) return this.stopping;
    const child = this.child;
    if (!child || !this.closed) return Promise.resolve();
    const closed = this.closed;
    child.stdin?.end();
    child.kill('SIGTERM');
    this.stopping = (async () => {
      const escalation = setTimeout(() => child.kill('SIGKILL'), 1500);
      try { await closed; }
      finally { clearTimeout(escalation); this.stopping = undefined; }
    })();
    return this.stopping;
  }
}
