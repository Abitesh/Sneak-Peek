import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {importPublicGitHubProject} from '../../../dist-electron/electron/projects/GitHubProjectImporter.js';
import {planRepositoryIndex} from '../../../dist-electron/electron/projects/RepositoryIndexPlan.js';
import {readScopedProjectGraph,selectProjectFlowEdges} from '../../../dist-electron/electron/projects/RepositoryGraph.js';
import {readProjectFlowCandidates} from '../../../dist-electron/electron/rag/ProjectFlowCandidates.js';
import {ProjectKnowledgeManager} from '../../../dist-electron/electron/projects/ProjectKnowledgeManager.js';
import {PersonalKnowledgeManager} from '../../../dist-electron/electron/personalKnowledge/PersonalKnowledgeManager.js';
import {PersonalStorageAdapter} from '../../../dist-electron/electron/rag/storage/PersonalStorageAdapter.js';
import {PersonalRagAdapter} from '../../../dist-electron/electron/rag/adapters/PersonalRagAdapter.js';
import {RAGManager} from '../../../dist-electron/electron/rag/RAGManager.js';
import {RAGRetriever} from '../../../dist-electron/electron/rag/RAGRetriever.js';
import {installCanonicalRagSchema} from '../../../dist-electron/electron/rag/canonical/CanonicalRagSchema.js';
import {CanonicalRagStorage} from '../../../dist-electron/electron/rag/canonical/CanonicalRagStorage.js';
import {createCanonicalRagRetrievalCapability,isExplicitProjectFlow} from '../../../dist-electron/electron/intelligence/engine/CanonicalRagRetrievalAdapter.js';
import {assembleSneakPeekPrompt} from '../../../dist-electron/electron/intelligence/engine/PromptAssembler.js';
import {planResponse} from '../../../dist-electron/electron/intelligence/engine/ResponsePlanner.js';
const A='a'.repeat(40),B='b'.repeat(40),T='c'.repeat(40);
const URL='https://github.com/example/orchid';
const js=[
 ['frontend/client.ts',"const data = await axios.get('/jobs');"],
 ['api/routes.ts',"import { listJobs } from './jobs';\nimport { wrong } from './wrong';\nrouter.get('/jobs', listJobs);\nrouter.get('/other', wrong);"],
 ['api/jobs.ts',"import { loadRows } from '../services/loader';\nexport function listJobs() {\nreturn loadRows();\n}"],
 ['api/wrong.ts','export function wrong() { return "WRONG_ROUTE_CANARY"; }'],
 ['services/loader.ts',"import { readRows } from '../db/repo';\nexport function loadRows() {\nreturn readRows();\n}"],
 ['db/repo.ts',"export function readRows() {\nreturn db.query('SELECT id FROM job');\n}\n// VIOLET_DATABASE_CANARY"],
 ['db/schema.sql','CREATE TABLE job(id INTEGER);'],
 ['README.md','Orchid implementation overview.'],
];
const py=[
 ['backend/urls.py',"from django.urls import path\nfrom .views import jobs\nurlpatterns = [\npath('jobs/', jobs),\n]"],
 ['backend/views.py','from .services import list_jobs\ndef jobs(request):\n    return list_jobs()'],
 ['backend/services.py','from .models import load_rows\ndef list_jobs():\n    return load_rows()'],
 ['backend/models.py',"def load_rows():\n    return cursor.execute('SELECT id FROM job')\n# PY_DATABASE_CANARY"],
 ['db/schema.sql','CREATE TABLE job(id INTEGER);'],
];
async function imported(items,commit=A,repo='orchid'){
 const blobs=items.map(([path,text])=>{const bytes=Buffer.from(text);return{path,bytes,size:bytes.length,sha:createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),mode:'100644',type:'blob'};});
 return importPublicGitHubProject(`https://github.com/example/${repo}`,{fetch:async url=>{const e=blobs.find(e=>url.endsWith('/'+e.sha));return new Response(JSON.stringify(url.includes('/commits/')?{sha:commit,commit:{tree:{sha:T}}}:url.includes('/git/trees/')?{sha:T,tree:blobs.map(({bytes,...b})=>b)}:e?{sha:e.sha,encoding:'base64',content:e.bytes.toString('base64')}:{name:repo,full_name:`example/${repo}`,default_branch:'main',private:false,visibility:'public'}));}});
}
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sneak-graph111-'));let db,files,projects,rag,legacy;
 function open(){db=new Database(path.join(dir,'test.db'));db.pragma('foreign_keys=ON');PersonalKnowledgeManager.instance=null;files=PersonalKnowledgeManager.getInstance(db);installCanonicalRagSchema(db);projects=new ProjectKnowledgeManager(db,files);legacy=new PersonalStorageAdapter(db,undefined);rag=Object.create(RAGManager.prototype);rag.db=db;rag.personalStorage=legacy;rag.personalAdapter=new PersonalRagAdapter(db);rag.personalAdapter.getPersonalKnowledge=()=>files;rag.embeddingPipeline={getActiveSpaceKey:()=>undefined};rag.rerankCanonicalResults=async(_q,results)=>results;rag.retriever={detectIntent:RAGRetriever.prototype.detectIntent};}
 function close(){rag?.projectReadCache?.dispose();db?.close();db=undefined;PersonalKnowledgeManager.instance=null;}
 open();t.after(()=>{close();fs.rmSync(dir,{recursive:true,force:true});});return {get db(){return db},get projects(){return projects},get files(){return files},get rag(){return rag},get legacy(){return legacy},reopen(){close();open();}};
}
const paths=(plan,edges)=>{const byId=new Map(plan.entries.map(e=>[e.sourceId,e.path]));return edges.map(e=>[e.kind,byId.get(e.from.sourceId),e.from.line,byId.get(e.to.sourceId),e.to.line]);};
function projectToCanonical(f,ids){const storage=new CanonicalRagStorage(f.db);for(const id of ids){const src=f.legacy.readDocument(id);const doc=storage.createDocument({sourceType:'personal',sourceId:id,name:src.name,fileType:'project',contentHash:src.metadata.contentHash});const rev=storage.createRevision({documentId:doc.id,contentHash:src.metadata.contentHash,extractionVersion:'e',chunkingVersion:'c',normalizationVersion:'n'});const chunks=f.legacy.readChunks(id);storage.replaceChunks(doc.id,rev.id,chunks.map(c=>({chunkIndex:c.chunkIndex,text:c.text,metadata:c.metadata,sourceLocator:c.metadata.sourceLocator})));storage.setStatus(doc.id,rev.id,'EMBEDDING');storage.setStatus(doc.id,rev.id,'READY',{chunkCount:chunks.length,embeddedChunkCount:0});storage.activateRevision(doc.id,rev.id);}}
const ids=s=>s.entries.map(e=>e.sourceId);
const locations=hits=>new Set(hits.map(h=>h.chunk.metadata.repositoryPath));

