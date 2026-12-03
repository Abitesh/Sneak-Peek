import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApiRequest, canonicalApiPorts } from '../../../dist-electron/electron/api/CanonicalApi.js';
const helper={getCurrentModelId:()=> 'exact',isUsingOllama:()=>true,getOllamaBaseUrl:()=> 'http://127.0.0.1:11434',getSneakPeekGenerationRouteOptions:()=>({preferredProvider:'ollama',models:{ollama:'exact'}})};
test('canonical API owns unique conversation, denies every private source and fallback',()=>{
 const request=buildApiRequest(helper,{model:'exact',messages:[{role:'assistant',content:'Previously claimed fact'},{role:'user',content:'Follow up'}]},new AbortController().signal,'request');
 assert.deepEqual(request.contextPermissions,{conversation:true,transcript:false,screen:false,mode:false,project:false,profile:false,files:false,memory:false,generalKnowledge:true});
 assert.equal(request.providerPreferences.allowFallback,false);assert.deepEqual(request.providerRoute.allowedProviders,['ollama']);
 assert.equal(request.providerRoute.maxAttempts,1);assert.deepEqual(request.answerContext.personalSourceIds,[]);assert.equal(request.answerContext.allowPreparedMemory,false);
 assert.equal(request.recentConversation[0].role,'assistant');assert.equal(request.sessionId,'api:request');
});
test('API discovery excludes remote Ollama and cloud, never substitutes model',async(t)=>{
 const old=globalThis.fetch;globalThis.fetch=async()=>({ok:true,json:async()=>({models:[{name:'exact'}]})});t.after(()=>{globalThis.fetch=old;});
 const local={status:()=>({running:false})};
 assert.deepEqual(await canonicalApiPorts(()=>helper,local).models(),[{id:'exact',name:'exact',capabilities:['chat','streaming','cancellation']}]);
 assert.deepEqual(await canonicalApiPorts(()=>({...helper,getOllamaBaseUrl:()=> 'https://remote.invalid'}),local).models(),[]);
 assert.deepEqual(await canonicalApiPorts(()=>({...helper,isUsingOllama:()=>false}),local).models(),[]);
 await assert.rejects(async()=>{for await(const _ of canonicalApiPorts(()=>helper,local).generate({model:'wrong',messages:[]},new AbortController().signal,'r')){}},/Exact selected/);
});
