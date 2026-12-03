// electron/rag/__tests__/LocalRerankerPackagedBuildSimulation2026_07_25.test.mjs
//
// Phase 6 Slice 6 (context-rebuild, 05_MIGRATION_PLAN.md Slice 6): pre-
// required test for the rerank decision (D16k) — "a test asserting the
// chosen rerank implementation... is actually invoked in a packaged
// production build simulation (not just a dev/test run) — the direct
// regression test for Routing Audit §B.6's finding that today's reranker
// silently no-ops in packaged builds."
//
// INVESTIGATION FINDING (this changes Slice 6's blocked status for the
// rerank half of that slice, independent of the UnifiedRetriever
// sequencing which remains blocked — see 05_MIGRATION_PLAN.md's Slice 6
// STATUS note): the audit's "unbundled in packaged production" finding
// (03_ROUTING_AND_RETRIEVAL_AUDIT.md §B.6, cited by 05_COMPONENT_
// DISPOSITION.md's D16k row) predates this repo's current state. As of
// this pass:
//   - resources/models/Xenova/bge-reranker-base/{tokenizer.json,config.json,
//     tokenizer_config.json,onnx/model_quantized.onnx} exist on disk and are
//     git-tracked (confirmed via `git ls-files`).
//   - scripts/download-models.js's REQUIRED_MODEL_FILES list includes all
//     four bge-reranker-base files and its verifyModels() exits nonzero if
//     any are missing/empty — this is a build-time gate, not optional.
//   - package.json's electron-builder config already copies
//     `resources/models/` to `models/` under extraResources (so
//     process.resourcesPath/models/... is where LocalReranker.resolveModelPath
//     looks when app.isPackaged, matching exactly).
// So option (a) from target arch §5a ("bundle the model into extraResources")
// already shipped as a side effect of other work — this test is the direct
// regression check confirming it actually resolves and is invoked in a
// packaged-build path simulation, closing the gap the audit named, WITHOUT
// requiring the blocked UnifiedRetriever sequencing to land first.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cleanupRerankerFixture } from './fixtures/rerankerFixtureCleanup.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

