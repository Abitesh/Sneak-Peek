import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SneakPeekIntelligenceEngine} from '../../../../dist-electron/electron/intelligence/engine/SneakPeekIntelligenceEngine.js';
import {RetrievalCoordinator} from '../../../../dist-electron/electron/intelligence/engine/RetrievalCoordinator.js';
import {buildPublicResearchRequest, createPublicResearchCapability,hasPublicResearchGrant} from '../../../../dist-electron/electron/intelligence/engine/PublicResearchRequest.js';
const query='Acme Redis';
function fixture(status='ok') {
 let calls=0,privateCalls=0;
 const provider={searchResearch:async(q)=>{calls++;assert.equal(q,query);return {status,cached:false,sources:status==='ok'?[{id:'web:fixture',title:'Acme [unsafe](https://evil.test)',url:'https://example.test/acme',text:'Acme uses Redis. ![bad](https://evil.test/image)',score:0.9,fetchedAt:'2026-11-30T01:00:00.000Z'}]:[]}}};
 const engine=new SneakPeekIntelligenceEngine({generationPort:{async *stream(){throw Error('Unexpected generation')}},retrievalCoordinator:new RetrievalCoordinator({capabilities:[createPublicResearchCapability(()=>provider),{source:'project_knowledge',retrieve:async()=>{privateCalls++;return {items:[]}}}]})});
 return {engine,counts:()=>[calls,privateCalls]};
}
const request=()=>buildPublicResearchRequest('research-test','isolated',query,new AbortController().signal);
async function run(engine,req){const run=engine.prepareAndStream(req);let text='';for await(const part of run.stream)text+=part;return {text,result:await run.result};}
test('confirmed request uses canonical evidence and direct cited digest without generation port',async()=>{
 const f=fixture();const r=await run(f.engine,request());assert.deepEqual(f.counts(),[1,0]);assert.ok(r.result.finalAnswer?.completed,JSON.stringify(r.result.diagnostics));assert.match(r.text,/Public research excerpts/);assert.match(r.text,/https:\/\/example.test\/acme/);assert.doesNotMatch(r.text,/https:\/\/evil.test/);assert.equal(r.result.evidencePack.items[0].canonicalSource,'web_research');
});
test('ordinary question does not request research even with registered capability',async()=>{
 const f=fixture();const r=request();delete r.publicResearchQuery;r.userMessage='What is a mutex?';r.manualQuestion=r.userMessage;r.currentTurn.content=r.userMessage;r.contextPermissions.generalKnowledge=true;const result=await f.engine.handle(r);assert.deepEqual(f.counts(),[0,0]);assert.ok(!result.contextPlan.requiredSources.includes('web_research'));
});
test('forged grant containing private permissions is not admitted',async()=>{
 const f=fixture();const r=request();r.contextPermissions.project=true;assert.equal(hasPublicResearchGrant(r),false);await f.engine.handle(r);assert.deepEqual(f.counts(),[0,0]);
});
test('missing results do not generate speculative research',async()=>{
 const f=fixture('quota');const r=await run(f.engine,request());assert.deepEqual(f.counts(),[1,0]);assert.match(r.text,/quota is exhausted/);assert.equal(r.result.evidencePack.items.length,0);
});
test('pre-cancelled research makes no outbound call',async()=>{
 const f=fixture();const c=new AbortController();c.abort();await run(f.engine,buildPublicResearchRequest('stopped','isolated',query,c.signal));assert.deepEqual(f.counts(),[0,0]);
});
