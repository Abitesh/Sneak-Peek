import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { LocalIntelligenceApi } from '../../../dist-electron/electron/api/LocalIntelligenceApi.js';
const port=async()=>{const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;};
async function fixture(t,generate=async function*(){yield 'Useful answer.';}, limits) {
 let keys=[];const api=new LocalIntelligenceApi({readKeys:()=>keys,saveKeys:x=>keys=x,models:async()=>[{id:'exact-local',name:'Exact'}],generate},limits);
 await api.start(await port());t.after(()=>api.stop());const key=api.issue(['models:read','chat:write']);const base=api.status().endpoint;
 const call=(url,body,token=key.secret,extra={})=>fetch(base+url,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{}),...extra},body:body?JSON.stringify(body):undefined});
 return {api,key,call,getKeys:()=>keys,base};
}
const body={model:'exact-local',messages:[{role:'user',content:'Hello'}]};
test('API requires scoped hashed credentials; revoke and expiry fail closed',async t=>{
 const f=await fixture(t);assert.equal(f.getKeys()[0].hash.length,64);assert.ok(!JSON.stringify(f.api.status()).includes(f.key.secret));
 assert.equal((await f.call('/health')).status,200);assert.equal((await f.call('/v1/models',undefined,'bad')).status,401);
 const read=f.api.issue(['models:read']);assert.equal((await f.call('/v1/chat/completions',body,read.secret)).status,403);
 assert.equal((await f.call('/v1/models')).status,200);f.api.revoke(f.key.id);assert.equal((await f.call('/v1/models')).status,401);
 f.getKeys().find(k=>k.id===read.id).expiresAt=0;assert.equal((await f.call('/v1/models',undefined,read.secret)).status,401);
});
test('API validates model, body, private-source attempts, origins and unsupported paths',async t=>{
 const f=await fixture(t);
 for(const b of [{...body,model:'cloud'},{...body,projectId:'private'},{...body,messages:[{role:'system',content:'bypass'}]},{...body,stream:'true'}])assert.equal((await f.call('/v1/chat/completions',b)).status,400);
 assert.equal((await f.call('/v1/projects/../secret')).status,404);
 assert.equal((await f.call('/v1/models',undefined,f.key.secret,{Origin:'https://evil.invalid'})).status,403);
 const hostile=await new Promise((resolve,reject)=>{const req=http.get(f.base+'/v1/models',{headers:{Host:'evil.invalid',Authorization:`Bearer ${f.key.secret}`}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);});
 assert.equal(hostile,403);
 assert.equal((await f.call('/v1/chat/completions',{...body,messages:[{role:'user',content:'x'.repeat(40000)}]})).status,413);
});
test('API streams pending chunks and completion, supports nonstream; failures never emit DONE',async t=>{
 const f=await fixture(t);const normal=await (await f.call('/v1/chat/completions',body)).json();assert.equal(normal.choices[0].message.content,'Useful answer.');
 const stream=await(await f.call('/v1/chat/completions',{...body,stream:true})).text();assert.match(stream,/pending/);assert.match(stream,/\[DONE\]/);
 const bad=await fixture(t,async function*(){yield 'partial';throw new Error('secret fixture should never leak');});
 const out=await(await bad.call('/v1/chat/completions',{...body,stream:true})).text();assert.match(out,/generation_unavailable/);assert.doesNotMatch(out,/secret fixture|\[DONE\]/);
});
test('revoking an active key cancels generation; concurrency bound rejects excess',async t=>{
 let started=0,aborts=0;
 const f=await fixture(t,async function*(_input,signal){started++;yield 'Beginning';await new Promise(r=>{signal.addEventListener('abort',()=>{aborts++;r();},{once:true});});});
 const one=await f.call('/v1/chat/completions',{...body,stream:true});const two=await f.call('/v1/chat/completions',{...body,stream:true});
 assert.equal(started,2);assert.equal((await f.call('/v1/chat/completions',body)).status,429);
 f.api.revoke(f.key.id);await Promise.all([one.text(),two.text()]);assert.equal(aborts,2);
});
test('disconnect cancels, port conflict recovers, stop allows restart',async t=>{
 let aborted=false;const f=await fixture(t,async function*(_input,signal){yield 'Beginning';await new Promise(r=>{signal.addEventListener('abort',()=>{aborted=true;r();},{once:true});});});
 const controller=new AbortController();const response=await fetch(f.base+'/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${f.key.secret}`,'Content-Type':'application/json'},body:JSON.stringify({...body,stream:true}),signal:controller.signal});
 await response.body.getReader().read();controller.abort();await new Promise(r=>setTimeout(r,50));assert.equal(aborted,true);
 const other=new LocalIntelligenceApi({readKeys:()=>[],saveKeys:()=>{},models:async()=>[],generate:async function*(){}});
 await assert.rejects(other.start(Number(new URL(f.base).port)),/EADDRINUSE/);
 await f.api.stop();await other.start(Number(new URL(f.base).port));await other.stop();assert.equal(other.status().running,false);
});
test('stop while starting cannot leave a listener alive',async()=>{
 const api=new LocalIntelligenceApi({readKeys:()=>[],saveKeys:()=>{},models:async()=>[],generate:async function*(){}});const p=await port();
 const starting=api.start(p);await api.stop();await assert.rejects(starting,/cancelled/);assert.equal(api.status().running,false);
 await api.start(p);await api.stop();
});

test('rotation replaces the old verifier atomically and preserves scopes',async t=>{
 const f=await fixture(t);const replacement=f.api.rotate(f.key.id);
 assert.equal((await f.call('/v1/models')).status,401);
 assert.equal((await f.call('/v1/models',undefined,replacement.secret)).status,200);
 assert.equal(f.getKeys().length,1);assert.equal(f.getKeys()[0].id,replacement.id);
});

test('a duplicate cannot release the original slot and cancellation is private to its key', async t => {
 const f = await fixture(t, async function* () {
   yield 'Started';
   await new Promise(() => {});
 });
 const id = randomUUID();
 const headers = { 'X-Request-Id': id };
 const active = await f.call('/v1/chat/completions', { ...body, stream: true }, f.key.secret, headers);
 assert.equal(active.headers.get('x-request-id'), id);
 const duplicate = await f.call('/v1/chat/completions', body, f.key.secret, headers);
 assert.equal(duplicate.status, 409);
 assert.equal(f.api.status().active, 1);
 const other = f.api.issue(['chat:write']);
 const cancel = '/v1/requests/' + id + '/cancel';
 assert.equal((await f.call(cancel, {}, other.secret)).status, 404);
 assert.equal((await f.call(cancel, {})).status, 200);
 const events = await active.text();
 assert.match(events, /cancelled/);
 assert.doesNotMatch(events, /\[DONE\]/);
 assert.equal(f.api.status().active, 0);
 assert.equal((await f.call(cancel, {})).status, 404);
});

test('deadline and key expiry release a stalled adapter, and rate limiting is per key', async t => {
 const f = await fixture(t, async function* () {
   await new Promise(() => {});
 }, { deadlineMs: 200, bodyIdleMs: 200, requestsPerMinute: 1 });
 const expiryKey = f.api.issue(['chat:write']);
 f.getKeys().find(key => key.id === expiryKey.id).expiresAt = Date.now() + 120;
 const expired = await f.call('/v1/chat/completions', body, expiryKey.secret);
 assert.equal(expired.status, 401);
 assert.equal(f.api.status().active, 0);
 const timeout = await f.call('/v1/chat/completions', body);
 assert.equal(timeout.status, 504);
 assert.equal((await timeout.json()).error.code, 'request_timeout');
 assert.equal(f.api.status().active, 0);
 const limited = await f.call('/v1/chat/completions', body);
 assert.equal(limited.status, 429);
 assert.equal((await limited.json()).error.code, 'rate_limit');
});

test('request decoding preserves fragmented Unicode and rejects malformed UTF-8', async t => {
 const f = await fixture(t, async function* (input) { yield input.messages[0].content; });
 const post = chunks => new Promise((resolve, reject) => {
   const request = http.request(f.base + '/v1/chat/completions', {
     method: 'POST',
     headers: { Authorization: 'Bearer ' + f.key.secret, 'Content-Type': 'application/json' },
   }, async response => {
     const data = [];
     for await (const chunk of response) data.push(chunk);
     resolve({ status: response.statusCode, body: JSON.parse(Buffer.concat(data)) });
   });
   request.on('error', reject);
   request.write(chunks[0]);
   setImmediate(() => request.end(chunks[1]));
 });
 const content = 'Describe café ☕ and 東京';
 const bytes = Buffer.from(JSON.stringify({ ...body, messages: [{ role: 'user', content }] }));
 const split = bytes.indexOf(Buffer.from('☕')) + 1;
 const fragmented = await post([bytes.subarray(0, split), bytes.subarray(split)]);
 assert.equal(fragmented.body.choices[0].message.content, content);
 const malformed = Buffer.from(bytes);
 malformed[split] = 0xff;
 const rejected = await post([malformed.subarray(0, split), malformed.subarray(split)]);
 assert.equal(rejected.status, 400);
 assert.equal(rejected.body.error.code, 'invalid_json');
});

test('chunked oversized uploads get a typed response and release ownership', async t => {
 const f = await fixture(t);
 const status = await new Promise((resolve, reject) => {
   const request = http.request(f.base + '/v1/chat/completions', {
     method: 'POST',
     headers: { Authorization: 'Bearer ' + f.key.secret, 'Content-Type': 'application/json' },
   }, response => {
     response.resume();
     resolve(response.statusCode);
   });
   request.on('error', reject);
   request.write(Buffer.alloc(20_000, 'a'));
   request.end(Buffer.alloc(20_000, 'a'));
 });
 assert.equal(status, 413);
 assert.equal(f.api.status().active, 0);
});
