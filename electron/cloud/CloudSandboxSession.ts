import {
  SandboxCloudClient, PreviewIdentityClient, PreviewSessionClient, PreviewTestKeyClient, CloudError,
  type CloudModel, type CloudStreamChunk, type PreviewEvidenceFormat, type IssuedCredential, type PreviewModel, type PreviewStreamChunk, type SourceMetadata,
} from '@sneak-peek/sdk';
import { randomUUID } from 'node:crypto';
import { createAnswerExecution } from '../intelligence/engine/AnswerExecution';
import { validateCanonicalAnswer } from '../intelligence/engine/AnswerValidation';
import { isBlockingQualityFinding } from '../intelligence/engine/AnswerQuality';
import { buildApiRequest } from '../api/CanonicalApi';
import type { ProviderRouteOptions } from '../llm/ProviderRouter';
import { CLOUD_SOURCE_SELECTION_LIMIT, type CloudAccountView, type CloudConnectionView, type CloudPreviewProfile, type CloudProfile } from '../../src/types/cloudSandbox';

type Client = SandboxCloudClient | PreviewSessionClient | PreviewTestKeyClient;
type Connection = {
  controller: AbortController;
  client?: Client;
  profile: CloudProfile;
  kind?: 'session' | 'test-key';
  models: readonly PreviewModel[];
  expiresAt?: number;
  sourceIds: ReadonlySet<string>;
  previousTurn?: { model: CloudModel; question: string; answer: string };
};
type Job = { controller: AbortController; client: Client; requestId?: string; stop?: Promise<void> };
type AnswerMeta = { model: CloudModel; provider: string; actualModel: string };

export const CLOUD_REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const credential = /^(?:sps_|spk_test_)[A-Za-z0-9_-]{43}$/;
const configuration = { allowInsecureLoopback: true, timeoutMs: 12_000 } as const;
const previewConfiguration = (experimentalContract: CloudPreviewProfile) => ({ ...configuration, experimentalContract });

export function sandboxEndpoint(raw: unknown): string {
  if (typeof raw !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/.test(raw)) {
    throw new Error('Enter the local sandbox address, for example http://127.0.0.1:8787.');
  }
  try { return new URL(raw).href; }
  catch { throw new Error('Enter a valid local sandbox port.'); }
}

function checkedProfile(profile: unknown): CloudProfile {
  if (profile === undefined || profile === '0.2.0') return '0.2.0';
  if (profile === '0.3.0-fixture.2' || profile === '0.3.0-fixture.3' || profile === '0.3.0-fixture.4' || profile === '0.3.0-fixture.5') return profile;
  throw new Error('Choose a supported Cloud contract.');
}

function safeCloudError(error: unknown) {
  if (error instanceof CloudError) {
    switch (error.serverCode) {
      case 'unauthorized': return 'The Cloud credential expired or was revoked. Sign in or connect again.';
      case 'forbidden': return 'The Cloud credential lacks a required scope.';
      case 'quota_exceeded': return 'The sandbox allowance is exhausted.';
      case 'too_many_requests': return 'The sandbox is busy. Try again later.';
      case 'unsupported_model': return 'The selected sandbox model is unavailable.';
      case 'request_cancelled': return 'Answer stopped.';
      case 'insufficient_evidence': return 'Select current, relevant Cloud sources.';
      case 'not_found': return 'This operation is unavailable on the connected Cloud profile.';
    }
  }
  return 'Cloud sandbox request failed. Check the listener and the selected contract.';
}

function answerMetadata(chunk: Pick<CloudStreamChunk | PreviewStreamChunk, 'model' | 'provider' | 'actual_model'>): AnswerMeta {
  return { model: chunk.model, provider: chunk.provider, actualModel: chunk.actual_model };
}

function unavailableOptional<T>(result: PromiseSettledResult<T>): T | undefined {
  if (result.status === 'fulfilled') return result.value;
  if (result.reason instanceof CloudError && ['not_found', 'forbidden'].includes(result.reason.serverCode)) return undefined;
  throw result.reason;
}

/** Credentials live only in the trusted Electron process and are scoped to a visible app window. */
export class CloudSandboxSession {
  private connection?: Connection;
  private active?: Job;
  private stopRevision = 0;
  private googleFlow?: { connection: Connection; profile: CloudPreviewProfile; baseURL: string; state: string; browserBinding: string; expiresAt: number };

