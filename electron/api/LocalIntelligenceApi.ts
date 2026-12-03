import http from 'node:http';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AddressInfo } from 'node:net';

export type ApiScope = 'models:read' | 'chat:write';
export interface ApiKeyRecord { id: string; hash: string; scopes: ApiScope[]; expiresAt: number; }
export interface ChatInput { model: string; messages: { role: 'user' | 'assistant'; content: string }[]; stream?: boolean; }
export interface LocalApiPorts {
  readKeys(): ApiKeyRecord[];
  saveKeys(keys: ApiKeyRecord[]): void;
  models(): Promise<{ id: string; name: string }[]>;
  generate(input: ChatInput, signal: AbortSignal, id: string): AsyncIterable<string>;
}
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const digest = (value: string) => createHash('sha256').update(value).digest();
class ApiError extends Error { constructor(public status: number, public code: string) { super(code); } }
export class LocalIntelligenceApi {
  private server?: http.Server;
  private starting = false;
  private epoch = 0;
  private jobs = new Map<string, { key: string; controller: AbortController }>();
  private readonly admission = new Map<string, number[]>();
  private completed = 0;
  private failed = 0;
  constructor(private ports: LocalApiPorts, private readonly limits = {
    deadlineMs: 120_000, bodyIdleMs: 15_000, requestsPerMinute: 60,
  }) {}
  private admit(key: string) {
    const now = Date.now();
    for (const [id, times] of this.admission) {
      const recent = times.filter(time => now - time < 60_000);
      if (recent.length) this.admission.set(id, recent);
      else this.admission.delete(id);
    }
    // Only valid persisted keys can reach this map. Bound rotation churn too.
    if (!this.admission.has(key) && this.admission.size >= 64) throw new ApiError(429, 'rate_limit');
    const recent = this.admission.get(key) ?? [];
    if (recent.length >= this.limits.requestsPerMinute) throw new ApiError(429, 'rate_limit');
    this.admission.set(key, [...recent, now]);
  }
  private async *boundedGeneration(input: ChatInput, signal: AbortSignal, id: string) {
    signal.throwIfAborted();
    const iterator = this.ports.generate(input, signal, id)[Symbol.asyncIterator]();
    let abort: (() => void) | undefined;
    const cancellation = new Promise<never>((_, reject) => {
      abort = () => reject(new ApiError(408, 'cancelled'));
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
    });
    void cancellation.catch(() => undefined);
    try {
      for (;;) {
        const result = await Promise.race([iterator.next(), cancellation]);
        if (result.done) return;
        yield result.value;
      }
    } finally {
      if (abort) signal.removeEventListener('abort', abort);
      // An injected adapter may ignore abort. Fence it without blocking cleanup.
      void Promise.resolve(iterator.return?.()).catch(() => undefined);
    }
  }
  status() {
    const address = this.server?.address() as AddressInfo | null;
    return { running: Boolean(address), endpoint: address ? `http://127.0.0.1:${address.port}` : '', active: this.jobs.size,
      completed: this.completed, failed: this.failed, keys: this.ports.readKeys().map(({ hash, ...key }) => key) };
  }
  issue(scopes: ApiScope[], days = 30) {
    if (!Array.isArray(scopes) || !scopes.length || scopes.some(s => !['models:read','chat:write'].includes(s)) || !Number.isInteger(days) || days < 1 || days > 365) throw new Error('Invalid key scope or lifetime');
    const keys = this.ports.readKeys(); if (keys.length >= 16) throw new Error('Revoke an existing key first');
    const secret = `spk_${randomBytes(32).toString('base64url')}`;
    const key = { id: randomUUID(), hash: digest(secret).toString('hex'), scopes: [...new Set(scopes)], expiresAt: Date.now() + days * 86400000 };
    this.ports.saveKeys([...keys, key]); return { id: key.id, secret };
  }
  rotate(id: string) {
    const keys=this.ports.readKeys();const old=keys.find(k=>k.id===id);
    if(!old)throw new Error('Unknown API key');
    const secret=`spk_${randomBytes(32).toString('base64url')}`;
    const next={id:randomUUID(),hash:digest(secret).toString('hex'),scopes:[...old.scopes],expiresAt:Date.now()+30*86400000};
    // One durable settings write: failed persistence cannot revoke the old key.
    this.ports.saveKeys(keys.map(k=>k.id===id?next:k));
    for(const job of this.jobs.values())if(job.key===id)job.controller.abort('key rotated');
    return {id:next.id,secret};
  }
  revoke(id: string) {
    this.ports.saveKeys(this.ports.readKeys().filter(k => k.id !== id));
    for (const job of this.jobs.values()) if (job.key === id) job.controller.abort('key revoked');
  }
  async start(port = 43127) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Port must be between 1024 and 65535');
    if (this.server || this.starting) throw new Error('Server already running or starting');
    this.starting = true;
    const epoch=++this.epoch;
    const server = http.createServer((req, res) => { void this.handle(req,res); });
    server.maxConnections=16;
    server.headersTimeout = 10000; server.requestTimeout = 120000; server.keepAliveTimeout = 5000;
    try {
      await new Promise<void>((resolve,reject) => { server.once('error',reject); server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();}); });
      if(epoch!==this.epoch){await new Promise<void>(resolve=>server.close(()=>resolve()));throw new Error("Startup cancelled");}
      this.server = server;
    } finally { this.starting = false; }
    return this.status();
  }
  async stop() {
    this.epoch++;
    for (const job of this.jobs.values()) job.controller.abort('server stopped');
    const server = this.server; this.server = undefined;
    if (server) await new Promise<void>(resolve => { server.close(()=>resolve()); server.closeAllConnections(); });
  }
  private authenticate(req: http.IncomingMessage, scope: ApiScope): ApiKeyRecord {
    const value = req.headers.authorization;
    if (!value?.startsWith('Bearer ') || value.length > 256) throw new ApiError(401,'unauthorized');
    const candidate = digest(value.slice(7));
    const key = this.ports.readKeys().find(k => /^[a-f0-9]{64}$/.test(k.hash) && timingSafeEqual(candidate,Buffer.from(k.hash,'hex')));
    if (!key || key.expiresAt <= Date.now()) throw new ApiError(401,'unauthorized');
    if (!key.scopes.includes(scope)) throw new ApiError(403,'insufficient_scope');
    return key;
  }
  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const requested = req.headers['x-request-id'];
    const id = typeof requested === 'string' && REQUEST_ID.test(requested) ? requested : randomUUID();
    res.setHeader('X-Request-Id',id); res.setHeader('Cache-Control','no-store'); res.setHeader('X-Content-Type-Options','nosniff');
    let controller: AbortController | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const json = (status: number, body: unknown) => { res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body)); };
    try {
      const port = (this.server?.address() as AddressInfo | null)?.port;
      if (req.headers.origin || ![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host ?? '')) throw new ApiError(403,'origin_not_allowed');
      if (requested !== undefined && requested !== id) throw new ApiError(400, 'invalid_request_id');
      if(req.method==='GET' && req.url==='/health') { json(200,{status:'ready',model_ready:(await this.ports.models()).length>0,active:this.jobs.size});return; }
      if(req.method==='GET' && req.url==='/v1/models') { this.authenticate(req,'models:read');json(200,{object:'list',data:await this.ports.models()});return; }
      const cancel = /^\/v1\/requests\/([^/]+)\/cancel$/.exec(req.url ?? '');
      if (req.method === 'POST' && cancel) {
        const key = this.authenticate(req, 'chat:write');
        const job = this.jobs.get(cancel[1]);
        if (!job || job.key !== key.id) throw new ApiError(404, 'request_not_found');
        job.controller.abort('cancelled by owner');
        json(200, { request_id: cancel[1], status: 'cancellation_requested' });
        return;
      }
      if(req.method!=='POST' || req.url!=='/v1/chat/completions') throw new ApiError(404,'unsupported_endpoint');
      const key=this.authenticate(req,'chat:write');
      if (this.jobs.has(id)) throw new ApiError(409, 'request_conflict');
      if(this.jobs.size>=2) throw new ApiError(429,'capacity_exceeded');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')) throw new ApiError(415,'json_required');
      if (Number(req.headers['content-length']) > 32768) throw new ApiError(413, 'request_too_large');
      this.admit(key.id);
      controller=new AbortController();const signal=controller.signal;
      this.jobs.set(id,{key:key.id,controller});
      timeout=setTimeout(()=>{
        controller?.abort('deadline exceeded');
        if (!req.complete) req.destroy();
      },this.limits.deadlineMs);
      const remaining = key.expiresAt - Date.now();
      if (remaining <= this.limits.deadlineMs) expiry = setTimeout(() => {
        controller?.abort('key expired');
        if (!req.complete) req.destroy();
      }, Math.max(0, remaining));
      req.setTimeout(this.limits.bodyIdleMs,()=>{controller?.abort('body timeout');req.destroy();});
      res.once('close',()=>controller?.abort('client disconnected'));
      const chunks: Buffer[]=[];let size=0;
      for await(const chunk of req.iterator({ destroyOnReturn: false })) { size+=chunk.length;if(size>32768)throw new ApiError(413,'request_too_large');chunks.push(chunk);if(signal.aborted)throw new ApiError(408,'cancelled'); }
      req.setTimeout(0);
      let input: ChatInput;
      try {input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new ApiError(400,'invalid_json');}
      if(!input || typeof input!=='object' || Object.keys(input).some(k=>!['model','messages','stream'].includes(k)) || typeof input.model!=='string' || input.model.length>256 || (input.stream!==undefined && typeof input.stream!=='boolean') || !Array.isArray(input.messages) || !input.messages.length || input.messages.length>32 || input.messages.some(m=>!m || Object.keys(m).some(k=>!['role','content'].includes(k)) || !['user','assistant'].includes(m.role) || typeof m.content!=='string' || !m.content.trim()) || input.messages.at(-1)?.role!=='user') throw new ApiError(400,'invalid_request');
      const models=await this.ports.models();
      if (signal.aborted) throw new ApiError(408,'cancelled');
      if(!models.some(m=>m.id===input.model))throw new ApiError(400,'model_not_available');
      let text='';
      if(input.stream)res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'});
      for await (const token of this.boundedGeneration(input,signal,id)) {
        if(signal.aborted)throw new ApiError(408,'cancelled');
        if(!this.ports.readKeys().some(k=>k.id===key.id&&k.expiresAt>Date.now()))throw new ApiError(401,'unauthorized');
        text+=token;if(Buffer.byteLength(text)>131072)throw new ApiError(413,'response_too_large');
        if(input.stream)await this.write(res,`data: ${JSON.stringify({id,object:'chat.completion.chunk',model:input.model,choices:[{index:0,delta:{content:token},finish_reason:null}],verification:'pending'})}\n\n`,signal);
      }
      if(signal.aborted)throw new ApiError(408,'cancelled');
      if(!text.trim())throw new ApiError(502,'empty_response');
      if(input.stream) { await this.write(res,`data: ${JSON.stringify({id,object:'chat.completion.chunk',choices:[{index:0,delta:{},finish_reason:'stop'}],verification:'checks_completed_not_factual_certification'})}\n\ndata: [DONE]\n\n`,signal);res.end(); }
      else json(200,{id,object:'chat.completion',model:input.model,choices:[{index:0,message:{role:'assistant',content:text},finish_reason:'stop'}]});
      this.completed++;
    } catch(error) {
      this.failed++;
      const reason = controller?.signal.reason;
      const known=reason==='deadline exceeded'?new ApiError(504,'request_timeout'):
        reason==='key expired'?new ApiError(401,'unauthorized'):
        error instanceof ApiError?error:new ApiError(502,'generation_unavailable');
      const body={error:{code:known.code,message:known.code,request_id:id}};
      // Close oversized uploads after the typed error; do not keep draining
      // an unbounded request on the same persistent connection.
      if (known.status === 413 && !res.headersSent) res.setHeader('Connection', 'close');
      if(!res.destroyed) { if(res.headersSent)res.end(`data: ${JSON.stringify(body)}\n\n`);else json(known.status,body); }
    } finally {
      if(timeout)clearTimeout(timeout);
      if(expiry)clearTimeout(expiry);
      if (controller && this.jobs.get(id)?.controller === controller) {
        controller.abort('settled');
        this.jobs.delete(id);
      }
      req.resume();
    }
  }
  private async write(res:http.ServerResponse,text:string,signal:AbortSignal) {
    if(signal.aborted||res.destroyed)throw new ApiError(408,'cancelled');
    if(res.write(text))return;
    await new Promise<void>((resolve,reject)=>{
      const clean=()=>{res.off('drain',drain);res.off('close',close);signal.removeEventListener('abort',close);};
      const drain=()=>{clean();resolve();};const close=()=>{clean();reject(new ApiError(408,'cancelled'));};
      res.once('drain',drain);res.once('close',close);signal.addEventListener('abort',close,{once:true});
      if(signal.aborted||res.destroyed)close();
    });
  }
}
