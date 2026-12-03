import path from 'node:path';
import { createReadStream, existsSync, lstatSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import manifest from '../../scripts/local-ai/model-manifest.json';

export interface MlxRuntimePaths {
  python: string;
  model: string;
  script: string;
  adapter?: string;
  packaged: boolean;
}

export function resolveMlxRuntime(appRoot: string, packaged?: { profile: string; resources: string }): MlxRuntimePaths {
  if (packaged) {
    const root = path.join(packaged.profile, 'local-ai', 'v1');
    const file = path.join(root, 'runtime.json');
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > 4096 || stat.mode & 0o077) throw new Error('Invalid private MLX configuration');
    const config = JSON.parse(readFileSync(file, 'utf8'));
    if (config?.version !== 1 || typeof config.venv !== 'string' || !path.isAbsolute(config.venv) ||
        !existsSync(path.join(config.venv, 'pyvenv.cfg'))) throw new Error('Configured MLX environment is unavailable');
    return {
      python: path.join(config.venv, 'bin', 'python'), model: path.join(root, 'model'),
      script: path.join(packaged.resources, 'local-ai', 'serve.py'), packaged: true,
    };
  }
  return {
    python: path.join(appRoot, '.local-ai-venv', 'bin', 'python'),
    model: path.join(appRoot, '.local-ai', 'base'),
    script: path.join(appRoot, 'scripts', 'local-ai', 'serve.py'),
    adapter: path.join(appRoot, '.local-ai', 'adapter'),
    packaged: false,
  };
}

export async function verifyInstalledModel(model: string, signal: AbortSignal) {
  for (const [name, expected] of Object.entries(manifest.files)) {
    signal.throwIfAborted();
    const asset = path.join(model, name);
    const stat = lstatSync(asset);
    if (!stat.isFile() || stat.size !== expected.bytes) throw new Error('Missing or damaged verified MLX assets');
    const hash = createHash('sha256');
    for await (const bytes of createReadStream(asset, { signal })) hash.update(bytes);
    if (hash.digest('hex') !== expected.sha256) throw new Error('MLX asset integrity check failed');
  }
}