  private begin(profile: CloudProfile) {
    this.disconnect();
    const connection: Connection = { controller: new AbortController(), profile, models: [], sourceIds: new Set() };
    this.connection = connection;
    return connection;
  }

  async connect(endpoint: unknown, secret: unknown, profile: unknown) {
    const baseURL = sandboxEndpoint(endpoint);
    const contract = checkedProfile(profile);
    if (typeof secret !== 'string' || !credential.test(secret)) {
      throw new Error('Enter a Cloud session or test API key.');
    }
    return this.establish(this.begin(contract), baseURL, secret);
  }

  async login(endpoint: unknown, email: unknown, password: unknown, profile: unknown) {
    const baseURL = sandboxEndpoint(endpoint);
    const contract = checkedProfile(profile);
    if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' || Buffer.byteLength(password) > 128) {
      throw new Error('Enter a valid Cloud email and password.');
    }
    const connection = this.begin(contract);
    try {
      const identity = contract === '0.2.0'
        ? new SandboxCloudClient({ ...configuration, baseURL })
        : new PreviewIdentityClient({ ...previewConfiguration(contract), baseURL });
      const issued = await identity.login(email, password, { signal: connection.controller.signal });
      connection.controller.signal.throwIfAborted();
      return await this.establish(connection, baseURL, issued.secret, issued);
    } catch (error) {
      this.fail(connection, error);
    }
  }

  async startGoogle(endpoint: unknown, rawProfile: unknown) {
    const baseURL = sandboxEndpoint(endpoint);
    const profile = checkedProfile(rawProfile ?? '0.3.0-fixture.2');
    if (profile === '0.2.0') throw new Error('Select a Cloud preview to use Google sign-in.');
    const connection = this.begin(profile);
    try {
      const identity = new PreviewIdentityClient({ ...previewConfiguration(profile), baseURL });
      const result = await identity.startGoogle({ signal: connection.controller.signal });
      connection.controller.signal.throwIfAborted();
      const state = new URL(result.authorizationUrl).searchParams.get('state');
      if (!state) throw new Error('Cloud authorization state is unavailable.');
      // Browser binding stays in the trusted process. Fixture URLs are never
      // opened by Desktop. A controlled fixture supplies the callback.
      this.googleFlow = {
        connection, profile, baseURL, state, browserBinding: result.browserBinding,
        expiresAt: Date.now() + result.expiresInSeconds * 1000,
      };
      return { authorizationUrl: result.authorizationUrl, expiresInSeconds: result.expiresInSeconds };
    } catch (error) {
      this.fail(connection, error);
    }
  }

  async completeGoogle(state: unknown, code: unknown) {
    const flow = this.googleFlow;
    if (!flow || this.connection !== flow.connection || flow.expiresAt <= Date.now() || state !== flow.state ||
        typeof code !== 'string' || code.length < 1 || code.length > 2048 || /[\x00-\x20]/.test(code)) {
      throw new Error('The Cloud sign-in attempt is invalid or expired.');
    }
    this.googleFlow = undefined;
    try {
      const identity = new PreviewIdentityClient({ ...previewConfiguration(flow.profile), baseURL: flow.baseURL });
      const issued = await identity.completeGoogle({ state: flow.state, code, browserBinding: flow.browserBinding },
        { signal: flow.connection.controller.signal });
      flow.connection.controller.signal.throwIfAborted();
      return await this.establish(flow.connection, flow.baseURL, issued.secret, issued);
    } catch (error) {
      this.fail(flow.connection, error);
    }
  }

  private async establish(connection: Connection, baseURL: string, secret: string, issued?: IssuedCredential): Promise<CloudConnectionView> {
    try {
      const kind = secret.startsWith('sps_') ? 'session' : 'test-key';
      const client = connection.profile === '0.2.0'
        ? new SandboxCloudClient({ ...configuration, baseURL, token: secret })
        : kind === 'session'
          ? new PreviewSessionClient({ ...previewConfiguration(connection.profile), baseURL, sessionToken: secret })
          : new PreviewTestKeyClient({ ...previewConfiguration(connection.profile), baseURL, testKey: secret });
      const options = { signal: connection.controller.signal };
      const [ready, models, entitlements] = await Promise.all([
        client.ready(options), client.models(options), client.entitlements(options),
      ]);
      options.signal.throwIfAborted();
      if (ready.status !== 'ready') throw new Error('Unavailable');
      Object.assign(connection, { client, kind, models: models.data, expiresAt: issued?.expiresAt });
      return { profile: connection.profile, kind, models: models.data, entitlements, expiresAt: issued?.expiresAt };
    } catch (error) {
      this.fail(connection, error);
    }
  }

  private fail(connection: Connection, error: unknown): never {
    if (this.connection === connection) this.disconnect();
    throw new Error(safeCloudError(error));
  }

  private current() {
    const connection = this.connection;
    if (!connection?.client) throw new Error('Connect to the Cloud sandbox first.');
    if (connection.expiresAt !== undefined && connection.expiresAt <= Date.now()) {
      this.disconnect();
      throw new Error('The Cloud session expired. Sign in again.');
    }
    return { ...connection, client: connection.client };
  }

  private async read<T>(work: (client: Client, signal: AbortSignal) => Promise<T>) {
    const { client, controller } = this.current();
    try {
      const result = await work(client, controller.signal);
      controller.signal.throwIfAborted();
      return result;
    } catch (error) {
      throw new Error(safeCloudError(error));
    }
  }

  allowances() {
    return this.read((client, signal) => client.entitlements({ signal }));
  }

  details(withBilling: boolean): Promise<CloudAccountView> {
    const { kind, profile: contract } = this.current();
    return this.read(async (client, signal) => {
      const options = { signal };
      const profile = kind !== 'session' ? undefined : client instanceof PreviewSessionClient
        ? client.profile(options) : client instanceof SandboxCloudClient ? client.account(options) : undefined;
      const [account, usage, subscription, history, allowances] = await Promise.allSettled([
        profile, client.usage(options), client instanceof PreviewSessionClient ? client.subscription(options) : undefined,
        withBilling && client instanceof PreviewSessionClient ? client.commerceHistory({ limit: 20 }, options) : undefined,
        contract === '0.3.0-fixture.5' && client instanceof PreviewSessionClient ? client.allowances(options) : undefined,
      ]);
      return {
        account: unavailableOptional(account), usage: unavailableOptional(usage)?.data,
        subscription: unavailableOptional(subscription), billing: unavailableOptional(history)?.data,
        allowances: unavailableOptional(allowances),
      };
    });
  }

  async sources(): Promise<SourceMetadata[]> {
    const owner = this.connection;
    const data = await this.read(async (client, signal) => {
      if (!(client instanceof PreviewSessionClient)) return [];
      return (await client.sources({ signal })).data;
    });
    if (owner && this.connection === owner) owner.sourceIds = new Set(data.map(source => source.id));
    return data;
  }

  async logout() {
    const { client, controller, kind } = this.current();
    const stop = this.stop();
    try {
      if (kind === 'session' && !(client instanceof PreviewTestKeyClient)) {
        await client.logout({ signal: controller.signal });
      }
    } catch (error) {
      throw new Error(safeCloudError(error));
    } finally {
      if (this.connection?.controller === controller) this.disconnect();
      await stop;
    }
  }

  stop() {
    this.stopRevision++;
    return this.stopActive();
  }

  private stopActive() {
    const job = this.active;
    if (!job) return Promise.resolve();
    if (job.stop) return job.stop;
    job.stop = (async () => {
      try {
        if (job.requestId) await job.client.cancel(job.requestId, { timeoutMs: 500 });
      } catch { /* A completed or disconnected request can no longer be cancelled remotely. */ }
      finally { job.controller.abort('owner stopped'); }
    })();
    return job.stop;
  }

  disconnect() {
    this.connection?.controller.abort();
    this.active?.controller.abort('disconnected');
    this.active = undefined;
    this.googleFlow = undefined;
    this.connection = undefined;
  }

  private async beginJob(model: unknown, replace: boolean) {
    const connection = this.current();
    const selected = connection.models.find(entry => entry.id === model);
    if (!selected) throw new Error('Select a discovered Cloud sandbox model.');
    if (this.active) {
      if (!replace) throw new Error('Stop or finish the current Cloud request first.');
      const previous = this.active;
      const stopRevision = this.stopRevision;
      await this.stopActive();
      if (this.stopRevision !== stopRevision) throw new Error('Answer stopped.');
      if (this.active && this.active !== previous) throw new Error('Another Cloud request is already running.');
      if (this.connection?.controller !== connection.controller || connection.controller.signal.aborted) {
        throw new Error('Connect to the Cloud sandbox again.');
      }
    }
    const job: Job = { controller: new AbortController(), client: connection.client };
    this.active = job;
    return { connection, selected, job };
  }

  private isCurrent(job: Job) {
    return this.active === job && !job.stop && !job.controller.signal.aborted;
  }

  private endJob(job: Job) {
    job.controller.abort('settled');
    if (this.active === job) this.active = undefined;
  }

  researchCatalog() {
    const {client,profile}=this.current();
    if((profile!=='0.3.0-fixture.4'&&profile!=='0.3.0-fixture.5')||!(client instanceof PreviewSessionClient))
      throw new Error('Connect a Cloud evidence customer session.');
    return this.read((_client,signal)=>client.researchCatalog({signal}));
  }

  async evidence(operation:'evidence-upload'|'evidence-research', data:Record<string,unknown>) {
    const {client,profile}=this.current();
    if((profile!=='0.3.0-fixture.4'&&profile!=='0.3.0-fixture.5')||!(client instanceof PreviewSessionClient))
      throw new Error('Connect a Cloud evidence customer session.');
    if(data.authorize!==true)throw new Error('Authorize the selected Cloud transfer.');
    if(this.active)throw new Error('Stop or finish the current Cloud request first.');
    const job:Job={controller:new AbortController(),client};
    this.active=job;
    try {
      const options={signal:job.controller.signal};
      const handle=operation==='evidence-research' ?
        client.research({authorize:true,resourceId:typeof data.resourceId==='string'?data.resourceId:''},options) :
        client.importEvidence({authorize:true,label:typeof data.label==='string'?data.label:'',
          format:data.format as PreviewEvidenceFormat,content:typeof data.content==='string'?data.content:''},options);
      job.requestId=handle.requestId;
      const result=await handle.result;
      if(!this.isCurrent(job))return {status:'cancelled' as const};
      return {status:'completed' as const,result};
    } catch(error) {
      if(!this.isCurrent(job))return {status:'cancelled' as const};
      throw new Error(safeCloudError(error));
    } finally {
      this.endJob(job);
    }
  }

  async capability(operation: 'embeddings' | 'transcription', model: unknown, input: unknown, consent: unknown) {
    if (consent !== true || typeof input !== 'string' || !input.trim()) {
      throw new Error('Select the data and authorize this Cloud transfer.');
    }
    const client = this.current().client;
    if (!(client instanceof PreviewSessionClient)) throw new Error('Sign in to the preview to use this capability.');
    const limit = operation === 'embeddings' ? 8192 : 87384;
    if (Buffer.byteLength(input) > limit) throw new Error('The selected data exceeds the Cloud limit.');
    const { selected, job } = await this.beginJob(model, false);
    try {
      if (!this.isCurrent(job)) return { status: 'cancelled' as const };
      if (selected.provider !== 'fixture' || !selected.capabilities.includes(operation)) {
        throw new Error('The selected model does not offer this capability.');
      }
      const options = { signal: job.controller.signal };
      const handle = operation === 'embeddings'
        ? client.embeddings({ model: selected.id, input }, options)
        : client.transcribe({ model: selected.id, audio: input }, options);
      job.requestId = handle.requestId;
      const result = await handle.result;
      if (!this.isCurrent(job)) return { status: 'cancelled' as const };
      return { status: 'completed' as const, result };
    } catch (error) {
      if (!this.isCurrent(job)) return { status: 'cancelled' as const };
      if (error instanceof CloudError) throw new Error(safeCloudError(error));
      if (operation === 'transcription') throw new Error('Select a supported mono 16 kHz, 16-bit PCM WAV file.');
      throw new Error(safeCloudError(error));
    } finally {
      this.endJob(job);
    }
  }

  async answer(model: unknown, question: unknown, sourceIds: unknown, replace: boolean, onToken?: (text: string) => void,
    includePrevious = false) {
    if (typeof question !== 'string' || !question.trim() || Buffer.byteLength(question) > 4096) {
      throw new Error('Enter a question of at most 4,096 bytes.');
    }
    const current = this.current();
    const ids: string[] = Array.isArray(sourceIds) ? sourceIds : [];
    if (sourceIds !== undefined && (!Array.isArray(sourceIds) || ids.length > CLOUD_SOURCE_SELECTION_LIMIT || new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !current.sourceIds.has(id)) ||
        ids.length > 0 && !(current.client instanceof PreviewSessionClient))) {
      throw new Error('Choose current, authorized Cloud sources.');
    }
    const { connection, selected, job } = await this.beginJob(model, replace);
    const client = connection.client;
    const controller = job.controller;
    const isCurrent = () => this.isCurrent(job);
    const previous = includePrevious && connection.previousTurn?.model === selected.id ? connection.previousTurn : undefined;
    const messages = [
      ...(previous ? [{ role: 'user' as const, content: previous.question }, { role: 'assistant' as const, content: previous.answer }] : []),
      { role: 'user' as const, content: question },
    ];
    let providerError: unknown;
    let metadata: AnswerMeta | undefined;
    const route: ProviderRouteOptions = {
      capability: 'stream_chat', availability: { hasCustom: true },
      models: { custom: selected.id }, preferredProvider: 'custom', allowedProviders: ['custom'], maxAttempts: 1,
    };
    const helper = {
      getSneakPeekGenerationRouteOptions: () => route,
      async *streamFinalPrompt(provider: string, actual: string | undefined, prompt: string, options?: { abortSignal?: AbortSignal }) {
        if (provider !== 'custom' || actual !== selected.id || !isCurrent()) throw new Error('Unexpected provider route');
        const signal = options?.abortSignal ?? controller.signal;
        // The preview owns upstream planning. The stable contract takes the Desktop prompt.
        const input = { model: selected.id,
          messages: connection.profile === '0.2.0' ? [{ role: 'user' as const, content: prompt }] : messages,
          ...(ids.length ? { context: { sourceIds: ids, includeMemory: false as const } } : {}) };
        try {
          if (onToken) {
            const handle = client.streamChat(input, { signal });
            job.requestId = handle.requestId;
            for await (const event of handle.events) {
              if (event.type === 'delta') yield event.content;
              else metadata = answerMetadata(event.chunk);
            }
          } else {
            const handle = client.chat(input, { signal });
            job.requestId = handle.requestId;
            const result = await handle.result;
            metadata = answerMetadata(result);
            yield result.choices[0].message.content;
          }
        } catch (error) {
          providerError = error;
          throw error;
        }
      },
    };
    try {
      if (!this.isCurrent(job)) return { status: 'cancelled' as const };
      const request = buildApiRequest(helper, {
        model: selected.id, messages,
      }, controller.signal, randomUUID());
      const execution = createAnswerExecution(helper, {}, request);
      let text = '';
      for await (const token of execution.stream) {
        if (controller.signal.aborted || this.active !== job) break;
        if (job.stop) continue;
        text += token;
        onToken?.(token);
      }
      if (job.stop) { await job.stop; return { status: 'cancelled' as const }; }
      if (controller.signal.aborted || this.active !== job) return { status: 'cancelled' as const };
      const result = await execution.result;
      if (!this.isCurrent(job)) return { status: 'cancelled' as const };
      if (!result.finalAnswer?.completed || !text.trim() || !metadata) throw new Error(safeCloudError(providerError));
      if (result.diagnostics.answerQualityFindings?.some(isBlockingQualityFinding) ||
          validateCanonicalAnswer(request, result, text)) throw new Error('The answer did not pass local checks.');
      // A source-backed response may contain facts that can subsequently be
      // revoked. Require the user to select those sources again on later requests.
      if (this.connection?.controller === connection.controller) {
        this.connection.previousTurn = ids.length === 0 && Buffer.byteLength(question) + Buffer.byteLength(text) <= 4096
          ? { model: selected.id, question, answer: text } : undefined;
      }
      return { status: 'completed' as const, text, metadata };
    } finally {
      this.endJob(job);
    }
  }
}
