// Controlled HTTP/ORT fixtures. No network or actual Windows runtime claimed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { REQUIRED_MODEL_FILES, requiredModelsPresent, shouldSkipModelDownload, verifyModels, useWindowsProvisioning } = require('../download-models.js');
const { MODELS, WINDOWS_ASSETS, windowsAssetProblems, downloadAsset, provisionWindowsAssets } = require('../windows-model-provisioning.js');
const { loadLocalModel, verifyRuntime } = require('../verify-windows-local-model-runtime.js');
const silent = { log() {}, warn() {}, error() {} };
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const fixture = (rel, bytes = 'controlled model bytes', maxBytes = 1000) => ({ rel, url: `https://example.invalid/${rel}`, sha256: digest(bytes), maxBytes });
function temp(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'model134-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    return root;
}
function seed(root, rel, bytes) {
    const dest = path.join(root, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes);
    return dest;
}
function noParts(root) {
    assert.equal(fs.readdirSync(root, { recursive: true }).filter(file => file.endsWith('.part')).length, 0);
}

test('Windows standard q8 provisioning has exact existing model IDs and required paths', () => {
    assert.deepEqual(WINDOWS_ASSETS.map(a => a.rel), REQUIRED_MODEL_FILES);
    assert.equal(WINDOWS_ASSETS.length, 12);
    for (const a of WINDOWS_ASSETS) {
        assert.match(a.sha256, /^[a-f0-9]{64}$/);
        assert.match(a.url, /^https:\/\/huggingface\.co\/Xenova\//);
    }
    assert.equal(useWindowsProvisioning('win32', {}), true);
    assert.equal(useWindowsProvisioning('win32', { NATIVELY_RERANKER_DTYPE: 'fp32' }), false);
    assert.equal(useWindowsProvisioning('darwin', {}), false);
    assert.equal(useWindowsProvisioning('linux', {}), false);
});

test('Windows rejects nonempty bogus assets without changing macOS presence policy', t => {
    const root = temp(t);
    for (const rel of REQUIRED_MODEL_FILES) seed(root, rel, 'x');
    assert.equal(requiredModelsPresent(root, 'darwin'), true);
    assert.equal(requiredModelsPresent(root, 'win32'), false);
    assert.equal(shouldSkipModelDownload({}, root, 'win32').skip, false);
    assert.equal(verifyModels({ modelsDir: root, platform: 'win32', exitOnFail: false }), false);
});

test('the required asset gate exits nonzero for a corrupt Windows tree', t => {
    const root = temp(t);
    const script = fileURLToPath(new URL('../download-models.js', import.meta.url));
    const result = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(script)}).verifyModels({ modelsDir: ${JSON.stringify(root)}, platform: 'win32' })`], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /VERIFY FAILED/);
    assert.match(result.stderr, /bge-reranker-base/);
});

test('independent provisioning still attempts BGE after persistent MobileBERT failure', async t => {
    const root = temp(t);
    const a = fixture('mobilebert/onnx/model_quantized.onnx');
    const b = fixture('bge/onnx/model_quantized.onnx');
    const calls = [];
    const failures = await provisionWindowsAssets(root, { assets: [a, b], log: silent, fetchImpl: async url => {
        calls.push(url);
        return url === a.url ? new Response('unavailable', { status: 503 }) : new Response('controlled model bytes');
    } });
    assert.deepEqual(calls, [a.url, a.url, b.url]);
    assert.deepEqual(failures, [{ rel: a.rel, reason: 'model HTTP 503' }]);
    assert.equal(fs.readFileSync(path.join(root, b.rel), 'utf8'), 'controlled model bytes');
    assert.deepEqual(windowsAssetProblems(root, [a, b]), [{ rel: a.rel, reason: 'missing' }]);
    noParts(root);
});

test('transient failure retries once and a subsequent valid cache hit performs zero fetches', async t => {
    const root = temp(t);
    const a = fixture('model/onnx/model_quantized.onnx');
    let calls = 0;
    const fetchImpl = async () => ++calls === 1 ? new Response('', { status: 503 }) : new Response('controlled model bytes');
    assert.deepEqual(await provisionWindowsAssets(root, { assets: [a], log: silent, fetchImpl }), []);
    assert.equal(calls, 2);
    assert.deepEqual(await provisionWindowsAssets(root, { assets: [a], log: silent, fetchImpl }), []);
    assert.equal(calls, 2);
    noParts(root);
});

test('LFS pointers, nonempty corrupt bytes, empty and missing files do not validate', t => {
    const root = temp(t);
    const a = fixture('a/tokenizer.json', '{"model":{}}');
    const b = fixture('b/model.onnx');
    const c = fixture('c/model.onnx');
    const d = fixture('d/model.onnx');
    seed(root, a.rel, 'version https://git-lfs.github.com/spec/v1\noid sha256:123\nsize 10\n');
    seed(root, b.rel, 'bad bytes');
    seed(root, c.rel, '');
    assert.deepEqual(windowsAssetProblems(root, [a, b, c, d]).map(x => x.reason), ['SHA-256 mismatch', 'SHA-256 mismatch', 'not a valid regular file or size', 'missing']);
});

test('a corrupt existing destination is replaced only by a verified complete transfer', async t => {
    const root = temp(t);
    const a = fixture('a/model.onnx');
    const dest = seed(root, a.rel, 'old corrupt file');
    await assert.rejects(downloadAsset(root, a, { fetchImpl: async () => new Response('wrong') }), /SHA-256 mismatch/);
    assert.equal(fs.readFileSync(dest, 'utf8'), 'old corrupt file');
    noParts(root);
    await downloadAsset(root, a, { fetchImpl: async () => new Response('controlled model bytes') });
    assert.deepEqual(windowsAssetProblems(root, [a]), []);
    noParts(root);
});

test('interrupted response leaves neither a destination nor a partial transfer', async t => {
    const root = temp(t);
    const a = fixture('a/model.onnx');
    const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1, 2])); controller.error(new Error('fixture connection lost')); } });
    await assert.rejects(downloadAsset(root, a, { fetchImpl: async () => new Response(stream) }), /fixture connection lost/);
    assert.equal(fs.existsSync(path.join(root, a.rel)), false);
    noParts(root);
});

test('oversized response is rejected before publishing any asset', async t => {
    const root = temp(t);
    const a = fixture('a/model.onnx', 'ok', 2);
    await assert.rejects(downloadAsset(root, a, { fetchImpl: async () => new Response('oversize') }), /size limit/);
    assert.equal(fs.existsSync(path.join(root, a.rel)), false);
    noParts(root);
});

test('redirects are bounded and non-HTTPS redirects are refused', async t => {
    const root = temp(t);
    const a = fixture('a/model.onnx');
    let calls = 0;
    await assert.rejects(downloadAsset(root, a, { fetchImpl: async () => { calls++; return new Response(null, { status: 302, headers: { location: a.url } }); } }), /redirect limit/);
    assert.equal(calls, 6);
    await assert.rejects(downloadAsset(root, a, { fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'http://example.invalid/model' } }) }), /non-HTTPS/);
    noParts(root);
});

test('a legitimate HTTPS CDN redirect can publish only matching bytes', async t => {
    const root = temp(t);
    const a = fixture('a/model.onnx');
    const urls = [];
    await downloadAsset(root, a, { fetchImpl: async (url, options) => {
        urls.push(url);
        assert.equal(options.credentials, 'omit');
        assert.equal(options.redirect, 'manual');
        return urls.length === 1
            ? new Response(null, { status: 302, headers: { location: 'https://cdn.example.invalid/model' } })
            : new Response('controlled model bytes');
    } });
    assert.deepEqual(urls, [a.url, 'https://cdn.example.invalid/model']);
    assert.deepEqual(windowsAssetProblems(root, [a]), []);
    noParts(root);
});

test('transfer deadline aborts and total budget prevents further attempts', async t => {
    const root = temp(t);
    const a = fixture('a/model.onnx');
    const b = fixture('b/model.onnx');
    // Keep the event loop alive while AbortSignal.timeout fires (it is unref'ed).
    const hold = setInterval(() => {}, 1000);
    t.after(() => clearInterval(hold));
    let calls = 0;
    const failures = await provisionWindowsAssets(root, { assets: [a], attempts: 1, totalMs: 2000, timeoutMs: 25, log: silent, fetchImpl: async (_, { signal }) => {
        calls++;
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    } });
    assert.equal(calls, 1);
    assert.equal(failures.length, 1);
    const exhausted = await provisionWindowsAssets(root, { assets: [a, b], totalMs: 0, log: silent, fetchImpl: async () => { calls++; throw new Error('must not fetch'); } });
    assert.equal(calls, 1);
    assert.equal(exhausted.length, 2);
    noParts(root);
});

test('matching digest cannot certify invalid JSON as a tokenizer', async t => {
    const root = temp(t);
    const a = fixture('a/tokenizer.json', 'not JSON');
    await assert.rejects(downloadAsset(root, a, { fetchImpl: async () => new Response('not JSON') }), /invalid/);
    noParts(root);
});

test('native compatibility gate attempts every model and reports error, timeout and signal', () => {
    const called = [];
    const failures = verifyRuntime({ log: silent, spawn: (_, args, opts) => {
        called.push(args.at(-1));
        assert.equal(opts.timeout, 120_000);
        if (called.length === 1) return { status: 1 };
        if (called.length === 2) return { status: null, error: { code: 'ETIMEDOUT' } };
        return { status: null, signal: 'SIGABRT' };
    } });
    assert.deepEqual(called, MODELS.map(m => m.id));
    assert.deepEqual(failures, called);
    assert.deepEqual(verifyRuntime({ log: silent, spawn: () => ({ status: 0, signal: null }) }), []);
});

test('native load uses exact q8 local-only options and propagates a real loader rejection', async t => {
    const root = temp(t);
    const env = {};
    let disposed = false;
    const m = MODELS[1];
    await loadLocalModel(m, { env, pipeline: async (task, id, options) => {
        assert.equal(task, m.task);
        assert.equal(id, m.id);
        assert.deepEqual(options, { dtype: 'q8', local_files_only: true });
        assert.equal(env.allowRemoteModels, false);
        assert.equal(env.localModelPath, root + path.sep);
        return { dispose: async () => { disposed = true; } };
    } }, root);
    assert.equal(disposed, true);
    await assert.rejects(loadLocalModel(m, { env, pipeline: async () => { throw new Error('system error number 13'); } }, root), /system error number 13/);
});

test('required Windows asset and runtime CI gates are both enforcing; macOS restoration remains', () => {
    const workflow = fs.readFileSync(new URL('../../.github/workflows/build-smoke.yml', import.meta.url), 'utf8');
    assert.match(workflow, /name: Verify required local models present\s+run: node scripts\/download-models\.js --verify/);
    assert.match(workflow, /name: Restore verified BGE tokenizer for native inference tests\s+if: runner\.os == 'macOS'/);
    const setup = workflow.indexOf('name: Setup Node.js');
    const restore = workflow.indexOf('name: Restore verified BGE tokenizer for native inference tests');
    const install = workflow.indexOf('name: Install dependencies');
    const postinstall = workflow.indexOf('name: Verify macOS BGE tokenizer after postinstall');
    const required = workflow.indexOf('name: Verify required local models present');
    const source = workflow.indexOf('name: Verify packaged local fallback assets (source mode)');
    assert.ok(setup >= 0 && setup < restore && restore < install && install < postinstall && postinstall < required && required < source);
    const pinnedHash = '48564c5c7d3fa64d85d95e65414a542385f88b0f128fd8d4163fd7a57f2be05c';
    for (const section of [workflow.slice(restore, install), workflow.slice(postinstall, required)]) {
        assert.ok(section.includes(pinnedHash));
        assert.ok(section.includes('shasum -a 256 -c -'));
        assert.ok(section.includes('JSON.parse'));
    }
    assert.match(workflow, /name: Verify Windows required model runtime loads\s+if: \$\{\{ runner\.os == 'Windows' && !cancelled\(\) \}\}\s+run: node scripts\/verify-windows-local-model-runtime\.js/);
});
