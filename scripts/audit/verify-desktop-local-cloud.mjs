import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { on, once } from 'node:events';
import { createServer } from 'node:net';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from '@playwright/test';
import { SandboxCloudClient } from '@sneak-peek/sdk';

const [bundle, cloud, output, model, venv] = process.argv.slice(2).map(path => resolve(path));
if (!bundle || !cloud || !output || !model || !venv) {
  throw new Error('Usage: node scripts/audit/verify-desktop-local-cloud.mjs APP CLOUD_ROOT OUTPUT MODEL VENV');
}
await mkdir(output, { recursive: true, mode: 0o700 });
const home = await mkdtemp(join(output, 'installed-'));
await chmod(home, 0o700);
await mkdir(join(home, 'Documents'));
const profile = join(home, 'profile');
await mkdir(profile, { mode: 0o700 });
execFileSync(process.execPath, ['scripts/local-ai/provision.mjs', profile, model, venv], { stdio: 'inherit' });
const executable = execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print CFBundleExecutable', join(bundle, 'Contents/Info.plist')], { encoding: 'utf8' }).trim();
const env = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, CFFIXED_USER_HOME: home,
  NATIVELY_TEST_USERDATA: profile, NATIVELY_DISABLE_ONBOARDING_ORCH: '1', NATIVELY_DISABLE_PHONE_MIRROR: '1',
  ...(process.env.SNEAK_TEST_OLLAMA ? { OLLAMA_HOST: process.env.SNEAK_TEST_OLLAMA } : {}) };
