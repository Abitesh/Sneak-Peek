// Exercise real Desktop settings, preload and the trusted Electron Cloud session.
// The standalone Cloud fixture is shipped in the SDK repository test scripts.
import assert from 'node:assert/strict';
import { execFileSync, fork, spawn } from 'node:child_process';
import { createHmac, randomUUID, randomBytes } from 'node:crypto';
import { on, once } from 'node:events';
import { mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from '@playwright/test';
import { PreviewSessionClient, SandboxCloudClient } from '@sneak-peek/sdk';

const paths = process.argv.slice(2);
if (paths.length < 4 || paths.length > 5) throw Error('Usage: node scripts/audit/verify-desktop-cloud-preview.mjs APP CLOUD_ROOT SDK_FIXTURE OUTPUT [--fixture3|--fixture4|--fixture5]');
const [bundle, cloudRoot, fixturePath, output] = paths.slice(0, 4).map(value => resolve(value));
const allowances=paths[4]==='--fixture5';
const evidence=allowances||paths[4]==='--fixture4';
const fixtureArgs = paths[4] === '--fixture3' || evidence ? [paths[4], '--durable-identity'] : [];
if (paths[4] && fixtureArgs.length === 0) throw Error('Unsupported verification profile');
const contract = allowances?'0.3.0-fixture.5':evidence ? '0.3.0-fixture.4' : fixtureArgs.length ? '0.3.0-fixture.3' : '0.3.0-fixture.2';
const packaged = bundle.endsWith('.app');
const executablePath = packaged
  ? join(bundle, 'Contents/MacOS', execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print CFBundleExecutable', join(bundle, 'Contents/Info.plist')], { encoding: 'utf8' }).trim())
  : bundle;

await mkdir(output, { recursive: true, mode: 0o700 });
const home = await mkdtemp(join(output, 'desktop-preview-'));
const userData = join(home, 'profile');
await mkdir(userData);
await mkdir(join(home, 'Documents'));
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, CFFIXED_USER_HOME: home,
  NATIVELY_TEST_USERDATA: userData, NATIVELY_DISABLE_ONBOARDING_ORCH: '1', NATIVELY_DISABLE_PHONE_MIRROR: '1',
  NATIVELY_LOCAL_PREFLIGHT_DELAY_MS: '500', NATIVELY_INTENT_WARMUP_DELAY_MS: '800',
};
const fixtureEnv={...env,...(process.env.SNEAK_TEST_PG_SOCKET?{SNEAK_TEST_PG_SOCKET:process.env.SNEAK_TEST_PG_SOCKET}:{})};
const fixture = fork(fixturePath, [cloudRoot, ...fixtureArgs], { env:fixtureEnv, cwd: home, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
const fixtureExit = once(fixture, 'exit');
let application;
let passes = 0;
const check = (label, result = true) => { assert.ok(result, label); console.log('PASS', ++passes, label); };
const pending = new Map();
let resolveReady;
const ready = new Promise(resolve => { resolveReady = resolve; });
fixture.on('message', message => {
  if (message.event === 'ready') resolveReady(message);
  const job = pending.get(message.id);
  if (job) {
    pending.delete(message.id);
    clearTimeout(job.timer);
    if (message.error) job.reject(Error(message.error)); else job.resolve(message.value);
  }
});

function op(operation, data = {}) {
  return new Promise((resolve, reject) => {
    const id = randomUUID();
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Fixture operation timed out')); }, 8000);
    pending.set(id, { resolve, reject, timer });
    fixture.send({ id, operation, ...data }, error => {
      if (!error) return;
      pending.delete(id);
      clearTimeout(timer);
      reject(error);
    });
  });
}

function fixtureWav() {
  const input = Buffer.alloc(44 + 3_200);
  input.write('RIFF', 0);
  input.writeUInt32LE(input.length - 8, 4);
  input.write('WAVEfmt ', 8);
  input.writeUInt32LE(16, 16);
  input.writeUInt16LE(1, 20);
  input.writeUInt16LE(1, 22);
  input.writeUInt32LE(16_000, 24);
  input.writeUInt32LE(32_000, 28);
  input.writeUInt16LE(2, 32);
  input.writeUInt16LE(16, 34);
  input.write('data', 36);
  input.writeUInt32LE(input.length - 44, 40);
  return input;
}

async function verifyStable(page, password) {
  const secret = randomBytes(32).toString('hex');
  const operator = 'operator@example.invalid';
  const process = spawn(globalThis.process.execPath, [join(cloudRoot, 'dist/index.js')], {
    cwd: home,
    env: { ...env, CLOUD_ENV: 'test', CLOUD_PORT: '0', CLOUD_MODE: 'account-sandbox',
      CLOUD_DATABASE: join(home, 'stable.sqlite'), CLOUD_SANDBOX_ADMIN_EMAIL: operator,
      CLOUD_SANDBOX_ADMIN_PASSWORD: password, CLOUD_SANDBOX_WEBHOOK_SECRET: secret },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exit = once(process, 'exit');
  try {
    let startup = '';
    let port;
    for await (const [chunk] of on(process.stdout, 'data', { signal: AbortSignal.timeout(10_000) })) {
      startup += chunk;
      port = startup.match(/127\.0\.0\.1:(\d+)/)?.[1];
      if (port) break;
    }
    const baseURL = `http://127.0.0.1:${port}`;
    const config = { baseURL, allowInsecureLoopback: true };
    const client = new SandboxCloudClient(config);
    const admin = new SandboxCloudClient({ ...config, token: (await client.login(operator, password)).secret });
    const email = 'stable-desktop@example.invalid';
    const account = await client.register(email, password);
    await client.verify((await admin.adminChallenge(account.id, 'verify')).code);
    const session = new SandboxCloudClient({ ...config, token: (await client.login(email, password)).secret });
    const event = JSON.stringify({ id: randomUUID(), accountId: account.id, revision: 2, action: 'subscribe',
      plan: 'test-standard', credits: 100_000, requests: 2, expiresAt: Date.now() + 86_400_000 });
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', secret).update(`${timestamp}.${event}`).digest('hex');
    const grant = await fetch(`${baseURL}/v1/billing/sandbox-events`, { method: 'POST', body: event,
      headers: { 'content-type': 'application/json', 'x-sandbox-timestamp': timestamp, 'x-sandbox-signature': `sha256=${signature}` } });
    assert.ok(grant.ok);

    await page.getByLabel('Cloud contract').selectOption('0.2.0');
    await page.getByLabel('Sandbox address').fill(baseURL);
    await page.getByLabel('Connection method').selectOption('password');
    await page.getByLabel('Cloud email').fill(email);
    await page.getByLabel('Cloud password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const model = (await session.models()).data[0].id;
    await page.getByLabel('Sandbox model').selectOption(model);
    await page.getByLabel('Question', { exact: true }).fill('Explain a database index briefly.');
    const stream = page.getByLabel('Stream the answer');
    for (const [index, streaming] of [false, true].entries()) {
      await stream.setChecked(streaming);
      await page.getByRole('button', { name: 'Send to sandbox' }).click();
      await page.getByLabel('Sandbox answer', { exact: true }).waitFor();
      await page.getByRole('status').filter({ hasText: 'Working…' }).waitFor({ state: 'hidden' });
      check(`stable 0.2.0 ${streaming ? 'streaming' : 'non-streaming'} answer settles once`,
        (await session.usage()).data.filter(row => row.status === 'completed').length === index + 1);
    }
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Working…' }).waitFor({ state: 'hidden' });
  } finally {
    process.kill('SIGTERM');
    await exit;
  }
}

async function launcher(app) {
  for (let tries = 0; tries < 100; tries++) {
    for (const page of app.windows()) {
      if (await page.getByRole('button', { name: 'Settings', exact: true }).isVisible().catch(() => false)) return page;
    }
    await delay(200);
  }
  throw Error('Launcher Settings control was unavailable');
}

const progress = async (predicate, description) => {
  for (let i = 0; i < 60; i++) {
    const current = await op('stats');
    if (predicate(current)) return current;
    await delay(30);
  }
  assert.fail(description);
};

try {
  const { baseURL } = await Promise.race([ready, delay(8000).then(() => { throw Error('Cloud fixture did not start'); })]);
  const email = 'desktop-preview@example.invalid';
  const password = randomBytes(20).toString('hex');
  const owner = await op('provision', { email, password });
  const settings = { baseURL, allowInsecureLoopback: true, experimentalContract: contract };
  const direct = new PreviewSessionClient({ ...settings, sessionToken: owner.sessionToken });
  const source = await direct.createSource({ kind: 'project', label: 'Fixture work queue', text: 'A queue stores a unique job identifier and running state.' });
  const second = await op('provision', { email: 'desktop-second@example.invalid', password });
  const secondClient = new PreviewSessionClient({ ...settings, sessionToken: second.sessionToken });
  const foreign = await secondClient.createSource({ kind: 'project', label: 'Other tenant', text: 'This source is private.' });

  const launchStarted = performance.now();
  const args = [...(packaged ? [] : [process.cwd()]), '--use-mock-keychain', '--user-data-dir=' + userData];
  application = await electron.launch({ executablePath, args, cwd: home, env, timeout: 45_000 });
  const page = await launcher(application);
  const startupMs = Math.round(performance.now() - launchStarted);
  const control = (operation, value) => page.evaluate(({ operation, value }) => window.electronAPI.cloudSandboxControl(operation, value), { operation, value });
  const before = await op('stats');
  check('offline startup does not call Cloud or restore retired IPC', before.chat === 0 && await page.evaluate(() => !('localAiControl' in window.electronAPI)));
  const preflight = await page.evaluate(() => window.electronAPI.runLocalFallbackPreflight());
  check('local retrieval preflight passes', preflight.ok);

  await page.getByRole('button', { name: 'Modes', exact: true }).click();
  const star = page.getByRole('switch', { name: 'Enable STAR method', exact: true });
  const initialStar = await star.isChecked();
  await star.setChecked(!initialStar);
  check('session preference switch reports the changed accessibility state',
    await star.getAttribute('aria-checked') === String(!initialStar));
  await star.setChecked(initialStar);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'AI Providers', exact: true }).click();
  await page.getByRole('heading', { name: 'Sneak-Peek Cloud sandbox' }).waitFor();
  await page.getByLabel('Cloud contract').selectOption(contract);
  await page.getByLabel('Sandbox address').fill(baseURL);
  await page.getByLabel('Connection method').selectOption('password');
  await page.getByLabel('Cloud email').fill(email);
  await page.getByLabel('Cloud password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const model = 'sneak-peek-flash';
  await page.getByLabel('Sandbox model').selectOption(model);
  await page.getByRole('button', { name: 'Account, usage and billing' }).click();
  await page.getByLabel('Cloud account and billing').getByText(email, { exact: false }).waitFor();
  check(`${contract} password login, exact model, account and billing render in the app`);
  if(allowances) {
    const plan=page.getByLabel('Remaining plan allowances');
    await plan.getByText('Audio seconds · 15 of 15 remaining',{exact:true}).waitFor();
    check('the packaged application reads the authoritative plan allowance from the trusted SDK');
  }
  const wrong = { id: randomUUID(), model, question: 'Explain the work queue.', sourceIds: [foreign.id], stream: true };
  await assert.rejects(control('answer', wrong), /authorized Cloud sources/);
  check('foreign Cloud evidence cannot be sent from Desktop', (await op('stats')).chat === before.chat);

  await page.getByRole('button', { name: 'Load Cloud sources' }).click();
  await page.getByLabel(/Fixture work queue/).check();
  await page.getByLabel('Question', { exact: true }).fill('How does the fixture work queue manage job state for synthetic-evidence-turn?');
  const send = page.getByRole('button', { name: 'Send to sandbox' });
  const anchor = await page.evaluate(() => performance.now());
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const output = document.querySelector('[aria-label="Sandbox answer"]');
      if (output?.textContent?.trim()) {
        document.documentElement.dataset.cloudFirstText = String(performance.now());
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await send.click();
  const answer = page.getByLabel('Sandbox answer', { exact: true });
  await answer.waitFor();
  await page.getByText('openai · gpt-6-luna', { exact: true }).waitFor();
  const timing = await page.evaluate(start => ({
    firstUsefulRendererMs: Math.round(Number(document.documentElement.dataset.cloudFirstText) - start),
    completionRendererMs: Math.round(performance.now() - start),
  }), anchor);
  check('explicit fixture evidence and exact provider/model returned by one stream',
    (await answer.textContent()).includes(source.id) && (await op('stats')).chat === before.chat + 1);

  await page.getByLabel(/Fixture work queue/).uncheck();
  const capability = page.getByRole('combobox', { name: 'Cloud capability', exact: true });
  await capability.selectOption('embeddings');
  await page.getByLabel('Text to embed').fill('fixture sample');
  await assert.rejects(control('embeddings', { model, input: 'private sample' }), /authorize/);
  check('capability without explicit consent never dispatches', (await op('stats')).embedding === 0);
  await page.getByLabel('Send this selected input to Cloud').check();
  await page.getByRole('button', { name: 'Run capability' }).click();
  await page.getByText('Embedding vector (64 dimensions)', { exact: true }).waitFor();
  check('authorized embedding metered once', (await op('stats')).embedding === 1);
  await capability.selectOption('transcription');
  await page.getByLabel(/PCM WAV file/).setInputFiles({ name: 'fixture.wav', mimeType: 'audio/wav', buffer: fixtureWav() });
  await page.getByLabel('Send this selected input to Cloud').check();
  await page.getByRole('button', { name: 'Run capability' }).click();
  await page.getByText('A synthetic transcript.', { exact: true }).waitFor();
  check('explicitly chosen WAV transcribed and metered once', (await op('stats')).transcription === 1);

  // Hold the browser's file read until after STOP settles. The real selected file
  // and consent controls remain in use, while the asynchronous boundary is deterministic.
  await page.evaluate(() => {
    const original = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      return new Promise(resolve => {
        window.releaseFixtureAudio = () => {
          File.prototype.arrayBuffer = original;
          resolve(original.call(this));
        };
      });
    };
  });
  await page.getByLabel(/PCM WAV file/).setInputFiles({ name: 'stopped.wav', mimeType: 'audio/wav', buffer: fixtureWav() });
  await page.getByLabel('Send this selected input to Cloud').check();
  await page.getByRole('button', { name: 'Run capability' }).click();
  await page.waitForFunction(() => typeof window.releaseFixtureAudio === 'function');
  await page.getByRole('button', { name: 'Stop sandbox answer' }).click();
  await page.getByRole('status').filter({ hasText: 'Working…' }).waitFor({ state: 'hidden' });
  await page.evaluate(() => window.releaseFixtureAudio());
  await page.getByLabel(/PCM WAV file/).setInputFiles({ name: 'resumed.wav', mimeType: 'audio/wav', buffer: fixtureWav() });
  await page.getByLabel('Send this selected input to Cloud').check();
  await page.getByRole('button', { name: 'Run capability' }).click();
  await page.getByText('A synthetic transcript.', { exact: true }).waitFor();
  check('stopping during file read revokes the pending upload and later consent works', (await op('stats')).transcription === 2);

  await op('stream-mode', { mode: 'stall' });
  await send.click();
  await progress(status => status.chat === before.chat + 2, 'Cloud stream was not active before STOP');
  await page.getByRole('button', { name: 'Stop sandbox answer' }).click();
  await progress(status => status.chatCancelled >= 1 && status.active === 0, 'Cloud did not cancel the stopped stream');
  await answer.waitFor({ state: 'hidden' });
  check('STOP cancels Cloud work and clears stale output');

  await send.click();
  await progress(status => status.chat === before.chat + 3, 'Cloud stream was not active before replacement');
  await op('stream-mode', { mode: 'normal' });
  await page.getByRole('button', { name: 'Replace answer' }).click();
  await answer.waitFor();
  await page.getByText('openai · gpt-6-luna', { exact: true }).waitFor();
  await progress(status => status.chat === before.chat + 4 && status.chatCancelled >= 2, 'Replacement did not cancel the first Cloud job');
  check('replacement settles exactly one new stream');

  if (allowances) {
    const prompt = page.getByRole('textbox', { name: /^Question\b/ });
    const lastTurn = page.getByLabel('Include the last source-free Cloud turn in this request');
    const answer = async (text, includePrevious) => {
      await prompt.fill(text);
      if (includePrevious) await lastTurn.check();
      await send.click();
      await page.getByText('openai · gpt-6-luna', { exact:true }).waitFor();
      assert.equal(await lastTurn.isChecked(), false);
      return op('stats');
    };
    await page.getByLabel(/Fixture work queue/).check();
    await answer('What does synthetic-evidence-turn say about the queue?', false);
    await page.getByLabel(/Fixture work queue/).uncheck();
    const sourceFree = await answer('The synthetic-queue-ember label names the work queue.', true);
    assert.equal(sourceFree.fixturePreviousEvidenceTurn, false);
    const followUp = await answer('What label did I give it?', true);
    assert.equal(followUp.fixturePreviousTurn, true);
    await answer('The synthetic-queue-ember label names the work queue.', false);
    assert.equal((await answer('Explain the work queue again.', false)).fixturePreviousTurn, false);
    check('Cloud follow-up uses a prior source-free turn only with fresh consent');
  }

  if(evidence) {
    const workspace=page.getByLabel('Cloud evidence transfer', {exact:true});
    await assert.rejects(control('evidence-upload',{label:'Unapproved fixture',format:'txt',
      content:Buffer.from('local only').toString('base64')}),/Authorize/);
    await workspace.getByLabel('Evidence label').fill('Packaged fixture evidence');
    await workspace.getByLabel('TXT, Markdown, CSV or JSON').setInputFiles({name:'fixture.md',
      mimeType:'text/markdown',buffer:Buffer.from('The selected document explains the work queue.')});
    await workspace.getByLabel('Send this selected document to Cloud').check();
    await workspace.getByRole('button',{name:'Import document',exact:true}).click();
    await page.getByLabel(/Packaged fixture evidence/).waitFor();
    await workspace.getByRole('button',{name:'Load approved research'}).click();
    await workspace.getByLabel('Approved resource').selectOption('work-queue');
    await workspace.getByLabel('Save selected research to Cloud evidence').check();
    await workspace.getByRole('button',{name:'Retrieve resource'}).click();
    await page.getByLabel(/Fixture research guide · document/).waitFor();
    const available=await control('sources');
    assert(available.some(source=>source.label==='Packaged fixture evidence'));
    assert(available.some(source=>source.label==='Fixture research guide'));
    check('selected file and approved research use the trusted SDK and appear as Cloud sources');
  }

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByLabel('Connection method').waitFor();
  const keyView = await control('connect', { endpoint: baseURL, secret: owner.testKey, profile: settings.experimentalContract });
  check('test keys do not get a customer capability', keyView.kind === 'test-key' && !keyView.models[0].capabilities.includes('embeddings'));
  await assert.rejects(control('embeddings', { model, input: 'denied', consent: true }), /Sign in/);
  await op('revoke-key', { accountId: owner.accountId, keyId: owner.keyId });
  await assert.rejects(control('allowances'), /expired or was revoked/);
  check('revoked fixture key fails closed');

  const zero = await op('provision', { email: 'desktop-quota@example.invalid', password, requests: 0 });
  await control('connect', { endpoint: baseURL, secret: zero.testKey, profile: settings.experimentalContract });
  const beforeDenied = await op('stats');
  await assert.rejects(control('answer', { id: randomUUID(), model, question: 'Explain a work queue.', stream: false }), /allowance is exhausted/);
  check('Cloud quota denial does not dispatch any uncounted generation', (await op('stats')).chat === beforeDenied.chat);

  const started = await control('google-start', { endpoint: baseURL, profile: contract });
  const callback = await op('google-callback', { authorizationUrl: started.authorizationUrl, email: 'google-desktop@example.invalid', subject: 'desktop-user' });
  assert.equal(started.browserBinding, undefined);
  await assert.rejects(control('google-complete', { ...callback, state: 'different' }), /invalid or expired/);
  const google = await control('google-complete', callback);
  check('trusted fixture Google exchange binds state and returns only a local session view', google.kind === 'session' && !google.secret);
  await assert.rejects(control('google-complete', callback), /invalid or expired/);
  await control('logout');
  await op('shutdown');
  await fixtureExit;
  await assert.rejects(control('connect', { endpoint: baseURL, secret: owner.sessionToken, profile: settings.experimentalContract }), /request failed/i);
  check('offline Cloud connection fails closed');
  if (fixtureArgs.length) await verifyStable(page, password);
  if (packaged && allowances) {
    await assert.rejects(stat(join(bundle, 'Contents/Resources/app-update.yml')), { code: 'ENOENT' });
    const message = await page.evaluate(async () => {
      let release;
      const result = new Promise(resolve => { release = window.electronAPI.onUpdateError(resolve); });
      try {
        await window.electronAPI.checkForUpdates();
        return await Promise.race([result, new Promise(resolve => setTimeout(() => resolve(''), 2500))]);
      } finally { release?.(); }
    });
    check('private package reports its unavailable update feed without a release request',
      message === 'This build has no update feed. Install an updated package supplied by the owner.');
  }

  const mainPid = application.process().pid;
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss='], { encoding: 'utf8' }).trim().split('\n').map(line => line.trim().split(/\s+/).map(Number));
  const tree = new Set([mainPid]);
  for (let size = 0; size !== tree.size;) {
    size = tree.size;
    for (const [pid, parent] of rows) if (tree.has(parent)) tree.add(pid);
  }
  const resources = {
    startupMs, ...timing,
    idleMainRssKiB: rows.find(([pid]) => pid === mainPid)?.[2],
    idleProcessTreeRssKiB: rows.filter(([pid]) => tree.has(pid)).reduce((sum, row) => sum + row[2], 0),
    packaged, applicationExecutableBytes: (await stat(executablePath)).size,
  };
  const exit = once(application.process(), 'exit');
  await application.close();
  const [code] = await exit;
  check('Desktop exits cleanly after disconnect', code === 0);
  application = undefined;
  await writeFile(join(home, 'results.json'), JSON.stringify({ contract, checks: passes, ...resources }, null, 2) + '\n');
  console.log('MEASURE', JSON.stringify(resources));
} finally {
  await application?.close().catch(() => undefined);
  if (fixture.connected) await op('shutdown').catch(() => fixture.kill('SIGTERM'));
  await fixtureExit;
  for (const job of pending.values()) clearTimeout(job.timer);
}
