import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TavilyPublicResearchProvider as Provider, normalizePublicResearchQuery as normalize, parseExplicitResearchCommand as parse, safeResearchUrl as safe, rankResearchSources as rank, canUsePublicResearchMode as allowed, RESEARCH_TTL_MS} from '../../../dist-electron/electron/services/PublicResearch.js';
const key='tvly-synthetic-test-key';
const query='Acme Redis';
const rows=[{title:'Acme Redis',content:'Acme documents Redis usage.',url:'https://example.test/acme',score:0.9}];
const response=(results=rows)=>new Response(JSON.stringify({results}));
test('explicit public command rejects credentials, private-looking links and oversized queries',()=>{
 assert.equal(parse('Research: Acme Redis'),query); assert.equal(parse('What is Redis?'),null);
 for(const q of ['x'.repeat(361),'password: secret','tvly-abcdefghijk','user@example.com','https://example.test?a=b','line\nbreak']) assert.equal(normalize(q),null);
});
test('only attachment-free default General permits public research',()=>{
 const mode={templateType:'general',sourceContract:{sourceAuthority:'reference_files_primary',origin:'default_new_mode',evidenceRequired:true}};
 assert.equal(allowed(mode),true); for(const extra of [{hasReferenceFiles:true},{isCustom:true},{hasCustomPrompt:true},{templateType:'technical-interview'},{strictDocumentGroundedActive:true},{sourceContract:{sourceAuthority:'reference_files_only'}}]) assert.equal(allowed({...mode,...extra}),false);
});
test('safe citation links exclude credentials, literal IPs and internal names',()=>{
 for(const u of ['http://example.test','https://127.0.0.1','https://[::1]','https://foo.local','https://user@foo.test','https://foo.test:8443','https://foo.test?token=x','javascript:alert(1)']) assert.equal(safe(u),null,u);
 assert.equal(safe('https://example.test/acme?utm_source=x&a=1#frag'),'https://example.test/acme?a=1');
});
test('ranking excludes irrelevant and duplicate hits, preserves conflicting excerpts and unknown dates',()=>{
 const r=rank(query,[...rows,{...rows[0],url:'https://example.test/acme?utm_source=x'},{...rows[0],content:'Acme does not use Redis.',url:'https://other.test/acme'},{title:'Other',content:'Weather forecast',url:'https://weather.test'}]);
 assert.equal(r.length,2);assert.ok(r.some(x=>x.text.includes('does not')));assert.equal(r[0].publishedAt,undefined);
});
test('fixed transport sends only confirmed query, with no generated answer or raw page',async()=>{
 let count=0;const p=new Provider(key,{fetch:async(url,opts)=>{count++;assert.equal(url,'https://api.tavily.com/search');assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,`Bearer ${key}`);const b=JSON.parse(opts.body);assert.equal(b.query,query);assert.equal(b.include_answer,false);assert.equal(b.include_raw_content,false);assert.equal(b.auto_parameters,false);return response();}});
 const r=await p.searchResearch(query);assert.equal(r.status,'ok');assert.equal(count,1);assert.equal(r.sources[0].url,rows[0].url);assert.equal(r.cached,false);
});
test('cache is bounded by key, TTL, explicit refresh, and immutable result copies',async()=>{
 let now=1_800_000_000_000,calls=0;const p=new Provider(key,{now:()=>now,fetch:async()=>{calls++;return response()}});
 const r=await p.searchResearch(query);r.sources[0].text='mutated';assert.equal((await p.searchResearch(query)).sources[0].text,rows[0].content);assert.equal(calls,1);
 await p.searchResearch(query,{refresh:true});assert.equal(calls,2);now+=RESEARCH_TTL_MS;await p.searchResearch(query);assert.equal(calls,3);
 const other=new Provider('tvly-other-test-key',{fetch:async()=>response()});assert.equal(other.getCachedResearch(query),undefined);p.dispose();assert.equal(p.getCachedResearch(query),undefined);assert.equal((await p.searchResearch(query)).status,'cancelled');
});
test('distinguishes provider errors without caching or echoing response bodies',async()=>{
 for(const [code,status] of [[401,'auth'],[403,'auth'],[429,'rate_limit'],[432,'quota'],[433,'quota'],[500,'unavailable']]){const p=new Provider(key,{fetch:async()=>new Response('secret body',{status:code})});assert.deepEqual(await p.searchResearch(query),{status,sources:[],cached:false});assert.equal(p.getCachedResearch(query),undefined);}
});
test('timeout and late provider completion cannot populate cache',async()=>{
 let resolve;const p=new Provider(key,{timeoutMs:15,fetch:()=>new Promise(r=>{resolve=r})});assert.equal((await p.searchResearch(query)).status,'timeout');resolve(response());await new Promise(r=>setImmediate(r));assert.equal(p.getCachedResearch(query),undefined);
});
test('pre-abort, in-flight cancellation and credential revocation deny results',async()=>{
 let calls=0,resolve,current=true;const p=new Provider(key,{current:()=>current,fetch:()=>{calls++;return new Promise(r=>{resolve=r})}});const c=new AbortController();c.abort();assert.equal((await p.searchResearch(query,{signal:c.signal})).status,'cancelled');assert.equal(calls,0);
 const d=new AbortController();const pending=p.searchResearch(query,{signal:d.signal});d.abort();assert.equal((await pending).status,'cancelled');resolve(response());
 const next=p.searchResearch(query);current=false;resolve(response());assert.equal((await next).status,'cancelled');assert.equal(p.getCachedResearch(query),undefined);
});
test('limits simultaneous searches and rejects overlarge response and echoed key',async()=>{
 const p=new Provider(key,{fetch:()=>new Promise(()=>{})});const a=p.searchResearch(query),b=p.searchResearch(query);assert.equal((await p.searchResearch(query)).status,'busy');p.dispose();assert.equal((await a).status,'cancelled');assert.equal((await b).status,'cancelled');
 assert.equal((await new Provider(key,{fetch:async()=>new Response('x'.repeat(300000))}).searchResearch(query)).status,'unavailable');
 assert.equal((await new Provider(key,{fetch:async()=>response([{...rows[0],content:'Acme Redis '+key}])}).searchResearch(query)).status,'empty');
});