const secret = randomBytes(32).toString('hex');
const password = randomBytes(32).toString('hex');
const cloudProcess = spawn(process.execPath, [join(cloud, 'dist/index.js')], {
  cwd: home, env: { ...env, CLOUD_ENV: 'test', CLOUD_PORT: '0', CLOUD_MODE: 'account-sandbox',
    CLOUD_DATABASE: join(home, 'cloud.sqlite'), CLOUD_SANDBOX_ADMIN_EMAIL: 'operator@example.invalid',
    CLOUD_SANDBOX_ADMIN_PASSWORD: password, CLOUD_SANDBOX_WEBHOOK_SECRET: secret },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const cloudDone = once(cloudProcess, 'exit');
cloudProcess.stderr.resume();
let application;
let count = 0;
const check = (label, result) => { assert.ok(result, label); console.log('PASS', ++count, label); };
async function cloudPort() {
  let output = '';
  const signal = AbortSignal.timeout(8000);
  for await (const [chunk] of on(cloudProcess.stdout, 'data', { signal })) {
    output += chunk;
    const match = output.match(/127\.0\.0\.1:(\d+)/);
    if (match) return Number(match[1]);
  }
  throw new Error('Cloud did not announce a port');
}
async function port() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const number = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return number;
}
async function mainWindow(app) {
  for (let tries = 0; tries < 80; tries++) {
    for (const page of app.windows()) {
      if (await page.getByRole('button', { name: 'Settings', exact: true }).isVisible().catch(() => false)) return page;
    }
    await delay(250);
  }
  throw new Error('Launcher Settings control was unavailable: ' + app.windows().map(page => page.url()).join(', '));
}
const beginApp = async () => {
  const app = await electron.launch({ executablePath: join(bundle, 'Contents/MacOS', executable),
    args: ['--use-mock-keychain', '--user-data-dir=' + profile], cwd: home, env, timeout: 30_000 });
  application = app;
  return mainWindow(app);
};
try {
  const baseURL = 'http://127.0.0.1:' + await cloudPort();
  const config = { baseURL, allowInsecureLoopback: true, timeoutMs: 5000 };
  const client = new SandboxCloudClient(config);
  const admin = new SandboxCloudClient({ ...config, token: (await client.login('operator@example.invalid', password)).secret });
  const email = 'desktop-fixture@example.invalid';
  const account = await client.register(email, password);
  const verification = await admin.adminChallenge(account.id, 'verify');
  await client.verify(verification.code);
  const credential = await client.login(email, password);
  const session = new SandboxCloudClient({ ...config, token: credential.secret });
  const event = JSON.stringify({ id: randomUUID(), accountId: account.id, revision: 2, action: 'subscribe',
    plan: 'test-standard', credits: 100_000, requests: 3, expiresAt: Date.now() + 86_400_000 });
  const timestamp = String(Date.now());
  const signature = createHmac('sha256', secret).update(timestamp + '.').update(event).digest('hex');
  const grant = await fetch(baseURL + '/v1/billing/sandbox-events', { method: 'POST', body: event,
    headers: { 'content-type': 'application/json', 'x-sandbox-timestamp': timestamp, 'x-sandbox-signature': 'sha256=' + signature } });
  check('standalone account sandbox fixture provisioned', grant.ok);
  const access = await session.createKey(['chat:write', 'models:read', 'usage:read'], 1);
  const page = await beginApp();
  const local = (action, value) => page.evaluate(({ action, value }) => window.electronAPI.localAiControl(action, value), { action, value });
  const cloudControl = (action, value) => page.evaluate(({ action, value }) => window.electronAPI.cloudSandboxControl(action, value), { action, value });
  const initial = await local('status');
  const preflight = await page.evaluate(() => window.electronAPI.runLocalFallbackPreflight());
  check('installed preflight verifies native loading and packaged retrieval assets', preflight.ok);
  check('packaged preload, provisioned model, opt-in defaults', initial.model.available && !initial.model.running && !initial.api.running);
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await settings.click();
  await page.getByRole('button', { name: 'AI Providers', exact: true }).click({ timeout: 6000 });
  await page.getByRole('heading', { name: 'Sneak-Peek Cloud sandbox' }).waitFor({ timeout: 6000 });
  await page.getByLabel('Sandbox address').fill(baseURL);
  await page.getByLabel('Sandbox credential').fill(access.secret);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const discovered = await session.models();
  const sandboxModel = discovered.data[0].id;
  await page.getByLabel('Sandbox model').selectOption(sandboxModel, { timeout: 8000 });
  check('real Settings UI connected via packaged SDK to the standalone Cloud', sandboxModel);
  await page.getByLabel('Question', { exact: true }).fill('Explain a database index briefly.');
  await page.getByLabel('Stream the answer').uncheck();
  await page.getByRole('button', { name: 'Send to sandbox' }).click();
  await page.getByLabel('Sandbox answer', { exact: true }).waitFor({ timeout: 15_000 });
  check('canonical non-streaming answer settles once', (await session.usage()).data.filter(row => row.status === 'completed').length === 1);
  await page.getByLabel('Stream the answer').check();
  await page.getByRole('button', { name: 'Send to sandbox' }).click();
  await page.getByLabel('Sandbox answer', { exact: true }).waitFor({ timeout: 15_000 });
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('button'))
    .find(button => button.textContent === 'Send to sandbox')?.disabled);
  check('streaming answer reaches the renderer and settles at the Cloud', (await session.usage()).data.filter(row => row.status === 'completed').length === 2);
  await page.getByRole('button', { name: 'Send to sandbox' }).click();
  for (let i = 0; i < 30 && !(await session.usage()).data.some(row => row.status === 'reserved'); i++) await delay(5);
  await page.getByRole('button', { name: 'Stop sandbox answer' }).evaluate(button => button.click());
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('button'))
    .find(button => button.textContent === 'Send to sandbox')?.disabled);
  for (let i = 0; i < 30 && !(await session.usage()).data.some(row => row.status === 'interrupted'); i++) await delay(50);
  check('STOP explicitly cancels the owned stream at the server', (await session.usage()).data.filter(row => row.status === 'interrupted').length === 1);
  await assert.rejects(cloudControl('answer', { id: randomUUID(), model: sandboxModel, question: 'Explain a mutex.', stream: false }), /allowance is exhausted/);
  check('server quota denial does not dispatch an extra generation', (await session.usage()).data.length === 3);
  await session.revokeKey(access.id);
  await assert.rejects(cloudControl('allowances'), /expired or was revoked/);
  await cloudControl('disconnect');
  check('revocation and disconnect fail closed', true);
  cloudProcess.kill('SIGTERM');
  await cloudDone;
  await assert.rejects(cloudControl('connect', { endpoint: baseURL, secret: credential.secret }), /sandbox request failed/i);
  check('offline Cloud connection fails closed', true);

  const time = performance.now();
  await page.getByRole('button', { name: 'Start local model', exact: true }).click();
  await page.getByText('Model ready', { exact: false }).waitFor({ timeout: 60_000 });
  const modelMs = Math.round(performance.now() - time);
  const selected = await page.evaluate(() => window.electronAPI.setModel('custom-sneak-peek-ai'));
  assert.equal(selected.success, true, selected.error);
  const api = await local('api-start', await port());
  const key = await local('key-create', ['models:read', 'chat:write']);
  const apiHeaders = { authorization: 'Bearer ' + key.secret, 'content-type': 'application/json' };
  const send = (route, options = {}) => fetch(api.endpoint + route, { headers: apiHeaders, ...options });
  const models = await (await send('/v1/models')).json();
  check('explicit installed MLX start and exact selected model ready', models.data[0]?.id === 'custom-sneak-peek-ai');
  const start = performance.now();
  const body = JSON.stringify({ model: models.data[0].id, stream: true,
    messages: [{ role: 'user', content: 'Define a database index in one or two sentences.' }] });
  const response = await send('/v1/chat/completions', { method: 'POST', body, signal: AbortSignal.timeout(20_000) });
  let sse = '', firstChunkMs;
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    sse += chunk;
    if (firstChunkMs === undefined && sse.includes('"content":')) firstChunkMs = Math.round(performance.now() - start);
  }
  check('real model streams canonical output to installed HTTP API', response.ok && sse.includes('[DONE]'));
  console.log('TIMING', JSON.stringify({ modelMs, firstChunkMs, completionMs: Math.round(performance.now() - start) }));
  console.log('ANSWER', sse.split('\n').filter(row => row.startsWith('data: {')).map(row => JSON.parse(row.slice(6)).choices?.[0]?.delta?.content || '').join(''));
  async function measureHoldout(modelId, fileName) {
    const files = ['scripts/local-ai/data/heldout.jsonl', 'scripts/local-ai/data/desktop-holdout.jsonl'];
    const results = [];
    for (const file of files) {
      const rows = (await readFile(file, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
      for (const input of rows) {
        const started = performance.now();
        const result = await send('/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(25_000),
          body: JSON.stringify({ model: modelId, stream: true,
            messages: input.messages ?? [{ role: 'user', content: input.question }] }) });
        const chunks = [];
        let pending = '', done = false, error;
        for await (const chunk of result.body.pipeThrough(new TextDecoderStream())) {
          pending += chunk;
          for (let end; (end = pending.indexOf('\n\n')) >= 0;) {
            const frame = pending.slice(0, end);
            pending = pending.slice(end + 2);
            if (!frame.startsWith('data: ')) continue;
            const payload = frame.slice(6);
            if (payload === '[DONE]') { done = true; continue; }
            const event = JSON.parse(payload);
            if (event.error) error = event.error.code;
            const text = event.choices?.[0]?.delta?.content;
            if (text) chunks.push({ text, ms: Math.round(performance.now() - started) });
          }
        }
        const row = { ...input, file, modelId, status: result.status, error, done, chunks,
          answer: chunks.map(chunk => chunk.text).join(''), completionMs: Math.round(performance.now() - started) };
        results.push(row);
        await writeFile(join(home, fileName), JSON.stringify(results, null, 2), { mode: 0o600 });
        console.log('HOLDOUT', modelId, row.id, row.chunks[0]?.ms, row.completionMs, row.done, row.error ?? '');
      }
    }
  }
  if (process.env.SNEAK_DESKTOP_HOLDOUT === '1') await measureHoldout(models.data[0].id, 'holdout-mlx.json');
  const cancelId = randomUUID();
  const pending = await send('/v1/chat/completions', { method: 'POST', body, headers: { ...apiHeaders, 'X-Request-Id': cancelId } });
  assert.equal(pending.headers.get('x-request-id'), cancelId);
  const cancelled = await send('/v1/requests/' + cancelId + '/cancel', { method: 'POST' });
  check('installed HTTP cancellation releases an active real-model request',
    cancelled.ok && !(await pending.text()).includes('[DONE]'));
  await local('model-stop');
  const stopped = await local('status');
  check('model STOP closes API and worker', !stopped.model.running && !stopped.api.running && stopped.api.active === 0);
  await assert.rejects(send('/health'));
  if (process.env.SNEAK_TEST_OLLAMA && process.env.SNEAK_DESKTOP_HOLDOUT === '1') {
    const name = 'llama3.2:3b';
    const ollama = await page.evaluate(id => window.electronAPI.setModel('ollama-' + id), name);
    assert.equal(ollama.success, true);
    await local('api-start', Number(new URL(api.endpoint).port));
    check('disconnected Cloud leaves the selected Ollama route available',
      (await (await send('/v1/models')).json()).data[0]?.id === name);
    // Model choice is explicit in this disposable profile. A separate warm-up
    // is excluded from ready timings for both this model and MLX.
    const warming = performance.now();
    const warmup = await send('/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({ model: name, messages: [{ role: 'user', content: 'Define a database index in one or two sentences.' }] }) });
    console.log('OLLAMA WARMUP', warmup.status, Math.round(performance.now() - warming));
    await warmup.text();
    await measureHoldout(name, 'holdout-ollama.json');
    await local('api-stop');
  }

  const log = await readFile(join(home, 'Documents/natively_debug.log'), 'utf8');
  check('neither application credential appears in app debug log', !log.includes(access.secret) && !log.includes(key.secret));
  const ranks = await application.evaluate(async () => {
    const load = process.getBuiltinModule('node:module').createRequire(process.resourcesPath + '/app.asar/package.json');
    const { getLocalReranker } = load('./dist-electron/electron/rag/LocalReranker.js');
    const reranker = getLocalReranker();
    try {
      return await reranker.rerank('What is the capital of France?', [
        'Bananas are a source of potassium.',
        'Paris is the capital city of France.',
      ]);
    } finally {
      await reranker.__resetForTests();
    }
  });
  check('actual packaged BGE inference reranks relevant evidence first', ranks?.[0]?.index === 1 && ranks.length === 2);
  await application.close();
  application = undefined;
  const reopened = await beginApp();
  const final = await reopened.evaluate(() => window.electronAPI.localAiControl('status'));
  check('packaged relaunch restores key metadata but starts neither service', final.api.keys.length === 1 && !final.api.running && !final.model.running);
  await reopened.evaluate(() => window.electronAPI.localAiControl('model-start'));
  await reopened.evaluate(() => window.electronAPI.setModel('custom-sneak-peek-ai'));
  const onQuit = await reopened.evaluate(port => window.electronAPI.localAiControl('api-start', port), await port());
  const workerPath = join(profile, 'local-ai', 'v1', 'model');
  const workerAlive = () => execFileSync('/bin/ps', ['-axo', 'command='], { encoding: 'utf8' })
    .split('\n').some(command => command.includes('--model-dir ' + workerPath));
  assert.equal(workerAlive(), true);
  assert.equal((await fetch(onQuit.endpoint + '/health')).ok, true);
  await application.close();
  application = undefined;
  for (let poll = 0; poll < 30 && workerAlive(); poll++) await delay(50);
  assert.equal(workerAlive(), false);
  await assert.rejects(fetch(onQuit.endpoint + '/health'));
  check('graceful application quit releases the live worker and API listener', true);
} finally {
  await application?.close().catch(() => undefined);
  if (cloudProcess.exitCode === null && cloudProcess.signalCode === null) cloudProcess.kill('SIGTERM');
  await Promise.race([cloudDone, delay(3000)]);
  if (cloudProcess.exitCode === null && cloudProcess.signalCode === null) cloudProcess.kill('SIGKILL');
  console.log('Private evidence profile:', home);
}