test('verified JS import stores typed observations and follows a single literal route into named-import call observations',async()=>{
 const snapshot=planRepositoryIndex(await imported(js),undefined,()=>false).snapshot;
 assert.equal(snapshot.graph.commit,A);assert.ok(snapshot.graph.observations.some(n=>n.kind==='schema'&&n.label.includes('CREATE TABLE')));
 const edges=paths(snapshot,selectProjectFlowEdges(snapshot.graph.edges));
 assert.deepEqual(edges,[['literal-request-route','frontend/client.ts',1,'api/routes.ts',3],['route-handler-import','api/routes.ts',3,'api/jobs.ts',2],['named-import-call','api/jobs.ts',3,'services/loader.ts',2],['named-import-call','services/loader.ts',3,'db/repo.ts',1]]);
 assert.ok(snapshot.graph.edges.some(e=>e.kind==='named-import-call'&&e.detail.includes('runtime unverified')));
 assert.ok(!edges.some(e=>e.includes('api/wrong.ts')));
});
test('Django path to imported view and relative named calls are static source-located observations',async()=>{
 const snapshot=planRepositoryIndex(await imported(py),undefined,()=>false).snapshot;
 assert.deepEqual(paths(snapshot,selectProjectFlowEdges(snapshot.graph.edges)),[['django-path-import','backend/urls.py',4,'backend/views.py',2],['named-import-call','backend/views.py',3,'backend/services.py',2],['named-import-call','backend/services.py',3,'backend/models.py',1],['literal-sql-read','backend/models.py',2,'db/schema.sql',1]]);
});
test('graph refresh retains unchanged source anchors, drops removed endpoints and persists through reopen; revoke/delete removes graph authority',async t=>{
 const f=fixture(t);const p=await f.projects.save({name:'Orchid',repositoryUrl:URL},await imported(js));const before=f.projects.repositorySnapshot(p.id);
 f.reopen();assert.deepEqual(f.projects.repositorySnapshot(p.id),before);assert.ok(readScopedProjectGraph(f.db,ids(before)));
 const changed=js.filter(([p])=>p!=='services/loader.ts');const next=await f.projects.save({...p,enabled:true},await imported(changed,B));const after=f.projects.repositorySnapshot(next.id);
 assert.equal(after.graph.commit,B);assert.equal(after.entries.find(e=>e.path==='api/jobs.ts').sourceId,before.entries.find(e=>e.path==='api/jobs.ts').sourceId);assert.equal(after.entries.find(e=>e.path==='api/jobs.ts').anchorCommit,A);
 assert.ok(after.graph.edges.every(e=>ids(after).includes(e.from.sourceId)&&ids(after).includes(e.to.sourceId)));assert.ok(!after.graph.edges.some(e=>e.kind==='named-import-call'));
 f.projects.markRepositoryAccessLost(p.id);assert.equal(readScopedProjectGraph(f.db,ids(after)),undefined);f.projects.remove(p.id);assert.equal(f.projects.repositorySnapshot(p.id),undefined);
});
test('old manifests, unverified notes, partial scope, multiple projects, disabled sources and malformed revision cannot widen graph',async t=>{
 const f=fixture(t);const p=await f.projects.save({name:'Orchid',repositoryUrl:URL},await imported(js));const s=f.projects.repositorySnapshot(p.id);const decoy=await f.projects.save({name:'Decoy',repositoryUrl:'https://github.com/example/decoy'},await imported(py,A,'decoy'));const d=f.projects.repositorySnapshot(decoy.id);
 assert.equal(readScopedProjectGraph(f.db,[...ids(s),...ids(d)]),undefined);assert.equal(readScopedProjectGraph(f.db,[p.id]),undefined);
 const subset=s.entries.filter(e=>e.path==='frontend/client.ts'||e.path==='db/schema.sql').map(e=>e.sourceId);assert.equal(readScopedProjectGraph(f.db,subset),undefined);
 assert.ok(readScopedProjectGraph(f.db,ids(s)));f.projects.setEnabled(p.id,false);assert.equal(readScopedProjectGraph(f.db,ids(s)),undefined);f.projects.setEnabled(p.id,true);
 const write=value=>f.db.prepare('UPDATE project_repository_snapshots SET manifest_json=? WHERE project_id=?').run(JSON.stringify(value),p.id);
 write({...s,graph:undefined});assert.equal(readScopedProjectGraph(f.db,ids(s)),undefined);write({...s,graph:{...s.graph,commit:B}});assert.equal(readScopedProjectGraph(f.db,ids(s)),undefined);
});
test('actual legacy and canonical graph readers return original chunks only, validate scope/revision/content hash and exclude other route',async t=>{
 const f=fixture(t);const p=await f.projects.save({name:'Orchid',repositoryUrl:URL},await imported(js));const s=f.projects.repositorySnapshot(p.id);const input={sourceIds:ids(s),limit:6,canonical:false};
 const legacy=readProjectFlowCandidates(f.db,input,f.legacy);assert.equal(legacy.length,5);assert.deepEqual([...locations(legacy)],['frontend/client.ts','api/routes.ts','api/jobs.ts','services/loader.ts','db/repo.ts']);assert.ok(legacy.every(h=>h.chunk.metadata.repositoryOrigin==='verified-import'&&h.semanticScore===undefined&&h.lexicalScore===undefined));
 projectToCanonical(f,ids(s));const canonical=readProjectFlowCandidates(f.db,{...input,canonical:true});assert.deepEqual(canonical.map(h=>h.chunk.text),legacy.map(h=>h.chunk.text));assert.ok(canonical.every(h=>h.chunk.metadata.canonicalRevisionId));
 assert.deepEqual(readProjectFlowCandidates(f.db,{...input,canonical:true,ownerId:'wrong'}),[]);assert.deepEqual(readProjectFlowCandidates(f.db,{...input,signal:AbortSignal.abort()},f.legacy),[]);
 const root=s.entries.find(e=>e.path==='frontend/client.ts');
 const rootDocument=new CanonicalRagStorage(f.db).readDocumentBySource('personal',root.sourceId);
 f.db.prepare("UPDATE rag_canonical_index_status SET status='FAILED' WHERE revision_id=?").run(rootDocument.currentRevisionId);assert.deepEqual(readProjectFlowCandidates(f.db,{...input,canonical:true}),[]);
 f.db.prepare("UPDATE rag_canonical_index_status SET status='READY' WHERE revision_id=?").run(rootDocument.currentRevisionId);
 f.db.prepare('UPDATE personal_files SET content_hash=? WHERE id=?').run('changed',root.sourceId);
 assert.deepEqual(readProjectFlowCandidates(f.db,input,f.legacy),[]);assert.deepEqual(readProjectFlowCandidates(f.db,{...input,canonical:true}),[]);
});
test('planned source flow adds connected evidence using actual relevance gate, ordinary retrieval is not expanded, cached flow is scoped and revision-aware',async t=>{
 const f=fixture(t);const p=await f.projects.save({name:'Orchid',repositoryUrl:URL},await imported(js));const s=f.projects.repositorySnapshot(p.id);const decoy=await f.projects.save({name:'Decoy',repositoryUrl:'https://github.com/example/decoy'},await imported(py,A,'decoy'));const d=f.projects.repositorySnapshot(decoy.id);
 // Controlled rerank/no model; both the legacy and canonical readers and actual gate run.
 const env={...process.env};t.after(()=>{for(const k of ['NATIVELY_CANONICAL_RAG_READ','NATIVELY_RAG_LOCAL_RERANK'])if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];});
 process.env.NATIVELY_CANONICAL_RAG_READ='off';process.env.NATIVELY_RAG_LOCAL_RERANK='off';
 const input={query:'Orchid implementation',sourceType:'personal',projectFilesOnly:true,projectFileIds:[p.id,...ids(s)],sessionId:'flow',limit:8};
 const ordinary=await f.rag.readPlannedCanonicalSource(input);const expanded=await f.rag.readPlannedCanonicalSource({...input,projectFlow:true});
 assert.ok(expanded.results.some(h=>h.chunk.metadata.repositoryFlowObservation==='static-file-level'));assert.ok(locations(expanded.results).has('frontend/client.ts'));assert.ok(locations(expanded.results).has('services/loader.ts'));assert.ok(locations(expanded.results).has('db/repo.ts'));assert.ok(expanded.results.every(h=>input.projectFileIds.includes(h.source.id)&&!ids(d).includes(h.source.id)));assert.ok(!ordinary.results.some(h=>h.chunk.metadata.repositoryFlowObservation));
 const cached=await f.rag.readPlannedCanonicalSource({...input,projectFlow:true});assert.deepEqual(cached,expanded);assert.ok(f.rag.getProjectRetrievalCacheStats().hits>0);
 projectToCanonical(f,input.projectFileIds);process.env.NATIVELY_CANONICAL_RAG_READ='on';process.env.NATIVELY_RAG_LOCAL_RERANK='on';
 const canon=await f.rag.readPlannedCanonicalSource({...input,projectFlow:true});assert.equal(canon.usedCanonical,true);assert.ok(canon.results.some(h=>h.chunk.metadata.repositoryFlowObservation==='static-file-level'&&h.chunk.metadata.canonicalRevisionId));
 f.rag.rerankCanonicalResults=async(_q,results)=>{f.projects.markRepositoryAccessLost(p.id);return results;};await assert.rejects(f.rag.readPlannedCanonicalSource({...input,sessionId:'fresh',projectFlow:true}),/changed during retrieval/);
});
test('only explicit generic flow requests opt into graph enrichment, coordinator authorization is unchanged',async()=>{
 for(const q of ['Explain the complete flow.','How does the request flow work?','Describe end-to-end architecture'])assert.equal(isExplicitProjectFlow(q),true,q);
 for(const q of ['Why did you choose end-to-end encryption?','Explain the request flow for /jobs','What is end-to-end encryption?','Explain authentication'])assert.equal(isExplicitProjectFlow(q),false,q);
 let captured;const c=createCanonicalRagRetrievalCapability({source:'project_knowledge',sourceType:'personal',resolveScope:()=>({projectFilesOnly:true,projectFileIds:['a','b']}),read:async input=>{captured=input;return {results:[],usedCanonical:true};}});
 await c.retrieve({query:'Explain the complete flow.',request:{sessionId:'s',activeContext:{projectName:'Orchid'}},contextPlan:{sourceIds:{project_knowledge:['a','decoy']}}});assert.equal(captured.projectFlow,true);assert.deepEqual(captured.projectFileIds,['a']);
});