test('IPC and renderer keep explicit consent, separate completion and no ordinary research replay',async()=>{
 const fs=await import('node:fs');const ipc=fs.readFileSync('electron/ipcHandlers.ts','utf8');const ui=fs.readFileSync('src/components/SneakPeekInterface.tsx','utf8');const company=fs.readFileSync('src/components/ProfileIntelligenceSettings.tsx','utf8');
 const start=ipc.indexOf('async function runConfirmedPublicResearch');const body=ipc.slice(start,ipc.indexOf('// Phone-mirror chat supersession',start));assert.ok(body.indexOf('await confirmPublicResearch')<body.indexOf('engine.prepareAndStream'));assert.match(ipc,/defaultId:0, cancelId:0/);assert.match(ipc,/publicResearch:true/);assert.match(ui,/!m\.publicResearch/);assert.match(ui,/if \(!data\?\.publicResearch\) analytics\.trackModelUsed/);assert.match(company,/profileCancelCompanyResearch/);assert.doesNotMatch(company,/LLM-Generated \/ Training Data Only/);
});

test('resolver creates a provider only for a valid current key and invalidates old instance on rotation',async()=>{
 const {createCompanySearchProviderResolver}=await import('../../../dist-electron/electron/services/resolveCompanySearchProvider.js');let current;
 const resolver=createCompanySearchProviderResolver(()=>current);assert.equal(resolver.resolve(),null);current=key;const a=resolver.resolve();assert.ok(a);assert.equal(resolver.resolve(),a);current='tvly-other-fixture-key';const b=resolver.resolve();assert.notEqual(a,b);assert.equal((await a.searchResearch(query)).status,'cancelled');current=undefined;assert.equal(resolver.resolve(),null);assert.equal((await b.searchResearch(query)).status,'cancelled');
});

