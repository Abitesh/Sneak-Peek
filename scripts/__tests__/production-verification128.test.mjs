import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runStages, stages } from '../verify-production.mjs';
function fixture(t) { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sneak-verify-test-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return { root, output: path.join(root, 'logs') }; }
const command = (name, code) => ({ name, file: process.execPath, args: ['-e', code] });
test('acceptance order serializes renderer and Electron before native tests', () => {
  assert.deepEqual(stages, ['build','build:electron','typecheck:electron','test:intelligence','test','test:projects-practice','test:lib','test:scripts']);
});
test('failure is recorded and blocks later stages; lock releases for a subsequent run', async t => {
  const f = fixture(t);
  const result = await runStages({ ...f, commands: [command('fail', 'process.exit(7)'), command('must-not-run', 'process.exit(0)')] });
  assert.equal(result.success, false); assert.equal(result.results.length, 1); assert.equal(result.results[0].code, 7);
  assert.equal(fs.existsSync(path.join(f.output, 'must-not-run.log')), false);
  const retry = await runStages({ ...f, commands: [command('retry', "if(!process.env.NATIVELY_TEST_USERDATA.includes('test-profile-')) process.exit(9)")] });
  assert.equal(retry.success, true);
});
test('a concurrent verification cannot mutate the same build output', async t => {
  const f = fixture(t);
  const first = runStages({ ...f, commands: [command('busy', 'setTimeout(()=>{},200)')] });
  await assert.rejects(runStages({ ...f, commands: [] }), /already reserved/);
  assert.equal((await first).success, true);
});