test('literal SQL links only uniquely named imported tables, with read/write distinctions and no dynamic or commented assertions',async()=>{
 const sources=[['db/schema.sql','CREATE TABLE job(id INTEGER);'],['backend/db.ts',"db.query('SELECT id FROM job');\ndb.query('DELETE FROM job WHERE id = ?');\n// db.query('SELECT id FROM job');\nconst fake = \"db.query('SELECT id FROM job')\";\ndb.query(`SELECT id FROM ${table}`);\ndb.query('SELECT id FROM other.job');"]];
 const snapshot=planRepositoryIndex(await imported(sources),undefined,()=>false).snapshot;
 assert.deepEqual(paths(snapshot,snapshot.graph.edges.filter(e=>e.kind.startsWith('literal-sql'))),[['literal-sql-read','backend/db.ts',1,'db/schema.sql',1],['literal-sql-write','backend/db.ts',2,'db/schema.sql',1]]);
 const ambiguous=planRepositoryIndex(await imported([...sources,['db/other.sql','CREATE TABLE job(id INTEGER);']]),undefined,()=>false).snapshot;
 assert.ok(!ambiguous.graph.edges.some(e=>e.kind.startsWith('literal-sql')));
});
test('an unimported generic Python path function cannot mint a Django route edge',async()=>{
 const items=py.map(([p,text])=>[p,p==='backend/urls.py'?text.replace('from django.urls import path\n',''):text]);
 const snapshot=planRepositoryIndex(await imported(items),undefined,()=>false).snapshot;
 assert.ok(!snapshot.graph.edges.some(e=>e.kind==='django-path-import'));assert.deepEqual(selectProjectFlowEdges(snapshot.graph.edges),[]);
});

