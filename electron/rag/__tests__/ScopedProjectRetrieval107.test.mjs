import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { installCanonicalRagSchema } from '../../../dist-electron/electron/rag/canonical/CanonicalRagSchema.js';
import { CanonicalRagStorage } from '../../../dist-electron/electron/rag/canonical/CanonicalRagStorage.js';
import { CanonicalRagReadService } from '../../../dist-electron/electron/rag/canonical/CanonicalRagReadService.js';
import { ProjectRetrievalCache } from '../../../dist-electron/electron/rag/ProjectRetrievalCache.js';
import { noteSourceChange } from '../../../dist-electron/electron/personalKnowledge/SourceChangeEpoch.js';
import { RAGManager } from '../../../dist-electron/electron/rag/RAGManager.js';

function fixture(t) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  installCanonicalRagSchema(db);
  db.exec(`CREATE TABLE personal_files(id TEXT PRIMARY KEY,content_hash TEXT,updated_at TEXT,file_type TEXT);
    CREATE TABLE project_knowledge(id TEXT PRIMARY KEY,enabled INTEGER,revision INTEGER,index_state TEXT);
    CREATE TABLE project_knowledge_sources(project_id TEXT,file_id TEXT);
    INSERT INTO project_knowledge VALUES ('p',1,1,'Ready');`);
  const storage = new CanonicalRagStorage(db);
  t.after(() => db.close());
  function seed(id, text, ownerId='owner') {
    const doc = storage.createDocument({sourceType:'personal',sourceId:id,name:id,fileType:'project',ownerId,scopeId:'scope'});
    const rev = storage.createRevision({documentId:doc.id,contentHash:'h-'+id,extractionVersion:'e',chunkingVersion:'c',normalizationVersion:'n'});
    storage.replaceChunks(doc.id,rev.id,[{chunkIndex:0,text,sourceLocator:id}]);
    storage.setStatus(doc.id,rev.id,'EMBEDDING');
    storage.setStatus(doc.id,rev.id,'READY',{chunkCount:1,embeddedChunkCount:0});
    storage.activateRevision(doc.id,rev.id);
    db.prepare('INSERT INTO personal_files VALUES (?,?,?,?)').run(id,'h-'+id,'now','project');
    db.prepare('INSERT INTO project_knowledge_sources VALUES (?,?)').run('p',id);
    return {document:storage.readDocumentBySource('personal',id),chunk:storage.readChunks(rev.id)[0],score:-1};
  }
  return {db,storage,seed};
}

test('scoped project keyword search excludes question-word-only decoys and unauthorized exact match',t=>{
  const {storage,seed}=fixture(t);
  seed('target','violet leases lock dispatch jobs');
  for(let i=0;i<6;i++)seed('decoy'+i,'what is the how the system and the');
  seed('unauthorized','violet leases violet leases');
  const options={sourceType:'personal',fileType:'project',sourceIds:['target',...Array.from({length:6},(_,i)=>'decoy'+i)],limit:20};
  const hits=storage.searchLexical('What is the how the violet leases?',options);
  assert.deepEqual(hits.map(h=>h.document.sourceId),['target']);
  assert.deepEqual(storage.searchLexical('what is the?',options),[]);
});

test('scoped project candidate pool includes both ranked channels without duplicate chunks',async t=>{
  process.env.NATIVELY_RAG_RRF_FUSION='off';
  const {seed}=fixture(t);
  const lexical=Array.from({length:4},(_,i)=>seed('l'+i,'keyword '+i));
  const vector=[seed('v0','semantic match'),seed('v1','another semantic match'),lexical[0]].map(h=>({...h,distance:0.2}));
  const service=new CanonicalRagReadService({searchLexical:()=>lexical,searchVector:()=>vector});
  const result=await service.readSource({query:'keyword',sourceType:'personal',fileType:'project',sourceIds:[...lexical,...vector].map(h=>h.document.sourceId),limit:4,queryEmbedding:[1,0],embeddingSpaceId:'space',fallback:async()=>assert.fail('unexpected fallback')});
  assert.deepEqual(result.results.slice(0,4).map(h=>h.source.id),['l0','v0','l1','v1']);
  assert.equal(new Set(result.results.map(h=>h.chunk.id)).size,6);
  assert.equal(result.results[0].semanticScore,-0.2);
  assert.equal(result.results[1].lexicalScore,undefined);
});

