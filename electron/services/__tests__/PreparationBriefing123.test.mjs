import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PreparationBriefingJobs, buildPreparationBriefing } from '../../../dist-electron/electron/session/PreparationBriefing.js';
import { TavilyPublicResearchProvider, companyResearchQuery, RESEARCH_TTL_MS } from '../../../dist-electron/electron/services/PublicResearch.js';

const draftId = '00000000-0000-4000-8000-000000000001';
function snapshot() {
    return { version: 1, id: draftId, preparedAt: '2026-12-01T09:00:00Z',
        draft: { title: 'PRIVATE_TITLE', company: 'Acme', role: 'Backend engineer PRIVATE_ROLE',
            jobDescription: 'REST APIs, Python, SQL, algorithms PRIVATE_JD', projectIds: ['selected'], documentIds: ['independent'],
            includeProfile: true, includeModeFiles: false, includeMemory: true, vocabulary: 'PRIVATE_VOCAB',
            calendarEvent: { id: 'PRIVATE_CALENDAR', title: 'PRIVATE_EVENT', startTime: '2026-12-01T12:00:00Z' } },
        configuration: { modeId: 'interview', modelId: 'selected-model', provider: 'local' },
        projects: [{ id: 'selected', name: 'PRIVATE_PROJECT', revision: 3, commit: 'abc123', ready: true, sourceIds: ['owned-ready', 'not-ready'] }],
        sourceVersions: { 'owned-ready': 'v1', independent: 'v1' }, profileVersions: { PRIVATE_RESUME: 'v2' }, missing: ['A selected document needs attention.'] };
}
const reply = () => new Response(JSON.stringify({results:[{title:'Acme company technology stack',content:'Acme publishes engineering documentation about its technology stack.',url:'https://example.test/acme',score:0.9}]}));
function fixture(options = {}) {
    let saved = snapshot(), alive = true, calls = [], confirmed = [], resolved = 0, now = 1_800_000_000_000;
    const provider = new TavilyPublicResearchProvider('tvly-synthetic-fixture-key', { now: () => now, fetch: async (url, opts) => {
        calls.push({url, body: JSON.parse(opts.body), signal: opts.signal});
        return options.fetch ? options.fetch(url, opts) : reply();
    }});
    let selected = provider;
    const ports = { load: () => { if (!saved) throw new Error('stale'); return structuredClone(saved); },
        resolveProvider: () => { resolved++; return selected; }, ownerAlive: () => alive,
        confirm: async (query, signal) => { confirmed.push(query); return options.confirm ? options.confirm(query, signal) : true; } };
    return { jobs: new PreparationBriefingJobs(), ports, provider, calls, confirmed,
        setSaved: value => { saved = value; }, setAlive: value => { alive = value; }, setProvider: value => { selected = value; },
        tick: () => { now += RESEARCH_TTL_MS; }, get resolved() { return resolved; } };
}
const nextTick = () => new Promise(resolve => setImmediate(resolve));

test('local briefing uses the selected draft, bounded ready references and JD-derived practice prompts; no provider resolution', async () => {
    const f = fixture(), result = await f.jobs.run(1, false, f.ports);
    assert.equal(result.success, true);
    assert.equal(result.briefing.readySourceCount, 2);
    assert.deepEqual(result.briefing.projects, [{id:'selected',name:'PRIVATE_PROJECT',revision:3,commit:'abc123',readySources:1}]);
    assert.ok(result.briefing.questions.some(q => /consistency/.test(q)));
    assert.ok(result.briefing.questions.some(q => /complexity/.test(q)));
    assert.ok(result.briefing.questions.length <= 10);
    assert.deepEqual(result.briefing.missing, snapshot().missing);
    assert.equal(result.briefing.research, undefined);
    assert.equal(f.resolved, 0); assert.equal(f.confirmed.length, 0); assert.equal(f.calls.length, 0);
    const input = snapshot(); const preview = buildPreparationBriefing(input); preview.missing.push('mutated'); assert.equal(input.missing.length, 1);
});

test('research uses exactly the confirmed public company query with real bounded provider, never private preparation fields', async () => {
    const f = fixture(), result = await f.jobs.run(1, true, f.ports);
    assert.equal(result.success, true); assert.equal(result.briefing.research.status, 'ok');
    const query = companyResearchQuery('Acme'); assert.deepEqual(f.confirmed, [query]);
    assert.equal(f.calls.length, 1); assert.equal(f.calls[0].url, 'https://api.tavily.com/search');
    assert.equal(f.calls[0].body.query, query); assert.doesNotMatch(JSON.stringify(f.calls[0].body), /PRIVATE_|selected-model|owned-ready/);
    assert.equal(result.briefing.research.sources[0].url, 'https://example.test/acme');
    assert.equal(result.briefing.research.cached, false);
});