test('verified graph candidate keeps the static-only caveat and citation through the compact project prompt',()=>{
 const question='Explain the complete flow.';const items=[{evidenceId:'graph-1',canonicalSource:'project_knowledge',sourceKind:'personal_file',sourceId:'source-1',revisionId:'rev-1',scope:{kind:'file',id:'source-1'},authority:'evidence',text:'router.get(/jobs, listJobs);',provenance:{repositoryOrigin:'verified-import',repositoryFlowObservation:'static-file-level',sourceLocator:'https://github.com/example/orchid/blob/'+A+'/api/routes.ts#L3-L3'},citation:{documentName:'routes.ts'},score:{final:0.9},relevance:0.9,confidence:0.9,reasonIncluded:'static source observation'}];
 const input={request:{requestId:'graph-111',sessionId:'graph-111',surface:'manual-chat',userMessage:question,currentTurn:{id:'now',role:'user',content:question},recentConversation:[],contextPermissions:{conversation:false,transcript:false,mode:false,project:true,profile:false,files:true,memory:false,screen:false,generalKnowledge:true}},question,contextPlan:{requiredSources:['project_knowledge'],optionalSources:[],forbiddenSources:[],retrievalRequired:true},conversationContext:{immediatePreviousTurns:[],recentTranscriptWindow:[],olderConversationTurnsAvailable:0,currentTurnIncluded:false,longTermKnowledgeIncluded:false},evidencePack:{items},responsePlan:{...planResponse({question}),compactLocalText:true}};
 const prompt=assembleSneakPeekPrompt(input);assert.deepEqual(prompt.includedEvidenceIds,['graph-1']);assert.match(prompt.finalPrompt,/Static file-level graph candidate/);assert.match(prompt.finalPrompt,/missing links remain unknown/);assert.match(prompt.finalPrompt,/api\/routes.ts#L3-L3/);
});
