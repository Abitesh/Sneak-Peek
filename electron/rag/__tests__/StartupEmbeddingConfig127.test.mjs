import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const transpile = source => ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
}}).outputText;
const plain = value => JSON.parse(JSON.stringify(value));
function load(source, context) {
  const exports = {};
  vm.runInNewContext(transpile(source), { exports, ...context });
  return exports;
}
function fixture(stored, env, scopes) {
  const process = { env };
  const quiet = { log() {}, warn() {}, error() {} };
  const startupEmbeddingConfig = load(read('../StartupEmbeddingConfig.ts'), { process }).startupEmbeddingConfig;
  const cm = { getOpenaiApiKey: () => stored.openaiKey, getGeminiApiKey: () => stored.geminiKey };
  const settings = { SettingsManager: { getInstance: () => ({ get: () => scopes }) } };
  const require = id => {
    assert.equal(id, './services/SettingsManager');
    return settings;
  };
  // Execute the actual boot-time configuration blocks, not copies of their
  // behavior. Do not import main.ts or start Electron or read real credentials.
  const main = read('../../main.ts');
  const start = main.indexOf(' const cm = CredentialsManager.getInstance();', main.indexOf(' private initializeRAGManager(): void {'));
  const end = main.indexOf(' this.ragManager.setLLMHelper', start);
  assert.ok(start >= 0 && end > start);
  let first, second;
  const state = {};
  const mainContext = { process, startupEmbeddingConfig, require, CredentialsManager: { getInstance: () => cm },
    sqliteDb: {}, db: { getDbPath: () => '', getExtPath: () => '' },
    RAGManager: class { constructor(config) { const { db, dbPath, extPath, ...rest } = config; first = rest; } }, state };
  vm.runInNewContext(transpile(`(function(){${main.slice(start, end)}}).call(state)`), mainContext);
  const helper = read('../../ProcessingHelper.ts');
  const init = helper.indexOf('ragManager.initializeEmbeddings(', helper.indexOf('public loadStoredCredentials()'));
  const marker = helper.indexOf('      const providerDataScopes =', helper.indexOf('public loadStoredCredentials()'));
  const begin = marker >= 0 && marker < init ? marker : init;
  const finish = helper.indexOf('// CRITICAL: Retry pending embeddings', init);
  assert.ok(init >= 0 && finish > init);
  vm.runInNewContext(helper.slice(begin, finish), { process, startupEmbeddingConfig, require,
    openaiKey: stored.openaiKey, geminiKey: stored.geminiKey,
    ragManager: { initializeEmbeddings(config) { second = config; } } });
  return { first, second, startupEmbeddingConfig, process, quiet };
}
function pipeline(f) {
  let probes = 0;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const provider = { name: 'gemini', model: 'fixture', dimensions: 768, space: 'fixture:768' };
  const LocalEmbeddingProvider = class { dimensions = 384; space = 'local:384'; };
  const { EmbeddingPipeline } = load(read('../EmbeddingPipeline.ts'), {
    process: f.process, console: f.quiet, setTimeout() {},
    require(id) {
      if (id === './EmbeddingProviderResolver') return { EmbeddingProviderResolver: { resolve: async () => { probes++; await pending; return provider; } } };
      if (id === './providers/LocalEmbeddingProvider') return { LocalEmbeddingProvider };
      throw Error('Unexpected import: ' + id);
    },
  });
  const db = { prepare: () => ({ get: () => undefined, run: () => ({ changes: 0 }) }) };
  const p = new EmbeddingPipeline(db, { getIncompatibleSpaceCount: () => 0 });
  return { p, release, count: () => probes };
}

test('stored credentials plus rotating env pool: overlapping real boot config blocks start only one resolver', async () => {
  const f = fixture({ openaiKey: 'stored-o', geminiKey: 'stored-g' }, { GEMINI_API_KEY: 'env-g', GEMINI_API_KEY_2: 'env-g2', GOOGLE_API_KEY: 'env-g' }, { embeddings: true });
  const { p, release, count } = pipeline(f);
  const a = p.initialize(f.first);
  const b = p.initialize(f.second);
  const overlapping = count();
  release(); await Promise.all([a,b]);
  assert.equal(overlapping, 1, 'one resolver run, not two');
  assert.deepEqual(plain(f.first), plain(f.second));
  assert.deepEqual(plain(f.first.geminiKeys), ['stored-g','env-g','env-g2']);
  assert.equal(p.getActiveSpaceKey(), 'fixture:768');
});
test('environment-only startup keeps the original ordered pool, endpoint and policy on both callers', async () => {
  const f = fixture({}, { OPENAI_API_KEY: 'env-o', GOOGLE_API_KEY: 'google', GEMINI_API_KEY: 'gemini', OLLAMA_URL: 'http://fixture:11434' }, { embeddings: false });
  const { p, release, count } = pipeline(f);
  const a = p.initialize(f.first), b = p.initialize(f.second);
  release(); await Promise.all([a,b]);
  assert.equal(count(), 1);
  assert.deepEqual(plain(f.first), plain(f.second));
  assert.deepEqual(plain(f.first), { openaiKey: 'env-o', geminiKey: 'google', geminiKeys: ['gemini','google'], ollamaUrl: 'http://fixture:11434', providerDataScopes: { embeddings: false } });
});
test('stored key takes precedence; trimming and dedup preserve original pool order', () => {
  const f = fixture({ openaiKey: 'stored-o', geminiKey: 'stored-g' }, { OPENAI_API_KEY: 'env-o', GEMINI_API_KEY: ' stored-g ', GEMINI_API_KEY_2: 'extra', GEMINI_API_KEY_3: 'extra', GEMINI_API_KEY_6: 'six' }, undefined);
  assert.deepEqual(plain(f.first), plain(f.second));
  assert.equal(f.first.openaiKey, 'stored-o');
  assert.deepEqual(plain(f.first.geminiKeys), ['stored-g','extra','six']);
});
test('keyless boot and duplicate calls after initialization remain idempotent', async () => {
  const f = fixture({}, {}, undefined);
  const { p, release, count } = pipeline(f);
  const a = p.initialize(f.first); release(); await a;
  await p.initialize(f.second);
  assert.equal(count(), 1);
  assert.deepEqual(plain(f.first), plain(f.second));
});
test('actual key removal, pool shrink, or scope changes still reinitialize; explicit settings policy retained', async () => {
  const f = fixture({ openaiKey: 'stored-o', geminiKey: 'stored-g' }, { GEMINI_API_KEY_2: 'extra' }, { embeddings: true });
  const { p, release, count } = pipeline(f);
  const a = p.initialize(f.first); release(); await a;
  await p.initialize({ ...f.first, geminiKeys: ['stored-g'] });
  await p.initialize({ ...f.first, openaiKey: undefined, geminiKey: undefined, geminiKeys: [], explicitKeyManagement: true });
  await p.initialize({ ...f.first, openaiKey: undefined, geminiKey: undefined, geminiKeys: [], explicitKeyManagement: true, providerDataScopes: { embeddings: false } });
  assert.equal(count(), 4);
  const ipc = read('../../ipcHandlers.ts');
  assert.match(ipc, /explicitKeyManagement:\s*true/);
});
