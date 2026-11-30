import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { RAGManager } from '../../../dist-electron/electron/rag/RAGManager.js';

process.env.NATIVELY_CANONICAL_RAG_READ = 'off';
process.env.NATIVELY_RAG_HYBRID_ENABLED = 'on';
process.env.NATIVELY_RAG_LOCAL_RERANK = 'on';

const hit = (id, sourceType = 'personal', score = 0.8) => ({
  source: { id, sourceType, name: `${id}.txt`, metadata: { fileType: 'project' } },
  chunk: { id: `${id}:chunk`, documentId: id, text: 'project update', chunkIndex: 0, metadata: {} },
  score,
});
function makeDb(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE project_knowledge(id TEXT PRIMARY KEY, enabled INTEGER, index_state TEXT);
    CREATE TABLE project_knowledge_sources(project_id TEXT, file_id TEXT);
    INSERT INTO project_knowledge VALUES ('active',1,'Ready'),('disabled',0,'Ready'),('pending',1,'Indexing');
    INSERT INTO project_knowledge_sources VALUES ('active','ready'),('disabled','blocked'),('pending','pending'),('active','shared'),('disabled','shared'),('missing','orphan');`);
  return db;
}
function manager(db, personal = [], meeting = []) {
  const m = Object.create(RAGManager.prototype);
  m.db = db;
  m.queryPlanner = { plan: () => ({ retrievalQuery: 'project update', sources: ['meeting', 'personal-files'], needsDocumentEvidence: true }) };
  m.getSourceManagers = () => ({ modesManager: null, personalKnowledge: null });
  m.getConversationForRetrieval = () => undefined;
  m.compareCanonicalRetrievalIfEnabled = async () => {};
  m.meetingAdapter = { retrieve: async () => meeting };
  m.personalAdapter = { retrieve: async () => personal };
  m.modeAdapter = { retrieve: async () => [] };
  m.knowledgeAdapter = { retrieve: async () => [] };
  m.gateCanonicalResults = results => results;
  m.rerankCanonicalResults = async (_query, results) => results;
  return m;
}
const ids = response => response.results.map(result => result.source.id).sort();
const search = (m, opts = {}) => m.search('project update', {
  selectedSources: ['meeting', 'personal-files'], allowRerank: false, ...opts,
});

test('meeting-only and empty results do not consult project authority', async () => {
  let probes = 0;
  const db = { prepare() { probes++; throw new Error('must not read'); } };
  const m = manager(db, [], [hit('meeting', 'meeting')]);
  assert.deepEqual(ids(await search(m, { selectedSources: ['meeting'] })), ['meeting']);
  assert.deepEqual(ids(await m.readPlannedCanonicalSource({query:'project update',sourceType:'personal'})), []);
  assert.equal(probes, 0);
});

test('mixed results deny disabled, indexing and orphaned sources but keep ready, shared and independent sources', async t => {
  const db = makeDb(t);
  const m = manager(db, ['blocked','pending','orphan','ready','shared','independent'].map(id => hit(id)), [hit('meeting','meeting')]);
  const response = await search(m);
  assert.deepEqual(ids(response), ['independent','meeting','ready','shared']);
  assert.ok(response.pack.items.every(item => !['blocked','pending','orphan'].includes(item.sourceId)));
});

test('authority read failure drops only personal results; strict source reads fail closed', async () => {
  const db = { prepare() { throw new Error('simulated authority failure'); } };
  const m = manager(db, [hit('restricted')], [hit('meeting','meeting')]);
  assert.deepEqual(ids(await search(m)), ['meeting']);
  await assert.rejects(search(m, { failOnSourceError:true }), /availability could not be verified/);
  await assert.rejects(m.readPlannedCanonicalSource({query:'project update',sourceType:'personal'}), /availability could not be verified/);
});

test('general search rechecks revoked source after rerank before top-K and pack release', async t => {
  const db = makeDb(t);
  const m = manager(db, [hit('ready','personal',0.99),hit('blocked','personal',0.98)], [hit('meeting','meeting',0.7)]);
  m.rerankCanonicalResults = async (_q, results) => {
    assert.deepEqual(results.map(r=>r.source.id).sort(), ['meeting','ready']);
    db.prepare("UPDATE project_knowledge SET enabled=0 WHERE id='active'").run();
    return results;
  };
  const response = await search(m, { allowRerank: true, topK:1 });
  assert.deepEqual(ids(response), ['meeting']);
  assert.ok(response.pack.items.every(item=>item.sourceId !== 'ready'));
});

test('planned personal read rechecks revoked source after rerank', async t => {
  const db = makeDb(t);
  const m = manager(db, [hit('ready'),hit('blocked')]);
  m.rerankCanonicalResults = async (_q, results) => {
    assert.deepEqual(results.map(r=>r.source.id), ['ready']);
    db.prepare("UPDATE project_knowledge SET enabled=0 WHERE id='active'").run();
    return results;
  };
  assert.deepEqual(ids(await m.readPlannedCanonicalSource({query:'project update',sourceType:'personal'})), []);
});

test('stored repository locators require current persisted import membership before evidence release', async t => {
  const db = makeDb(t);
  db.exec(`ALTER TABLE project_knowledge_sources ADD COLUMN kind TEXT;
    ALTER TABLE project_knowledge_sources ADD COLUMN owned INTEGER;
    CREATE TABLE project_repository_snapshots(project_id TEXT PRIMARY KEY, manifest_json TEXT);
    UPDATE project_knowledge_sources SET kind='repository', owned=1 WHERE file_id='ready';`);
  const url='https://github.com/example/authority',commit='a'.repeat(40),blob='b'.repeat(40),sourcePath='backend/auth.ts';
  const metadata={repositoryPath:sourcePath,repositoryCommit:commit,repositoryBlob:blob,lineStart:1,lineEnd:3,sourceLocator:`${url}/blob/${commit}/${sourcePath}#L1-L3`};
  const real=hit('ready'),forged=hit('independent');real.chunk.metadata={...metadata};forged.chunk.metadata={...metadata};
  const {repositoryChunkProof}=await import('../../../dist-electron/electron/projects/RepositoryProvenance.js');
  db.exec("CREATE TABLE personal_files(id TEXT PRIMARY KEY, content_hash TEXT, updated_at TEXT); INSERT INTO personal_files VALUES ('ready','fixture-hash','now'),('independent','independent-hash','now')");
  const snapshot={url,commit,restricted:false,entries:[{path:sourcePath,blob,anchorCommit:commit,sourceId:'ready',excerptHash:'c'.repeat(64),indexedContentHash:'fixture-hash',chunkProofs:[repositoryChunkProof(real.chunk.text,metadata)]}]};
  db.prepare('INSERT INTO project_repository_snapshots VALUES (?,?)').run('active',JSON.stringify(snapshot));
  const m=manager(db,[real,forged]);
  const output=await search(m);
  assert.equal(output.results.length,2);
  const selected=output.results.find(r=>r.source.id==='ready').chunk.metadata;
  const unverified=output.results.find(r=>r.source.id==='independent').chunk.metadata;
  assert.equal(selected.repositoryOrigin,'verified-import');assert.equal(selected.sourceLocator,metadata.sourceLocator);
  assert.equal(unverified.repositoryOrigin,'user-supplied-or-unverified');assert.equal(unverified.repositoryCommit,undefined);assert.equal(unverified.sourceLocator,undefined);
  assert.deepEqual(forged.chunk.metadata,metadata,'do not mutate shared storage/cached result');
});

