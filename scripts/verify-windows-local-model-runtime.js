// Keep native load verification independent of Windows file provisioning.
// Each model loads in a fresh process, with no remote lookup or fallback.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { MODELS, windowsAssetProblems } = require('./windows-model-provisioning');
const { MODELS_DIR } = require('./download-models');

async function loadLocalModel(model, { pipeline, env }, root = MODELS_DIR) {
    env.allowLocalModels = true;
    env.allowRemoteModels = false;
    env.localModelPath = root + path.sep;
    env.useFSCache = false;
    const pipe = await pipeline(model.task, model.id, { dtype: 'q8', local_files_only: true });
    await pipe.dispose();
}

function verifyRuntime({ spawn = spawnSync, log = console } = {}) {
    const failures = [];
    for (const model of MODELS) {
        const result = spawn(process.execPath, [__filename, '--worker', model.id], {
            stdio: 'inherit', timeout: 120_000, windowsHide: true,
        });
        if (result.status !== 0 || result.signal || result.error) {
            failures.push(model.id);
            log.error(`[model-runtime] ${model.id} failed (status=${result.status}, signal=${result.signal}, error=${result.error?.code || 'none'})`);
        }
    }
    return failures;
}

async function main() {
    if (process.argv[2] === '--worker') {
        const model = MODELS.find(item => item.id === process.argv[3]);
        if (!model) throw new Error('Unknown required model');
        await loadLocalModel(model, await import('@huggingface/transformers'));
        console.log(`[model-runtime] ${model.id} local q8 load/dispose passed`);
        return;
    }
    const problems = windowsAssetProblems(MODELS_DIR);
    if (problems.length) {
        for (const { rel, reason } of problems) console.error(`[model-runtime] ${rel}: ${reason}`);
        process.exitCode = 1;
        return;
    }
    if (verifyRuntime().length) process.exitCode = 1;
}

module.exports = { loadLocalModel, verifyRuntime };
if (require.main === module) main().catch(error => {
    console.error('[model-runtime] native load failed:', error);
    process.exitCode = 1;
});
