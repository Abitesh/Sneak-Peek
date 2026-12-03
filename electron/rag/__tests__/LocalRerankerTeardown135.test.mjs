// WORK-0135 / ERR-217: deterministic worker/cleanup lifecycle checks. No ONNX
// model or network is required; the existing real-model tests remain separate.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module from 'node:module';
import { EventEmitter } from 'node:events';
import { Worker as RealWorker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cleanupRerankerFixture } from './fixtures/rerankerFixtureCleanup.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'reranker-teardown135-'));
const env = {
  NATIVELY_LOCAL_MODELS_PATH: fixture,
  NATIVELY_RERANKER_MODEL: 'Xenova/bge-reranker-base',
  NATIVELY_RERANKER_DTYPE: 'q8',
  NATIVELY_ONNX_MAX_CONCURRENT_SESSIONS: '1',
  NATIVELY_ONNX_AVAILABLE_MEM_GB: '8',
  NATIVELY_ONNX_MIN_FREE_GB: '1',
  NATIVELY_ONNX_SENTINEL_DISABLED: '0',
};
const previous = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
Object.assign(process.env, env);
const model = path.join(fixture, 'Xenova/bge-reranker-base');
fs.mkdirSync(path.join(model, 'onnx'), { recursive: true });
for (const file of ['tokenizer.json', 'config.json', 'tokenizer_config.json']) fs.writeFileSync(path.join(model, file), '{}');
fs.writeFileSync(path.join(model, 'onnx/model_quantized.onnx'), Buffer.alloc(2048, 1));