test('repeated explicitly confirmed research uses shared cache, expiry triggers only the next explicit request', async () => {
    const f = fixture(); await f.jobs.run(1, true, f.ports);
    const cached = await f.jobs.run(1, true, f.ports); assert.equal(cached.briefing.research.cached, true);
    assert.equal(f.calls.length, 1); assert.equal(f.confirmed.length, 2);
    f.tick(); assert.equal(f.calls.length, 1);
    const renewed = await f.jobs.run(1, true, f.ports); assert.equal(renewed.briefing.research.cached, false); assert.equal(f.calls.length, 2);
});

test('denied consent, missing key, invalid public name and stale draft do not search', async () => {
    const f = fixture({confirm:async()=>false}); assert.equal((await f.jobs.run(1, true, f.ports)).success,false); assert.equal(f.calls.length,0);
    f.setProvider(null); const missing=await f.jobs.run(1,true,f.ports); assert.match(missing.briefing.researchError,/API key/);
    const invalid=snapshot(); invalid.draft.company='password: private'; f.setSaved(invalid); f.setProvider(f.provider);
    const bad=await f.jobs.run(1,true,f.ports); assert.match(bad.briefing.researchError,/public company/);
    f.setSaved(null); assert.equal((await f.jobs.run(1,true,f.ports)).success,false); assert.equal(f.calls.length,0);
});

test('editing saved draft during consent withholds results and prevents outbound research', async () => {
    let approve; const f = fixture({confirm:()=>new Promise(resolve=>{approve=resolve;})});
    const pending=f.jobs.run(1,true,f.ports); const edited=snapshot(); edited.draft.company='Different'; f.setSaved(edited); approve(true);
    assert.equal((await pending).success,false); assert.equal(f.calls.length,0);
});

test('cancel pending consent and stale/hidden owner cannot authorize later search', async () => {
    let approve; const f = fixture({confirm:()=>new Promise(resolve=>{approve=resolve;})});
    const pending=f.jobs.run(1,true,f.ports); f.jobs.cancel(1); approve(true); assert.equal((await pending).success,false);
    const another=f.jobs.run(1,true,f.ports); f.setAlive(false); approve(true); assert.equal((await another).success,false); assert.equal(f.calls.length,0);
});

test('cancel pending transport, late provider response cannot release briefing or fill the cache', async () => {
    let finish; const f=fixture({fetch:()=>new Promise(resolve=>{finish=resolve;})});
    const pending=f.jobs.run(1,true,f.ports); await nextTick(); assert.equal(f.calls.length,1);
    f.jobs.cancel(1); assert.equal((await pending).success,false); assert.equal(f.calls[0].signal.aborted,true); finish(reply()); await nextTick();
    assert.equal(f.provider.getCachedResearch(companyResearchQuery('Acme')),undefined);
});

test('revoke draft sources or rotate provider while transport is pending; completed results withheld', async () => {
    for(const change of [f=>f.setSaved(null), f=>f.setProvider(null)]) {
        let finish; const f=fixture({fetch:()=>new Promise(resolve=>{finish=resolve;})});
        const pending=f.jobs.run(1,true,f.ports); await nextTick(); assert.equal(f.calls.length,1); change(f); finish(reply());
        assert.equal((await pending).success,false);
    }
});

test('isolates two simultaneous owners and bounds active jobs, supersession does not cancel another owner', async () => {
    const approvals=[]; const f=fixture({confirm:()=>new Promise(resolve=>approvals.push(resolve))});
    const a=f.jobs.run(1,true,f.ports), b=f.jobs.run(2,true,f.ports);
    assert.match((await f.jobs.run(3,true,f.ports)).error,/Another preparation/);
    const local=await f.jobs.run(1,false,f.ports); assert.equal(local.success,true);
    approvals[0](true); approvals[1](true); assert.equal((await a).success,false); assert.equal((await b).success,true); assert.equal(f.calls.length,1);
});

test('provider failure yields local briefing and explicit error, not invented company claims', async () => {
    const f=fixture({fetch:async()=>new Response('PRIVATE_PROVIDER_BODY',{status:432})});
    const result=await f.jobs.run(1,true,f.ports); assert.equal(result.success,true); assert.match(result.briefing.researchError,/quota/);
    assert.equal(result.briefing.research,undefined); assert.doesNotMatch(JSON.stringify(result),/PRIVATE_PROVIDER_BODY/);
});

