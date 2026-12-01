import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import { LocalIntelligenceApi } from '../../../dist-electron/electron/api/LocalIntelligenceApi.js';
const port=async()=>{const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;};
async function fixture(t,generate=async function*(){yield 'Useful answer.';}) {
 let keys=[];const api=new LocalIntelligenceApi({readKeys:()=>keys,saveKeys:x=>keys=x,models:async()=>[{id:'exact-local',name:'Exact'}],generate});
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
