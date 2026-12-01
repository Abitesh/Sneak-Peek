#!/usr/bin/env node
// One serial acceptance run, with isolated user data and durable per-stage logs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const stages = ['build', 'build:electron', 'typecheck:electron', 'test:intelligence', 'test', 'test:projects-practice', 'test:lib', 'test:scripts'];
export async function runStages({ root, output, commands, env = process.env }) {
  const lock = path.join(os.tmpdir(), `sneak-verify-${createHash('sha256').update(fs.realpathSync(root)).digest('hex').slice(0,16)}.lock`);
  try { fs.mkdirSync(lock); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Verification already reserved: ${lock}. Check its owner PID before removing a stale reservation.`);
  }
  fs.writeFileSync(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, root }));
  let child;
  let stopped = false;
  const cancel = () => { stopped = true; child?.kill('SIGTERM'); };
  process.on('SIGINT', cancel); process.on('SIGTERM', cancel);
  const results = [];
  try {
    fs.mkdirSync(output, { recursive: true });
    const userData = fs.mkdtempSync(path.join(output, 'test-profile-'));
    for (const { name, file, args } of commands) {
      if (stopped) break;
      console.log(`[verify-production] ${name}`);
      const started = Date.now();
      const log = path.join(output, `${name.replace(/[^\w-]/g, '-')}.log`);
      const fd = fs.openSync(log, 'w', 0o600);
      let status;
      try {
        status = await new Promise((resolve, reject) => {
          child = spawn(file, args, { cwd: root, env: { ...env, CI: 'true', NATIVELY_TEST_USERDATA: userData }, stdio: ['ignore', fd, fd] });
          child.once('error', reject);
          child.once('close', (code, signal) => resolve({ code, signal }));
        });
      } finally { fs.closeSync(fd); child = undefined; }
      results.push({ name, ...status, durationMs: Date.now() - started, log });
      fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
      if (status.code !== 0 || stopped) break;
    }
    return { success: !stopped && results.length === commands.length && results.every(r => r.code === 0), results };
  } finally {
    process.off('SIGINT', cancel); process.off('SIGTERM', cancel);
    fs.rmSync(lock, { recursive: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const output = path.resolve(process.argv[2] || path.join(os.tmpdir(), `sneak-production-${Date.now()}`));
  const npm = process.env.npm_execpath;
  if (!npm) { console.error('Use npm run verify:production -- <evidence-directory>'); process.exitCode = 1; }
  else {
    try {
      console.log(`[verify-production] Evidence: ${output}. Keep other builds and explicit clean commands stopped.`);
      const result = await runStages({ root, output, commands: stages.map(name => ({ name, file: process.execPath, args: [npm, 'run', name] })) });
      process.exitCode = result.success ? 0 : 1;
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