const workers = [];
let autoReady = true;
function deferred() { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; }
class ControlledWorker extends EventEmitter {
  constructor() { super(); this.messages = []; this.terminations = []; workers.push(this); }
  unref() {}
  postMessage(msg) {
    this.messages.push(msg);
    if (msg.type === 'init' && autoReady) queueMicrotask(() => this.emit('message', { type: 'ready', requestId: msg.requestId }));
  }
  terminate() { const d = deferred(); this.terminations.push(d); return d.promise; }
  finish() { this.emit('exit', 1); this.terminations.at(-1).resolve(1); }
}
const originalLoad = Module._load;
Module._load = function (request) {
  if (request === 'worker_threads') return { Worker: ControlledWorker };
  if (request === 'electron') return { app: { getPath: () => fixture, getAppPath: () => fixture, isPackaged: true } };
  return originalLoad.apply(this, arguments);
};
const load = rel => import(pathToFileURL(path.join(root, 'dist-electron/electron', rel)).href);
const { getLocalReranker } = await load('rag/LocalReranker.js');
const { acquireOnnxSlot } = await load('utils/onnxThreadConfig.js');
Module._load = originalLoad;
const reranker = getLocalReranker();
// Every controlled wait is bounded; never rely on a timing race.
async function until(predicate) {
  for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(resolve => setImmediate(resolve)); }
  assert.fail('controlled condition did not occur');
}
after(() => {
  Module._load = originalLoad;
  for (const [k, v] of Object.entries(previous)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

test('delayed termination blocks directory removal, concurrent reset shares barrier, pending inference and ONNX slot settle on exit', { timeout: 5000 }, async () => {
  assert.equal(await reranker.isAvailable(), true);
  const worker = workers.at(-1);
  const pending = reranker.rerank('query', ['passage']);
  await until(() => worker.messages.some(m => m.type === 'rerank'));
  const slot = acquireOnnxSlot(); let released = false; void slot.then(() => { released = true; });
  const dirs = [path.join(fixture, 'temp-a'), path.join(fixture, 'temp-b')];
  dirs.forEach(dir => fs.mkdirSync(dir));
  let restored = false;
  const cleanup = cleanupRerankerFixture({ reset: () => reranker.__resetForTests(), restore: () => { restored = true; }, directories: dirs });
  const reset = reranker.__resetForTests();
  assert.ok(reset instanceof Promise);
  assert.equal(reset, reranker.__resetForTests());
  await until(() => worker.terminations.length === 1);
  assert.equal(restored, false); assert.ok(dirs.every(dir => fs.existsSync(dir))); assert.equal(released, false);
  assert.equal(await reranker.isAvailable(), false);
  worker.finish();
  await Promise.all([reset, cleanup]);
  assert.equal(await pending, null);
  assert.equal(restored, true); assert.ok(dirs.every(dir => !fs.existsSync(dir)));
  const release = await slot; release();
  await reranker.__resetForTests(); assert.equal(worker.terminations.length, 1);
});

test('termination rejection is observable, preserves fixture files and slot until retry exits', { timeout: 5000 }, async () => {
  assert.equal(await reranker.isAvailable(), true);
  const worker = workers.at(-1);
  const dir = path.join(fixture, 'preserve-on-error'); fs.mkdirSync(dir);
  const slot = acquireOnnxSlot(); let admitted = false; void slot.then(() => { admitted = true; });
  let restored = false;
  const clean = cleanupRerankerFixture({ reset: () => reranker.__resetForTests(), restore: () => { restored = true; }, directories: [dir] });
  await until(() => worker.terminations.length === 1);
  const failed = assert.rejects(clean, /controlled termination rejection/);
  worker.terminations[0].reject(new Error('controlled termination rejection'));
  await failed; assert.equal(restored, true); assert.ok(fs.existsSync(dir)); assert.equal(admitted, false);
  const retry = cleanupRerankerFixture({ reset: () => reranker.__resetForTests(), restore: () => {}, directories: [dir] });
  await until(() => worker.terminations.length === 2);
  worker.finish(); await retry; assert.equal(fs.existsSync(dir), false);
  const release = await slot; release();
});

test('reset during pending initialization cancels load and permits a fresh worker', { timeout: 5000 }, async () => {
  autoReady = false;
  const initialCount = workers.length;
  const loading = reranker.isAvailable();
  await until(() => workers.length > initialCount && workers.at(-1).messages.length > 0);
  const worker = workers.at(-1);
  const reset = reranker.__resetForTests(); await until(() => worker.terminations.length === 1);
  worker.finish(); await reset; assert.equal(await loading, false);
  autoReady = true;
  assert.equal(await reranker.isAvailable(), true);
  const next = workers.at(-1); assert.notEqual(next, worker);
  const done = reranker.__resetForTests(); await until(() => next.terminations.length === 1); next.finish(); await done;
});

test('reset fences a load queued behind the ONNX slot without spawning a stale worker', { timeout: 5000 }, async () => {
  const release = await acquireOnnxSlot();
  const count = workers.length;
  const loading = reranker.isAvailable();
  // Let the cache probe and slot acquisition run before resetting.
  await new Promise(resolve => setImmediate(resolve));
  await reranker.__resetForTests(); release();
  assert.equal(await loading, false); assert.equal(workers.length, count);
  const nextSlot = await acquireOnnxSlot(); nextSlot();
});

test('cleanup uses bounded recursive retries and reports persistent failures while attempting both directories', { timeout: 5000 }, async () => {
  const calls = []; const failures = [Object.assign(new Error('persistent ENOTEMPTY'), { code: 'ENOTEMPTY' }), new Error('persistent EBUSY')];
  let restored = false;
  await assert.rejects(cleanupRerankerFixture({ reset: async () => {}, restore: () => { restored = true; }, directories: ['a', 'b'], remove: (dir, options) => {
    assert.equal(restored, true); calls.push(dir);
    assert.deepEqual(options, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    throw failures[calls.length - 1];
  } }), err => err instanceof AggregateError && err.errors[0] === failures[0] && err.errors[1] === failures[1]);
  assert.deepEqual(calls, ['a', 'b']);
});

test('actual Node worker exit resolves before fixture removal (not native ONNX or Windows reproduction)', { timeout: 5000 }, async () => {
  const dir = path.join(fixture, 'real-worker'); fs.mkdirSync(dir);
  const file = path.join(dir, 'held'); fs.writeFileSync(file, 'fixture');
  const worker = new RealWorker(`const { parentPort, workerData } = require('node:worker_threads'); const fs = require('node:fs'); fs.openSync(workerData, 'r'); parentPort.postMessage('open'); setInterval(() => {}, 1000);`, { eval: true, workerData: file });
  let exited = false; worker.once('exit', () => { exited = true; });
  try {
    await new Promise((resolve, reject) => { worker.once('message', resolve); worker.once('error', reject); });
    await cleanupRerankerFixture({ reset: () => worker.terminate(), restore: () => {}, directories: [dir], remove: (p, opts) => { assert.equal(exited, true); fs.rmSync(p, opts); } });
    assert.equal(fs.existsSync(dir), false);
  } finally { if (!exited) await worker.terminate(); }
});