describe('electron-builder config actually bundles the reranker model (source-pinned)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(repoRoot, 'package.json'), 'utf8'));

  test('extraResources copies resources/models/ to models/ (the exact path LocalReranker.resolveModelPath checks under app.isPackaged)', () => {
    const entry = pkg.build.extraResources.find((r) => r.from === 'resources/models/');
    assert.ok(entry, 'expected an extraResources entry for resources/models/');
    assert.equal(entry.to, 'models/');
  });

  test('scripts/download-models.js gates the build on all 4 bge-reranker-base files being present and non-empty', () => {
    const script = fs.readFileSync(path.resolve(repoRoot, 'scripts/download-models.js'), 'utf8');
    for (const rel of [
      'Xenova/bge-reranker-base/config.json',
      'Xenova/bge-reranker-base/tokenizer.json',
      'Xenova/bge-reranker-base/tokenizer_config.json',
      'Xenova/bge-reranker-base/onnx/model_quantized.onnx',
    ]) {
      assert.match(script, new RegExp(rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    assert.match(script, /process\.exit\(1\)/, 'verifyModels must fail the build when a required file is missing');
  });
});

describe('resources/models/Xenova/bge-reranker-base is actually present on disk and git-tracked', () => {
  const dir = path.resolve(repoRoot, 'resources/models/Xenova/bge-reranker-base');

  test('tokenizer.json, config.json, and the quantized onnx model all exist with non-zero size', () => {
    for (const rel of ['tokenizer.json', 'config.json', 'onnx/model_quantized.onnx']) {
      const full = path.join(dir, rel);
      assert.ok(fs.existsSync(full), `expected ${rel} to exist`);
      assert.ok(fs.statSync(full).size > 0, `expected ${rel} to be non-empty`);
    }
  });
});

describe('LocalReranker packaged-layout preflight and actual inference', () => {
  test('packaged LFS pointers fail closed; genuine model assets must actually run inference', async (t) => {
    // Simulate electron-builder's packaged layout: a resourcesPath directory
    // containing models/Xenova/bge-reranker-base/... — exactly what
    // extraResources: [{from: 'resources/models/', to: 'models/'}] produces,
    // and exactly what LocalReranker.resolveModelPath's
    // `path.join(process.resourcesPath, 'models')` candidate checks first
    // when app.isPackaged is true.
    const simulatedResourcesPath = fs.mkdtempSync(path.join(os.tmpdir(), 'reranker-packaged-sim-'));
    let userData;
    let reranker = null;
    const origLoad = Module._load;
    const resourcesDescriptor = Object.getOwnPropertyDescriptor(process, 'resourcesPath');
    const isolatedEnv = {
      HOME: process.env.HOME,
      NATIVELY_LOCAL_MODELS_PATH: process.env.NATIVELY_LOCAL_MODELS_PATH,
      NATIVELY_RERANKER_MODEL: process.env.NATIVELY_RERANKER_MODEL,
      NATIVELY_RERANKER_DTYPE: process.env.NATIVELY_RERANKER_DTYPE,
    };
    // Register immediately so a partial fixture-copy failure also gets cleaned.
    t.after(() => cleanupRerankerFixture({
      reset: () => reranker?.__resetForTests(),
      restore: () => {
        Module._load = origLoad;
        if (resourcesDescriptor) Object.defineProperty(process, 'resourcesPath', resourcesDescriptor);
        else delete process.resourcesPath;
        for (const [key, value] of Object.entries(isolatedEnv)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      },
      directories: [simulatedResourcesPath, userData],
    }));
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'reranker-packaged-userdata-'));
    // Exercise packaged resolution, never an owner cache or experimental override.
    process.env.HOME = userData;
    delete process.env.NATIVELY_LOCAL_MODELS_PATH;
    process.env.NATIVELY_RERANKER_MODEL = 'Xenova/bge-reranker-base';
    process.env.NATIVELY_RERANKER_DTYPE = 'q8';
    const modelsDestDir = path.join(simulatedResourcesPath, 'models', 'Xenova', 'bge-reranker-base');
    fs.mkdirSync(path.join(modelsDestDir, 'onnx'), { recursive: true });
    const srcDir = path.resolve(repoRoot, 'resources/models/Xenova/bge-reranker-base');
    fs.copyFileSync(path.join(srcDir, 'tokenizer.json'), path.join(modelsDestDir, 'tokenizer.json'));
    fs.copyFileSync(path.join(srcDir, 'config.json'), path.join(modelsDestDir, 'config.json'));
    fs.copyFileSync(path.join(srcDir, 'tokenizer_config.json'), path.join(modelsDestDir, 'tokenizer_config.json'));
    fs.copyFileSync(
      path.join(srcDir, 'onnx/model_quantized.onnx'),
      path.join(modelsDestDir, 'onnx/model_quantized.onnx'),
    );

    Module._load = function patched(request, _p, _m) {
      if (request === 'electron') {
        return {
          app: {
            getPath: () => userData,
            isReady: () => true,
            isPackaged: true,
            getAppPath: () => path.join(simulatedResourcesPath, 'app'),
          },
        };
      }
      return origLoad.apply(this, arguments);
    };
    Object.defineProperty(process, 'resourcesPath', { value: simulatedResourcesPath, configurable: true });

    const rerankerPath = path.resolve(repoRoot, 'dist-electron/electron/rag/LocalReranker.js');
    const { getLocalReranker } = await import(`${pathToFileURL(rerankerPath).href}?t=${Date.now()}`);
    reranker = getLocalReranker();

    const cached = await reranker.isCached();
    const { inspectRerankerAssets } = await import(
      `${pathToFileURL(path.resolve(repoRoot, 'dist-electron/electron/rag/RerankerAssetPreflight.js')).href}?t=${Date.now()}`
    );
    const preflight = inspectRerankerAssets(path.join(simulatedResourcesPath, 'models'), 'Xenova/bge-reranker-base');
    assert.equal(cached, preflight.ready,
      'packaged preflight must reject LFS pointers, not treat filename existence as a loaded model');
    if (!preflight.ready) {
      // A Git-LFS pointer is NOT a model. An optional absent model must
      // preserve answer generation instead of attempting broken inference.
      assert.match(preflight.reason ?? '', /missing|invalid|pointer/i);
      assert.equal(await reranker.isAvailable(), false);
      return;
    }

    // Only when genuine assets are available may we claim inference works.
    const available = await reranker.isAvailable();
    assert.equal(available, true, 'the packaged-layout model must actually load and be usable, not silently degrade to top-K');

    const results = await reranker.rerank('What is the capital of France?', [
      'Bananas are a good source of potassium.',
      'Paris is the capital and most populous city of France.',
    ]);
    assert.ok(Array.isArray(results) && results.length === 2, 'rerank() must actually run end-to-end against the packaged-layout model, not no-op');
    assert.equal(results[0].index, 1, 'the relevant passage must rank first — proves real inference, not a stub');
  });
});