test('project cache changes when canonical readiness changes without changing revision identity',t=>{
  const {db,seed}=fixture(t); const h=seed('file','lease');
  const cache=new ProjectRetrievalCache(db);t.after(()=>cache.dispose());
  const key=cache.key(['file'],['same query']);assert.ok(key);cache.put(key,['old']);
  assert.deepEqual(cache.get(key),['old']);
  db.prepare("UPDATE rag_canonical_index_status SET status='FAILED' WHERE revision_id=?").run(h.chunk.revisionId);
  const changed=cache.key(['file'],['same query']);assert.ok(changed);assert.notEqual(changed,key);assert.equal(cache.get(changed),undefined);
});

test('source epoch prevents in-flight old cache keys from being reused',t=>{
  const {db,seed}=fixture(t);seed('file','lease');const cache=new ProjectRetrievalCache(db);t.after(()=>cache.dispose());
  const key=cache.key(['file'],['query']);assert.ok(key);noteSourceChange();cache.put(key,['late']);
  assert.notEqual(cache.key(['file'],['query']),key);assert.equal(cache.get(cache.key(['file'],['query'])),undefined);
});

test('orphaned project source is not a cacheable independent project file',t=>{
  const {db,seed}=fixture(t);seed('file','lease');const cache=new ProjectRetrievalCache(db);t.after(()=>cache.dispose());
  db.prepare("DELETE FROM project_knowledge WHERE id='p'").run();
  assert.equal(cache.isAvailable(['file']),false);assert.equal(cache.key(['file'],['query']),undefined);
});

function manager(db, hits) {
  const m=Object.create(RAGManager.prototype);m.db=db;
  m.getSourceManagers=()=>({modesManager:null,personalKnowledge:null});
  m.personalAdapter={retrieve:async()=>hits};m.compareCanonicalRetrievalIfEnabled=async()=>{};
  m.rerankCanonicalResults=async(_q,results)=>results;
  m.gateCanonicalResults=results=>results.filter(h=>h.chunk.text!=='reject');
  return m;
}
const hit=(id,score,text,ownerId='owner')=>({source:{id,sourceType:'personal',name:id,metadata:{fileType:'project',ownerId,scopeId:'scope'}},chunk:{id:id+':chunk',documentId:id,text,chunkIndex:0,metadata:{}},score});
test('bounded project pool admits the relevant lower ranked candidate before final top-K',async t=>{
  process.env.NATIVELY_CANONICAL_RAG_READ='off';process.env.NATIVELY_RAG_LOCAL_RERANK='on';
  const {db,seed}=fixture(t);seed('wrong','reject');seed('right','lease');
  const m=manager(db,[hit('wrong',0.99,'reject'),hit('right',0.8,'lease')]);
  t.after(()=>m.projectReadCache?.dispose());
  const r=await m.readPlannedCanonicalSource({query:'lease',sourceType:'personal',projectFilesOnly:true,projectFileIds:['wrong','right'],limit:1});
  assert.deepEqual(r.results.map(h=>h.source.id),['right']);
});

test('partial mode prewarm clears previous active canonical revision without embedding',async t=>{
  const {ModeHybridRetriever}=await import('../../../dist-electron/electron/services/modes/ModeHybridRetriever.js');
  const {db,storage}=fixture(t);
  const doc=storage.createDocument({sourceType:'mode',sourceId:'partial',name:'partial.pdf',scopeId:'mode'});
  const rev=storage.createRevision({documentId:doc.id,contentHash:'old',extractionVersion:'e',chunkingVersion:'c',normalizationVersion:'n'});
  storage.replaceChunks(doc.id,rev.id,[{chunkIndex:0,text:'old violet evidence'}]);
  storage.setStatus(doc.id,rev.id,'EMBEDDING');storage.setStatus(doc.id,rev.id,'READY',{chunkCount:1});storage.activateRevision(doc.id,rev.id);
  const m=Object.create(ModeHybridRetriever.prototype);m.db=db;m.embeddingPipeline={getActiveSpaceKey:()=>null};m.getIndexState=()=>({status:'ready',fileHash:'old',embeddingSpace:null});
  let cleared=false,status;m.vectorStore={deleteModeReferenceEmbeddingsForFile:()=>{cleared=true;}};m.persistChunks=(_id,chunks)=>assert.deepEqual(chunks,[]);m.updateIndexState=(_id,_hash,_count,state)=>{status=state;};
  await m.indexFileInner({id:'partial',modeId:'mode',fileName:'partial.pdf',content:'[Page 1]\nReadable text but page 2 is missing from extraction.',pageCount:2,extractedPageCount:1});
  assert.equal(cleared,true);assert.equal(status,'ocr_required');assert.equal(storage.readDocumentBySource('mode','partial').currentRevisionId,null);
});