test('deleted or modified personal rows cannot release a previously obtained result after rerank', async t => {
  const db=makeDb(t);
  db.exec("CREATE TABLE personal_files(id TEXT PRIMARY KEY, content_hash TEXT, updated_at TEXT); INSERT INTO personal_files VALUES ('ready','old','now'),('shared','old','now')");
  const modified=hit('ready'),deleted=hit('shared');for(const h of [modified,deleted])h.source.metadata.contentHash='old';
  const m=manager(db,[modified,deleted],[hit('meeting','meeting')]);
  m.rerankCanonicalResults=async(_q,results)=>{db.prepare("UPDATE personal_files SET content_hash='new' WHERE id='ready'").run();db.prepare("DELETE FROM personal_files WHERE id='shared'").run();return results;};
  assert.deepEqual(ids(await search(m,{allowRerank:true})),['meeting']);
});

test('source-change epoch rejects a non-cached planned read parked across a source mutation', async t => {
  const {noteSourceChange}=await import('../../../dist-electron/electron/personalKnowledge/SourceChangeEpoch.js');
  const db=makeDb(t),m=manager(db,[hit('ready')]);
  m.rerankCanonicalResults=async(_q,results)=>{noteSourceChange();return results;};
  await assert.rejects(m.readPlannedCanonicalSource({query:'project update',sourceType:'personal'}),/source changed during retrieval/);
});