test('real General source-policy migration and saved mixed/clarify choices permit explicit public research',async()=>{
 const {defaultSourceContractForNewMode,migrateSourceContractFromPrompt,buildUserSelectedSourceContract}=await import('../../../dist-electron/electron/services/modeSourceContract.js');
 const blank={templateType:'general',isCustom:false,hasReferenceFiles:false,hasCustomPrompt:false,strictDocumentGroundedActive:false};
 const migrated=migrateSourceContractFromPrompt({customContext:'',hasReferenceFiles:false,hasProfileFacts:false});
 assert.equal(migrated.sourceAuthority,'ask_if_ambiguous');
 for(const sourceContract of [defaultSourceContractForNewMode('general'),migrated,buildUserSelectedSourceContract({defaultOwner:'clarify'}),buildUserSelectedSourceContract({defaultOwner:'mixed'})]){
  assert.equal(allowed({...blank,sourceContract}),true,JSON.stringify(sourceContract));
  for(const extra of [{hasReferenceFiles:true},{hasCustomPrompt:true},{isCustom:true},{strictDocumentGroundedActive:true},{templateType:'coding-dsa'}])assert.equal(allowed({...blank,sourceContract,...extra}),false);
 }
});

test('explicit files-only grounding and private-owner contracts cannot gain public research through a blank General mode',async()=>{
 const {defaultSourceContractForNewMode,buildUserSelectedSourceContract}=await import('../../../dist-electron/electron/services/modeSourceContract.js');
 const blank={templateType:'general',isCustom:false,hasReferenceFiles:false,hasCustomPrompt:false};
 for(const sourceContract of [buildUserSelectedSourceContract({defaultOwner:'reference_files'}),buildUserSelectedSourceContract({defaultOwner:'profile'}),buildUserSelectedSourceContract({defaultOwner:'transcript'}),{...defaultSourceContractForNewMode('general'),strictness:'files_only'},{...defaultSourceContractForNewMode('general'),groundingProfile:{evidencePreference:'required'}}])assert.equal(allowed({...blank,sourceContract}),false);
});

test('research mode denial gives specific actionable reasons without echoing private context',async()=>{
 const {publicResearchModeBlockReason:reason}=await import('../../../dist-electron/electron/services/PublicResearch.js');
 const {buildUserSelectedSourceContract}=await import('../../../dist-electron/electron/services/modeSourceContract.js');
 const blank={templateType:'general',isCustom:false,hasReferenceFiles:false,hasCustomPrompt:false};
 assert.match(reason({...blank,hasReferenceFiles:true}),/reference files/i);
 assert.match(reason({...blank,hasCustomPrompt:true,customContext:'PRIVATE_CANARY'}),/custom instructions/i);
 assert.doesNotMatch(reason({...blank,hasCustomPrompt:true,customContext:'PRIVATE_CANARY'}),/PRIVATE_CANARY/);
 assert.match(reason({...blank,templateType:'coding-dsa'}),/General mode/i);
 assert.match(reason({...blank,sourceContract:buildUserSelectedSourceContract({defaultOwner:'profile'})}),/source policy/i);
 assert.equal(reason({...blank,sourceContract:buildUserSelectedSourceContract({defaultOwner:'clarify'})}),null);
 const fs=await import('node:fs');const ipc=fs.readFileSync('electron/ipcHandlers.ts','utf8');
 const body=ipc.slice(ipc.indexOf('async function runConfirmedPublicResearch'),ipc.indexOf('// Phone-mirror chat supersession'));
 assert.match(body,/const blockedReason = currentPublicResearchModeBlockReason\(\)/);
 assert.match(body,/if \(blockedReason\) return blockedReason/);
 assert.equal((body.match(/currentPublicResearchModeBlockReason\(\)/g)||[]).length,3);
});
