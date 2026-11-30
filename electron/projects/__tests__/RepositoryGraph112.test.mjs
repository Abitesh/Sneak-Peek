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
import {createCanonicalRagRetrievalCapability} from '../../../dist-electron/electron/intelligence/engine/CanonicalRagRetrievalAdapter.js';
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
async function imported(items,commit=A,repo='orchid'){
 const blobs=items.map(([path,text])=>{const bytes=Buffer.from(text);return{path,bytes,size:bytes.length,sha:createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),mode:'100644',type:'blob'};});
 return importPublicGitHubProject(`https://github.com/example/${repo}`,{fetch:async url=>{const e=blobs.find(e=>url.endsWith('/'+e.sha));return new Response(JSON.stringify(url.includes('/commits/')?{sha:commit,commit:{tree:{sha:T}}}:url.includes('/git/trees/')?{sha:T,tree:blobs.map(({bytes,...b})=>b)}:e?{sha:e.sha,encoding:'base64',content:e.bytes.toString('base64')}:{name:repo,full_name:`example/${repo}`,default_branch:'main',private:false,visibility:'public'}));}});
}
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sneak-graph112-'));let db,files,projects,rag,legacy;
 function open(){db=new Database(path.join(dir,'test.db'));db.pragma('foreign_keys=ON');PersonalKnowledgeManager.instance=null;files=PersonalKnowledgeManager.getInstance(db);installCanonicalRagSchema(db);projects=new ProjectKnowledgeManager(db,files);legacy=new PersonalStorageAdapter(db,undefined);rag=Object.create(RAGManager.prototype);rag.db=db;rag.personalStorage=legacy;rag.personalAdapter=new PersonalRagAdapter(db);rag.personalAdapter.getPersonalKnowledge=()=>files;rag.embeddingPipeline={getActiveSpaceKey:()=>undefined};rag.rerankCanonicalResults=async(_q,results)=>results;rag.retriever={detectIntent:RAGRetriever.prototype.detectIntent};}
 function close(){rag?.projectReadCache?.dispose();db?.close();db=undefined;PersonalKnowledgeManager.instance=null;}
 open();t.after(()=>{close();fs.rmSync(dir,{recursive:true,force:true});});return {get db(){return db},get projects(){return projects},get files(){return files},get rag(){return rag},get legacy(){return legacy},reopen(){close();open();}};
}
const paths=(plan,edges)=>{const byId=new Map(plan.entries.map(e=>[e.sourceId,e.path]));return edges.map(e=>[e.kind,byId.get(e.from.sourceId),e.from.line,byId.get(e.to.sourceId),e.to.line]);};
function projectToCanonical(f,ids){const storage=new CanonicalRagStorage(f.db);for(const id of ids){const src=f.legacy.readDocument(id);const doc=storage.createDocument({sourceType:'personal',sourceId:id,name:src.name,fileType:'project',contentHash:src.metadata.contentHash});const rev=storage.createRevision({documentId:doc.id,contentHash:src.metadata.contentHash,extractionVersion:'e',chunkingVersion:'c',normalizationVersion:'n'});const chunks=f.legacy.readChunks(id);storage.replaceChunks(doc.id,rev.id,chunks.map(c=>({chunkIndex:c.chunkIndex,text:c.text,metadata:c.metadata,sourceLocator:c.metadata.sourceLocator})));storage.setStatus(doc.id,rev.id,'EMBEDDING');storage.setStatus(doc.id,rev.id,'READY',{chunkCount:chunks.length,embeddedChunkCount:0});storage.activateRevision(doc.id,rev.id);}}
const ids=s=>s.entries.map(e=>e.sourceId);
const locations=hits=>new Set(hits.map(h=>h.chunk.metadata.repositoryPath));

