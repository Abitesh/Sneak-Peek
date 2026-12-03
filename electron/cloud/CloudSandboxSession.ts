import { SandboxCloudClient, CloudError, type CloudModel } from '@sneak-peek/sdk';
import { randomUUID } from 'node:crypto';
import { createAnswerExecution } from '../intelligence/engine/AnswerExecution';
import { validateCanonicalAnswer } from '../intelligence/engine/AnswerValidation';
import { isBlockingQualityFinding } from '../intelligence/engine/AnswerQuality';
import { buildApiRequest } from '../api/CanonicalApi';
import type { ProviderRouteOptions } from '../llm/ProviderRouter';

export function sandboxEndpoint(raw: unknown): string {
  if (typeof raw !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/.test(raw)) {
    throw new Error('Enter the local sandbox address, for example http://127.0.0.1:8787.');
  }
  return new URL(raw).href;
}

function safeCloudError(error: unknown) {
  if (error instanceof CloudError) {
    switch (error.serverCode) {
      case 'unauthorized': return 'The sandbox credential expired or was revoked. Connect again.';
      case 'forbidden': return 'The sandbox credential lacks a required scope.';
      case 'quota_exceeded': return 'The sandbox allowance is exhausted.';
      case 'too_many_requests': return 'The sandbox is busy. Try again later.';
      case 'unsupported_model': return 'The selected sandbox model is unavailable.';
      case 'request_cancelled': return 'Answer stopped.';
    }
  }
  return 'Cloud sandbox request failed. Check the listener and its v0.2.0 configuration.';
}

/** Session-only connection, with no access to Desktop history, RAG, or credential stores. */
export class CloudSandboxSession {
  private client?: SandboxCloudClient;
  private models: CloudModel[] = [];
  private connection?: AbortController;
  private active?: { controller: AbortController; requestId?: string; stop?: Promise<void> };

  async connect(endpoint: unknown, secret: unknown) {
    this.disconnect();
    const baseURL = sandboxEndpoint(endpoint);
    if (typeof secret !== 'string' || !/^(?:sps_|spk_test_)[A-Za-z0-9_-]{43}$/.test(secret)) {
      throw new Error('Enter a Cloud v0.2.0 sandbox session or test API key.');
    }
    const connection = new AbortController();
    this.connection = connection;
    const client = new SandboxCloudClient({ baseURL, allowInsecureLoopback: true, token: secret, timeoutMs: 12_000 });
    try {
      const options = { signal: connection.signal };
      const [ready, models, entitlements] = await Promise.all([
        client.ready(options), client.models(options), client.entitlements(options),
      ]);
      if (ready.status !== 'ready' || !models.data.length || connection.signal.aborted) throw new Error('Unavailable');
      this.client = client;
      this.models = models.data.map(model => model.id);
      return { models: [...this.models], entitlements };
    } catch (error) {
      connection.abort();
      if (this.connection === connection) this.disconnect();
      throw new Error(safeCloudError(error));
    }
  }

  async allowances() {
    if (!this.client || !this.connection) throw new Error('Connect to the Cloud sandbox first.');
    try { return await this.client.entitlements({ signal: this.connection.signal }); }
    catch (error) { throw new Error(safeCloudError(error)); }
  }

  stop() {
    const job = this.active;
    const client = this.client;
    if (!job) return Promise.resolve();
    if (job.stop) return job.stop;
    // Stop renderer delivery immediately. Keep the socket open long enough for
    // the SDK's authenticated cancellation operation to reach the server.
    job.stop = (async () => {
      try {
        if (client && job.requestId) await client.cancel(job.requestId, { timeoutMs: 500 });
      } catch { /* A completed or disconnected request can no longer be cancelled remotely. */ }
      finally { job.controller.abort('owner stopped'); }
    })();
    return job.stop;
  }

  disconnect() {
    this.connection?.abort();
    this.active?.controller.abort('disconnected');
    this.connection = undefined;
    this.client = undefined;
    this.models = [];
  }

  async answer(model: unknown, question: unknown, onToken?: (text: string) => void) {
    const client = this.client;
    if (!client || typeof model !== 'string' || !this.models.includes(model as CloudModel)) {
      throw new Error('Select a discovered Cloud sandbox model.');
    }
    if (typeof question !== 'string' || !question.trim() || Buffer.byteLength(question) > 4_096) {
      throw new Error('Enter a question of at most 4,096 bytes.');
    }
    if (this.active) throw new Error('Stop or finish the current Cloud request first.');
    const selected = model as CloudModel;
    const controller = new AbortController();
    const job: NonNullable<CloudSandboxSession['active']> = { controller };
    this.active = job;
    let providerError: unknown;
    const route: ProviderRouteOptions = {
      capability: 'stream_chat', availability: { hasCustom: true },
      models: { custom: selected }, preferredProvider: 'custom', allowedProviders: ['custom'], maxAttempts: 1,
    };
    const helper = {
      getSneakPeekGenerationRouteOptions: () => route,
      async *streamFinalPrompt(provider: string, actual: string | undefined, prompt: string, options?: { abortSignal?: AbortSignal }) {
        if (provider !== 'custom' || actual !== selected || job.stop) throw new Error('Unexpected provider route');
        const signal = options?.abortSignal ?? controller.signal;
        const messages = [{ role: 'user' as const, content: prompt }];
        try {
          if (onToken) {
            const handle = client.streamChat({ model: selected, messages }, { signal });
            job.requestId = handle.requestId;
            for await (const event of handle.events) if (event.type === 'delta') yield event.content;
          } else {
            const { requestId, result } = client.chat({ model: selected, messages }, { signal });
            job.requestId = requestId;
            yield (await result).choices[0].message.content;
          }
        } catch (error) {
          providerError = error;
          throw error;
        }
      },
    };
    try {
      const request = buildApiRequest(helper, {
        model: selected, messages: [{ role: 'user', content: question }],
      }, controller.signal, randomUUID());
      const execution = createAnswerExecution(helper, {}, request);
      let text = '';
      for await (const token of execution.stream) {
        if (controller.signal.aborted) break;
        if (job.stop) continue;
        text += token;
        onToken?.(token);
      }
      if (job.stop) { await job.stop; return { status: 'cancelled' as const }; }
      if (controller.signal.aborted) return { status: 'cancelled' as const };
      const result = await execution.result;
      if (!result.finalAnswer?.completed || !text.trim()) throw new Error(safeCloudError(providerError));
      // Cloud sandbox turns have exactly one dispatch. Validation may reject
      // an answer here, but must never resend the question as a repair.
      if (result.diagnostics.answerQualityFindings?.some(isBlockingQualityFinding) ||
          validateCanonicalAnswer(request, result, text)) throw new Error('The answer did not pass local checks.');
      return { status: 'completed' as const, text };
    } finally {
      controller.abort('settled');
      if (this.active === job) this.active = undefined;
    }
  }
}
