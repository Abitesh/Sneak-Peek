import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const pkg = require('../../package.json');
const rimraf = path.resolve(path.dirname(require.resolve('rimraf/package.json')), require('rimraf/package.json').bin);

test('renderer cleanup preserves running Electron modules and removes stale renderer output', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sneak-build-isolation-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const file of ['dist/obsolete.js', 'dist-electron/electron/IntelligenceEngine.js']) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), 'fixture');
  }
  const cleanup = pkg.scripts.build.split(' && ')[0];
  assert.match(cleanup, /^npm run clean(?::renderer)?$/);
  const script = pkg.scripts[cleanup.replace('npm run ', '')];
  assert.match(script, /^rimraf [\w -]+$/);
  const result = spawnSync(process.execPath, [rimraf, ...script.split(' ').slice(1)], { cwd: root });
  assert.equal(result.status, 0, result.stderr?.toString());
  assert.equal(fs.existsSync(path.join(root, 'dist/obsolete.js')), false);
  assert.equal(fs.readFileSync(path.join(root, 'dist-electron/electron/IntelligenceEngine.js'), 'utf8'), 'fixture');
});
