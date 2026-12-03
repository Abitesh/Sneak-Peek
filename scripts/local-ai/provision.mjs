// Explicit offline import. The selected Python environment must be owner-trusted.
import fs from 'node:fs/promises';
import { createReadStream, constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { isAbsolute, join } from 'node:path';

const manifest = JSON.parse(await fs.readFile(new URL('./model-manifest.json', import.meta.url), 'utf8'));
const [profile, modelSource, venv] = process.argv.slice(2);
if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('MLX requires Apple Silicon macOS');
if (![profile, modelSource, venv].every(path => typeof path === 'string' && isAbsolute(path))) {
  throw new Error('Usage: node scripts/local-ai/provision.mjs ABSOLUTE_PROFILE ABSOLUTE_MODEL_DIR ABSOLUTE_TRUSTED_VENV');
}

const root = join(profile, 'local-ai');
const destination = join(root, 'v1');
const python = join(venv, 'bin', 'python');
await fs.access(python, constants.X_OK);
if (!(await fs.lstat(join(venv, 'pyvenv.cfg'))).isFile()) throw new Error('Expected a trusted Python virtual environment');
await fs.mkdir(root, { recursive: true, mode: 0o700 });
if (!(await fs.lstat(root)).isDirectory()) throw new Error('Expected a private installation directory');
try { await fs.lstat(destination); throw new Error('Version 1 is already installed. Stop the worker and retain or move that installation before retrying.'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const disk = await fs.statfs(root);
const required = Object.values(manifest.files).reduce((sum, file) => sum + file.bytes, 0);
if (disk.bavail * disk.bsize < required + 256 * 1024 ** 2) throw new Error('Insufficient space for the verified model and runtime headroom');
const stage = await fs.mkdtemp(join(root, '.import-'));
try {
  const model = join(stage, 'model');
  await fs.mkdir(model, { mode: 0o700 });
  for (const [name, expected] of Object.entries(manifest.files)) {
    const source = join(modelSource, name);
    const stat = await fs.lstat(source);
    if (!stat.isFile() || stat.size !== expected.bytes) throw new Error('Unexpected model asset size: ' + name);
    const target = join(model, name);
    await fs.copyFile(source, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    const hash = createHash('sha256');
    for await (const bytes of createReadStream(target)) hash.update(bytes);
    if (hash.digest('hex') !== expected.sha256) throw new Error('Model asset integrity check failed: ' + name);
  }
  await fs.writeFile(join(stage, 'runtime.json'), JSON.stringify({ version: 1, venv }), { mode: 0o600, flag: 'wx' });
  await fs.rename(stage, destination);
  console.log('Verified MLX assets imported. Start the model from the app using this profile.');
} finally {
  await fs.rm(stage, { recursive: true, force: true });
}