const spring=[
 ['src/main/java/demo/JobController.java',`package demo;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import demo.service.JobService;
@RestController
@RequestMapping("/api")
public class JobController {
 private final JobService service;
 public JobController(JobService service) {
  this.service = service;
 }
 @GetMapping("/jobs")
 public Object jobs() {
  return service.list();
 }
 @PostMapping("/jobs")
 public Object save() {
  return service.save();
 }
}`],
 ['src/main/java/demo/service/JobService.java',`package demo.service;
import demo.data.JobRepository;
import demo.data.OtherRepository;
public class JobService {
 private final JobRepository repo;
 private final OtherRepository other;
 public JobService(JobRepository repo, OtherRepository other) {
  this.repo = repo;
  this.other = other;
 }
 public Object list() {
  return repo.findAll();
 }
 public Object save() {
  return other.save();
 }
}`],
 ['src/main/java/demo/data/JobRepository.java',`package demo.data;
import org.springframework.data.jpa.repository.JpaRepository;
import demo.model.Job;
public interface JobRepository extends JpaRepository<Job, Long> {
}`],
 ['src/main/java/demo/data/OtherRepository.java',`package demo.data;
public class OtherRepository {
 public Object save() {
  return null;
 }
}`],
 ['src/main/java/demo/model/Job.java',`package demo.model;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
@Entity
@Table(name = "jobs")
public class Job {
 private Long id;
}`],
 ['README.md','Orchid Spring project.'],
];
const filenames=(snapshot,edges)=>paths(snapshot,edges).map(([kind,from,l,to,r])=>[kind,from.split('/').pop(),l,to.split('/').pop(),r]);
const route=(snapshot,key)=>selectProjectFlowEdges(snapshot.graph.edges,4,key);
const testScope=async (t,items=spring)=>{const f=fixture(t);const p=await f.projects.save({name:'Orchid',repositoryUrl:URL},await imported(items));return{f,p,s:f.projects.repositorySnapshot(p.id)};};

