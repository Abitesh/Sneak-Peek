import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPracticeActionController } from '../practiceActionState.ts';

function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function harness(){const states=[];return {states,controller:createPracticeActionController(s=>states.push(s))};}

test('pending is immediate; two clicks cannot start duplicate work; success follows acknowledgement',async()=>{
 const {states,controller}=harness();const ack=deferred();let calls=0;
 const first=controller.run('save',async()=>{calls++;await ack.promise;return 'Answer saved.';});
 const second=controller.run('save',async()=>{calls++;return 'Duplicate';});
 await second;assert.equal(calls,1);assert.deepEqual(states,[{pending:'save',stopping:false,notice:null}]);
 ack.resolve();await first;assert.deepEqual(states.at(-1),{pending:null,stopping:false,notice:{id:1,kind:'success',message:'Answer saved.'}});
});
test('rejection releases the lock and never exposes raw provider or request secrets',async()=>{
 const {states,controller}=harness();await controller.run('feedback',async()=>{throw new Error('secret_token private draft');});
 assert.equal(states.at(-1).notice.kind,'error');assert.match(states.at(-1).notice.message,/provider settings/);assert.doesNotMatch(JSON.stringify(states),/secret_token|private draft/);
 await controller.run('save',async()=> 'Answer saved.');assert.equal(states.at(-1).notice.kind,'success');assert.equal(states.at(-1).notice.id,2);
});
test('STOP during save prevents generation, owns pending until settle, and cannot publish success',async()=>{
 const {states,controller}=harness();const ack=deferred();let generations=0,stops=0;
 const pending=controller.run('feedback',async current=>{await ack.promise;if(current())generations++;return 'Feedback saved.';});
 controller.stopFeedback(()=>stops++);controller.stopFeedback(()=>stops++);
 assert.equal(stops,1);assert.equal(states.at(-1).stopping,true);
 await controller.run('save',async()=>{throw Error('must not start');});
 ack.resolve();await pending;assert.equal(generations,0);assert.equal(states.at(-1).notice.kind,'neutral');assert.match(states.at(-1).notice.message,/already saved/);
});
test('late success and late failure following STOP do not turn into success notifications',async()=>{
 for(const rejected of [false,true]){const {states,controller}=harness();const ack=deferred();const pending=controller.run('feedback',async()=>{await ack.promise;return 'Feedback saved.';});controller.stopFeedback(()=>{});rejected?ack.reject(new Error('Cancelled')):ack.resolve();await pending;assert.equal(states.at(-1).notice.kind,'neutral');}
});
test('failed cancellation dispatch has a truthful error acknowledgement',async()=>{
 const {states,controller}=harness();const ack=deferred();const pending=controller.run('feedback',async()=>{await ack.promise;return 'Feedback saved.';});controller.stopFeedback(()=>{throw Error('IPC unavailable');});ack.resolve();await pending;assert.equal(states.at(-1).notice.kind,'error');assert.match(states.at(-1).notice.message,/could not be sent/);
});
test('unmount invalidation suppresses a late result without releasing a new action',async()=>{
 const {states,controller}=harness();const old=deferred(),fresh=deferred();let oldCurrent;
 const first=controller.run('save',async current=>{await old.promise;oldCurrent=current();return 'Old save';});controller.invalidate();
 const second=controller.run('progress',async()=>{await fresh.promise;return 'Progress ready';});old.resolve();await first;assert.equal(oldCurrent,false);assert.equal(states.at(-1).pending,'progress');fresh.resolve();await second;assert.equal(states.at(-1).notice.message,'Progress ready');
});
test('STOP does not cancel unrelated operations',async()=>{
 const {states,controller}=harness();const ack=deferred();let stops=0;const p=controller.run('save',async()=>{await ack.promise;return 'Answer saved.';});controller.stopFeedback(()=>stops++);assert.equal(stops,0);ack.resolve();await p;assert.equal(states.at(-1).notice.kind,'success');
});
test('practice renderer connects press, pending, acknowledgement and guarded actual feedback/save responses',()=>{
 const ui=fs.readFileSync(new URL('../../components/PracticePanel.tsx',import.meta.url),'utf8');
 const css=fs.readFileSync(new URL('../../components/desktop/desktop.css',import.meta.url),'utf8');
 assert.match(ui,/createPracticeActionController\(setAction\)/);assert.match(ui,/saved\.answer!==answer/);assert.match(ui,/saved\?\.answer!==answer\|\|!saved\.feedback\?\.trim\(\)/);
 assert.match(ui,/practiceDelete\(session.id\)\)!==true/);assert.match(ui,/await save\(current\);if\(!current\(\)\)return/);assert.match(ui,/controller\.invalidate\(\)/);
 assert.match(ui,/Toast key=\{action\.notice\.id\}/);assert.match(ui,/label\('save','Save answer','Saving…'\)/);assert.match(ui,/label\('feedback','Request AI feedback'/);
 assert.match(css,/\.sp-practice-action:not\(:disabled\):active/);assert.match(css,/\.sp-practice-action:focus-visible/);assert.match(css,/prefers-reduced-motion: reduce[^}]*\{[^}]*\.sp-practice-action/);
});
test('CI enforces the dedicated Projects & Practice suite on both existing platform legs',()=>{
 const workflow=fs.readFileSync(new URL('../../../.github/workflows/build-smoke.yml',import.meta.url),'utf8');
 const step=workflow.match(/- name: Run Projects and Practice unit tests\n([\s\S]*?)(?=\n\s*(?:#|- name:|api-smoke:))/)?.[1]??'';
 assert.match(step,/run: npm run test:projects-practice/);assert.match(step,/if: \$\{\{ !cancelled\(\) \}\}/);assert.doesNotMatch(step,/continue-on-error|runner\.os/);assert.match(workflow,/- macos-latest\n\s*- windows-latest/);
});