test('production wiring uses saved snapshot, same consent/provider, explicit preview-only renderer actions and cancellation', () => {
    const ipc=readFileSync('electron/ipcHandlers.ts','utf8'), ui=readFileSync('src/components/desktop/SessionPreparationDialog.tsx','utf8');
    const start=ipc.indexOf("safeHandle('session-preparation:briefing'"); const body=ipc.slice(start,ipc.indexOf("safeHandle('start-meeting'",start));
    assert.ok(start>=0); assert.match(body,/\.start\(id\)/); assert.match(body,/resolveProvider: resolveCompanySearchProvider/); assert.match(body,/confirmPublicResearch\(event, query, signal\)/);
    assert.match(body,/isVisible\(\) === true/); assert.match(body,/cancel-briefing/); assert.match(body,/once\('destroyed'/);
    assert.match(ui,/onClick=\{\(\) => void prepareBriefing\(false\)\}/); assert.match(ui,/onClick=\{\(\) => void prepareBriefing\(true\)\}/);
    assert.match(ui,/getSessionBriefing\(selection, research\)/); assert.match(ui,/cancelSessionBriefing\(\)/); assert.match(ui,/generation !== generation/);
    assert.match(ui,/not automatically sent to the answer model or saved in the draft/); assert.match(ui,/source\.publishedAt/);
    const preload=readFileSync('electron/preload.ts','utf8'); assert.match(preload,/ipcRenderer\.invoke\('session-preparation:briefing', id, research\)/);
});

test('saved SQLite drafts survive reopening and briefing does not persist or widen the selected references', async t => {
    const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url);
    const Database = require('better-sqlite3'); const { SessionPreparationStore } = require('../../../dist-electron/electron/session/SessionPreparation.js');
    const db = new Database(':memory:'); t.after(() => db.close());
    const inventory = { configuration: { modeId: 'interview', modeName:'Interview', modelId:'local', speechProvider:'whisper', speechLanguage:'en', answerLanguage:'en', preferencesVersion:'v1' },
        projects: [{ id:'a', name:'Project A', revision:1, commit:'aaa', sourceIds:['a-doc'], ready:true },{ id:'b', name:'PRIVATE_DECOY', revision:1, commit:'bbb', sourceIds:['b-doc'], ready:true }],
        documents: ['a-doc','b-doc','independent'].map(id=>({id,name:id,version:'v1',ready:true})), profile:{} };
    const store = new SessionPreparationStore(db,()=>inventory);
    const a=store.save({company:'Acme',role:'Backend',projectIds:['a'],documentIds:['independent']}).snapshot;
    const b=store.save({company:'Other',role:'Frontend',projectIds:['b']}).snapshot;
    const reopened = new SessionPreparationStore(db,()=>inventory); const jobs = new PreparationBriefingJobs(); const f = fixture();
    const aPorts={...f.ports,load:()=>reopened.start(a.id)}, bPorts={...f.ports,load:()=>reopened.start(b.id)};
    const before=db.prepare('SELECT snapshot_json FROM session_preparations WHERE id=?').get(a.id).snapshot_json;
    const result=await jobs.run(1,true,aPorts); assert.equal(result.success,true); assert.equal(result.briefing.research.status,'ok');
    assert.equal(result.briefing.readySourceCount,2); assert.deepEqual(result.briefing.projects.map(p=>p.name),['Project A']);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE_DECOY/); assert.equal(db.prepare('SELECT snapshot_json FROM session_preparations WHERE id=?').get(a.id).snapshot_json,before);
    assert.deepEqual((await jobs.run(2,false,bPorts)).briefing.projects.map(p=>p.name),['PRIVATE_DECOY']);
    inventory.projects[0].ready=false; assert.equal((await jobs.run(1,false,aPorts)).success,false);
    assert.equal((await jobs.run(2,false,bPorts)).success,true); assert.throws(()=>reopened.start(a.id),/stale/i);
});

test('actual saved mode and document revisions are rechecked after research consent', async t => {
    const {createRequire}=await import('node:module'); const require=createRequire(import.meta.url);
    const Database=require('better-sqlite3'),{SessionPreparationStore}=require('../../../dist-electron/electron/session/SessionPreparation.js');
    const db=new Database(':memory:');t.after(()=>db.close());
    const inventory={configuration:{modeId:'general',modeName:'General',modelId:'local',speechProvider:'whisper',speechLanguage:'en',answerLanguage:'en',preferencesVersion:'v1'},projects:[],documents:[{id:'d',name:'Document',version:'v1',ready:true}],profile:{},modeFiles:{m:'v1'}};
    const store=new SessionPreparationStore(db,()=>inventory);let approve;
    const f=fixture({confirm:()=>new Promise(resolve=>{approve=resolve;})});
    const first=store.save({company:'Acme',documentIds:['d'],includeModeFiles:true}).snapshot;
    const pending=f.jobs.run(1,true,{...f.ports,load:()=>store.start(first.id)});inventory.modeFiles.m='v2';approve(true);
    assert.equal((await pending).success,false);assert.equal(f.calls.length,0);
    const second=store.save({company:'Acme',documentIds:['d']}).snapshot;
    const next=f.jobs.run(1,true,{...f.ports,load:()=>store.start(second.id)});inventory.documents[0].version='v2';approve(true);
    assert.equal((await next).success,false);assert.equal(f.calls.length,0);
});
