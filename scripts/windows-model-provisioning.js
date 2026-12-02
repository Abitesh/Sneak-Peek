// Windows installation must not depend on loading an ONNX session to fetch
// unrelated assets. The required q8 bytes are independently provisioned and
// checked; runtime compatibility is verified separately in CI.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

// JSON digests come from the committed model metadata (except the BGE LFS
// pointer, whose expected real digest is already pinned in build-smoke.yml).
// ONNX digests come from the upstream Xenova large-file pointer details.
const MODELS = [
    { id: 'Xenova/all-MiniLM-L6-v2', task: 'feature-extraction', revision: 'main', hashes: [
        '7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7',
        'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
        '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
        'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
    ] },
    { id: 'Xenova/mobilebert-uncased-mnli', task: 'zero-shot-classification', revision: 'fe99b998d5f23bdf292de21462a3dd01d8020487', hashes: [
        '93b1698798a8ff921b49c40d3afa7584342b94b06fde7851d342134eadaf61c7',
        'd241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66',
        'cbba05b96360d6653cf739f5cd890b10a46cc7ea77a5301abb8273ca1859f3d8',
        '1dc36bc1f41b1d1da9e8f28f69f8dc6fa316410b2cde057756ddfb7083a48021',
    ] },
    { id: 'Xenova/bge-reranker-base', task: 'text-classification', revision: 'cbd4c47f870c4bb77534e06b8853de9c6e958b82', hashes: [
        'b6575b9d5be20d6747417c8e20c5a0db1636356e0b6d422d7244c628423c4d4c',
        '48564c5c7d3fa64d85d95e65414a542385f88b0f128fd8d4163fd7a57f2be05c',
        'a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b',
        'dd98f3e67837d23210a6b7550c08cced4f61845b940ac45be3565840a10f3244',
    ] },
];
const FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'];
const WINDOWS_ASSETS = MODELS.flatMap(model => FILES.map((file, i) => ({
    rel: `${model.id}/${file}`,
    url: `https://huggingface.co/${model.id}/resolve/${model.revision}/${file}`,
    sha256: model.hashes[i],
    maxBytes: file.endsWith('.onnx') ? 400 * 1024 * 1024 : 20 * 1024 * 1024,
})));

function assetError(message) {
    const error = new Error(message);
    error.code = message;
    return error;
}

function assetProblem(file, asset) {
    let fd;
    try {
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || !stat.size || stat.size > asset.maxBytes) return 'not a valid regular file or size';
        if (asset.bytes !== undefined && stat.size !== asset.bytes) return 'size mismatch';
        fd = fs.openSync(file, 'r');
        const buffer = Buffer.allocUnsafe(1024 * 1024);
        const hash = crypto.createHash('sha256');
        let count;
        while ((count = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, count));
        if (hash.digest('hex') !== asset.sha256) return 'SHA-256 mismatch';
        if (asset.rel.endsWith('.json')) {
            const value = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (!value || typeof value !== 'object' || Array.isArray(value)) return 'invalid JSON object';
        }
        return null;
    } catch (error) {
        return error.code === 'ENOENT' ? 'missing' : `unreadable or invalid (${error.code || error.name})`;
    } finally {
        if (fd !== undefined) fs.closeSync(fd);
    }
}

function windowsAssetProblems(root, assets = WINDOWS_ASSETS) {
    return assets.flatMap(asset => {
        const reason = assetProblem(path.join(root, asset.rel), asset);
        return reason ? [{ rel: asset.rel, reason }] : [];
    });
}

// Follow a bounded number of HTTPS-only redirects. Never include URL query
// strings (signed CDN URLs) in logs or send credentials with the requests.
async function fetchAsset(url, signal, fetchImpl) {
    for (let redirects = 0; redirects <= 5; redirects++) {
        if (new URL(url).protocol !== 'https:') throw assetError('non-HTTPS model URL');
        const response = await fetchImpl(url, { signal, redirect: 'manual', credentials: 'omit' });
        if ([301, 302, 303, 307, 308].includes(response.status)) {
            const location = response.headers.get('location');
            await response.body?.cancel();
            if (!location || redirects === 5) throw assetError('model redirect limit or missing location');
            url = new URL(location, url).toString();
            continue;
        }
        if (response.status !== 200 || !response.body) {
            await response.body?.cancel();
            throw assetError(`model HTTP ${response.status}`);
        }
        return response;
    }
    throw assetError('model redirect limit');
}

async function downloadAsset(root, asset, { fetchImpl = fetch, timeoutMs = 300_000 } = {}) {
    const dest = path.join(root, asset.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.${crypto.randomUUID()}.part`;
    const signal = AbortSignal.timeout(timeoutMs);
    try {
        const response = await fetchAsset(asset.url, signal, fetchImpl);
        let bytes = 0;
        const limit = new Transform({ transform(chunk, _, callback) {
            bytes += chunk.length;
            callback(bytes > asset.maxBytes ? assetError('model size limit exceeded') : null, chunk);
        } });
        await pipeline(Readable.fromWeb(response.body), limit, fs.createWriteStream(tmp, { flags: 'wx' }), { signal });
        const reason = assetProblem(tmp, asset);
        if (reason) throw assetError(reason);
        fs.renameSync(tmp, dest);
    } finally {
        fs.rmSync(tmp, { force: true });
    }
}

// Each asset is independently attempted, so a failed MobileBERT file cannot
// prevent attempting BGE. No ORT imports, model execution or private inputs.
async function provisionWindowsAssets(root, {
    assets = WINDOWS_ASSETS, fetchImpl = fetch, attempts = 2,
    timeoutMs = 300_000, totalMs = 900_000, log = console,
} = {}) {
    const deadline = Date.now() + totalMs;
    const failures = [];
    for (const asset of assets) {
        let reason = assetProblem(path.join(root, asset.rel), asset);
        if (!reason) continue;
        for (let attempt = 1; attempt <= attempts && Date.now() < deadline; attempt++) {
            try {
                await downloadAsset(root, asset, { fetchImpl, timeoutMs: Math.max(1, Math.min(timeoutMs, deadline - Date.now())) });
                reason = assetProblem(path.join(root, asset.rel), asset);
                if (!reason) { log.log(`[download-models] verified ${asset.rel}`); break; }
            } catch (error) {
                // Do not print upstream response bodies or signed URLs.
                reason = error.code || error.name;
                log.warn(`[download-models] ${asset.rel} attempt ${attempt} failed (${reason})`);
            }
        }
        if (reason) failures.push({ rel: asset.rel, reason });
    }
    return failures;
}

module.exports = { MODELS, WINDOWS_ASSETS, windowsAssetProblems, downloadAsset, provisionWindowsAssets };