test('Spring GET mapping with class prefix follows only its method to JpaRepository and entity',async()=>{
 const snapshot=planRepositoryIndex(await imported(spring),undefined,()=>false).snapshot;
 assert.deepEqual(filenames(snapshot,route(snapshot,'GET /api/jobs')),[['spring-route-call','JobController.java',16,'JobService.java',11],['java-field-call','JobService.java',12,'JobRepository.java',4],['java-jpa-entity','JobRepository.java',4,'Job.java',6]]);
 assert.deepEqual(filenames(snapshot,route(snapshot,'POST /api/jobs')),[['spring-route-call','JobController.java',20,'JobService.java',14],['java-field-call','JobService.java',15,'OtherRepository.java',3]]);
 assert.deepEqual(route(snapshot,'* /api/jobs'),[]);assert.deepEqual(route(snapshot,'GET /jobs'),[]);
 assert.ok(snapshot.graph.edges.some(e=>e.kind==='spring-route-call'&&e.detail.includes('DI/runtime unverified')));
});
test('specific JS endpoint traversal follows its declaration and excludes sibling function calls',async()=>{
 const items=js.map(([p,body])=>[p,p==='api/jobs.ts'?body+"\nexport function unrelated() {\nreturn loadOther();\n}\nimport { loadOther } from './wrong';":p==='api/wrong.ts'?"export function wrong() { return 'WRONG_ROUTE_CANARY'; }\nexport function loadOther() { return 'OTHER_CANARY'; }":body]);
 const s=planRepositoryIndex(await imported(items),undefined,()=>false).snapshot;
 const edges=route(s,'GET /jobs');assert.deepEqual(edges.map(e=>e.kind),['route-handler-import','named-import-call','named-import-call','literal-sql-read']);
 assert.ok(!paths(s,edges).some(e=>e.includes('api/wrong.ts')));
 assert.equal(paths(s,route(s,'GET /other'))[0][3],'api/wrong.ts');
 assert.deepEqual(route(s,'POST /jobs'),[]);
});
test('duplicate literal roots do not guess an endpoint',async()=>{
 const s=planRepositoryIndex(await imported([...js,['api/duplicate.ts',"import { listJobs } from './jobs';\nrouter.get('/jobs', listJobs);"]]),undefined,()=>false).snapshot;
 assert.deepEqual(route(s,'GET /jobs'),[]);
 const missing=planRepositoryIndex(await imported([...js,['api/duplicate.ts',"router.get('/jobs', unresolved);"]]),undefined,()=>false).snapshot;
 assert.deepEqual(route(missing,'GET /jobs'),[]);
});
test('Java unresolved types, overloaded targets and shadowed receivers cannot mint selected method calls',async()=>{
 const variants=[
  spring.map(([p,b])=>[p,p.endsWith('/JobController.java')?b.replace('import demo.service.JobService;','import fake.JobService;'):b]),
  spring.map(([p,b])=>[p,p.endsWith('/JobController.java')?b.replace('public Object jobs()','public Object jobs(JobService service)'):b]),
  spring.map(([p,b])=>[p,p.endsWith('/JobService.java')?b.replace(' public Object save()', ' public Object list(int count) {\n  return null;\n }\n public Object save()'):b]),
  spring.map(([p,b])=>[p,p.endsWith('/JobController.java')?b.replace('import org.springframework.web.bind.annotation.GetMapping;','import fake.GetMapping;'):b]),
  spring.map(([p,b])=>[p,p.endsWith('/JobController.java')?b.replace('@RequestMapping("/api")','@RequestMapping(PREFIX)'):b]),
 ];
 for(const items of variants){const s=planRepositoryIndex(await imported(items),undefined,()=>false).snapshot;assert.deepEqual(route(s,'GET /api/jobs'),[]);}
 const unverified=spring.map(([p,b])=>[p,p.endsWith('/Job.java')?b.replace('import jakarta.persistence.Entity;','import fake.Entity;'):b]);
 const s=planRepositoryIndex(await imported(unverified),undefined,()=>false).snapshot;
 assert.deepEqual(route(s,'GET /api/jobs').map(e=>e.kind),['spring-route-call','java-field-call']);
});
test('targeted graph reads actual authorized legacy and canonical Spring chunks, reopen and revocation',async t=>{
 const {f,p,s}=await testScope(t);const sourceIds=ids(s);const input={sourceIds,canonical:false,limit:6,target:'GET /api/jobs'};
 const legacy=readProjectFlowCandidates(f.db,input,f.legacy);const wanted=['JobController.java','JobService.java','JobRepository.java','Job.java'];
 const basenames=h=>[...locations(h)].map(p=>p.split('/').pop()).sort();
 assert.deepEqual(basenames(legacy),wanted.sort());assert.ok(legacy.every(h=>h.chunk.metadata.repositoryOrigin==='verified-import'));
 projectToCanonical(f,sourceIds);const canonical=readProjectFlowCandidates(f.db,{...input,canonical:true},f.legacy);assert.deepEqual(basenames(canonical),wanted.sort());assert.ok(canonical.every(h=>h.chunk.metadata.canonicalRevisionId));
 f.reopen();assert.deepEqual(basenames(readProjectFlowCandidates(f.db,input,f.legacy)),wanted.sort());
 const reduced=sourceIds.filter(id=>id!==s.entries.find(e=>e.path.endsWith('/JobService.java')).sourceId);assert.deepEqual(readProjectFlowCandidates(f.db,{...input,sourceIds:reduced},f.legacy),[]);
 f.projects.markRepositoryAccessLost(p.id);assert.deepEqual(readProjectFlowCandidates(f.db,input,f.legacy),[]);
});
test('adapter forwards exact route query, target and authorized intersection; ordinary questions do not widen graph',async()=>{
 let captured;const c=createCanonicalRagRetrievalCapability({source:'project_knowledge',sourceType:'personal',resolveScope:()=>({projectFilesOnly:true,projectFileIds:['a','b']}),read:async input=>{captured=input;return {results:[],usedCanonical:true};}});
 const retrieve=query=>c.retrieve({query,request:{sessionId:'s',activeContext:{projectName:'Orchid'}},contextPlan:{sourceIds:{project_knowledge:['a','decoy']}}});
 await retrieve('Explain the request flow for GET /api/jobs');assert.equal(captured.projectFlow,true);assert.equal(captured.projectFlowTarget,'GET /api/jobs');assert.equal(captured.query,'Explain the request flow for GET /api/jobs');assert.deepEqual(captured.projectFileIds,['a']);
 await retrieve('Explain the request flow for /api/jobs');assert.equal(captured.projectFlowTarget,'* /api/jobs');
 for(const q of ['Why did I choose GET /api/jobs?','Debug the request flow for /api/jobs','Explain the request flow for https://evil.test/api/jobs','Explain authentication']){await retrieve(q);assert.equal(captured.projectFlow,undefined);}
});
test('targeted planned read preserves cache separation and does not add graph evidence from other endpoints',async t=>{
 const {f,p,s}=await testScope(t);const previous={read:process.env.NATIVELY_CANONICAL_RAG_READ,rerank:process.env.NATIVELY_RAG_LOCAL_RERANK};t.after(()=>{for(const [k,v] of Object.entries({'NATIVELY_CANONICAL_RAG_READ':previous.read,'NATIVELY_RAG_LOCAL_RERANK':previous.rerank})){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 process.env.NATIVELY_CANONICAL_RAG_READ='off';process.env.NATIVELY_RAG_LOCAL_RERANK='off';
 const input={query:'Explain request flow',sourceType:'personal',projectFilesOnly:true,projectFileIds:ids(s),sessionId:'112',limit:8,projectFlow:true};
 const get=await f.rag.readPlannedCanonicalSource({...input,projectFlowTarget:'GET /api/jobs'});
 const post=await f.rag.readPlannedCanonicalSource({...input,projectFlowTarget:'POST /api/jobs'});
 const graphPaths=r=>r.results.filter(h=>h.chunk.metadata.repositoryFlowObservation).map(h=>h.chunk.metadata.repositoryPath.split('/').pop());
 assert.ok(graphPaths(get).includes('JobRepository.java'));assert.ok(!graphPaths(get).includes('OtherRepository.java'));assert.ok(graphPaths(post).includes('OtherRepository.java'));assert.ok(!graphPaths(post).includes('JobRepository.java'));
 assert.deepEqual(await f.rag.readPlannedCanonicalSource({...input,projectFlowTarget:'GET /api/jobs'}),get);assert.ok(f.rag.getProjectRetrievalCacheStats().hits>0);
});
test('old unanchored edges do not join unrelated functions until refreshed',async()=>{
 const s=planRepositoryIndex(await imported(js),undefined,()=>false).snapshot;
 const old=s.graph.edges.map(({callerLine,...edge})=>edge);
 assert.deepEqual(selectProjectFlowEdges(old).map(e=>e.kind),['literal-request-route','route-handler-import']);
 assert.deepEqual(selectProjectFlowEdges(old,4,'GET /jobs').map(e=>e.kind),['route-handler-import']);
});
test('Spring duplicate mappings refuse a route even when one controller call is unresolved',async()=>{
 const items=[...spring,['src/main/java/demo/DuplicateController.java',`package demo;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.GetMapping;
@RestController
public class DuplicateController {
 @GetMapping("/api/jobs")
 public Object jobs() {
  return null;
 }
}`]];
 const s=planRepositoryIndex(await imported(items),undefined,()=>false).snapshot;
 assert.deepEqual(route(s,'GET /api/jobs'),[]);
 assert.ok(route(s,'POST /api/jobs').length);
});
test('graph input identity survives an unchanged commit, changes with source membership, and rejects corrupted identity',async t=>{
 const {f,p,s}=await testScope(t);assert.equal(s.graph.version,2);assert.match(s.graph.inputHash,/^[a-f0-9]{64}$/);
 const refreshed=planRepositoryIndex(await imported(spring,B),s,()=>true).snapshot;
 assert.equal(refreshed.graph.inputHash,s.graph.inputHash);assert.equal(refreshed.graph.commit,B);assert.deepEqual(refreshed.graph.edges,s.graph.edges);assert.deepEqual(refreshed.entries,s.entries);
 const changed=planRepositoryIndex(await imported(spring.filter(([p])=>!p.endsWith('/JobRepository.java')),B),s,()=>true).snapshot;
 assert.notEqual(changed.graph.inputHash,s.graph.inputHash);assert.ok(!changed.graph.edges.some(e=>e.kind==='java-jpa-entity'));
 const corrupt={...s,graph:{...s.graph,inputHash:'0'.repeat(64)}};f.db.prepare('UPDATE project_repository_snapshots SET manifest_json=? WHERE project_id=?').run(JSON.stringify(corrupt),p.id);
 assert.equal(readScopedProjectGraph(f.db,ids(s)),undefined);
});
