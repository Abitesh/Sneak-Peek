import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { ProjectKnowledgeManager } from '../../../dist-electron/electron/projects/ProjectKnowledgeManager.js';
import { PersonalKnowledgeManager } from '../../../dist-electron/electron/personalKnowledge/PersonalKnowledgeManager.js';
import { CanonicalRagStorage } from '../../../dist-electron/electron/rag/canonical/CanonicalRagStorage.js';
import { installCanonicalRagSchema } from '../../../dist-electron/electron/rag/canonical/CanonicalRagSchema.js';
import { importPublicGitHubProject } from '../../../dist-electron/electron/projects/GitHubProjectImporter.js';
async function importFixture(repo, entries, revision='a'.repeat(40)) {
 const url=`https://github.com/example/${repo}`,tree='c'.repeat(40);
 const blobs=entries.map(([path,text])=>{const bytes=Buffer.from(text);return {path,bytes,size:bytes.length,sha:createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),type:'blob',mode:'100644'};});
 return importPublicGitHubProject(url,{fetch:async request=>{const blob=blobs.find(e=>request.endsWith('/git/blobs/'+e.sha));return new Response(JSON.stringify(request.includes('/commits/')?{sha:revision,commit:{tree:{sha:tree}}}:request.includes('/git/trees/')?{sha:tree,tree:blobs.map(({bytes,...e})=>e)}:blob?{sha:blob.sha,encoding:'base64',content:blob.bytes.toString('base64')}:{name:repo,full_name:`example/${repo}`,default_branch:'main',private:false,visibility:'public'}));}});
}
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sneak-project-'));const db=new Database(path.join(dir,'test.db'));db.pragma('foreign_keys=ON');PersonalKnowledgeManager.instance=null;const files=PersonalKnowledgeManager.getInstance(db);installCanonicalRagSchema(db);const projects=new ProjectKnowledgeManager(db,files);return{dir,db,files,projects,close(){db.close();PersonalKnowledgeManager.instance=null;fs.rmSync(dir,{recursive:true,force:true});}};}

import {readRepositoryProvenance,constrainRepositoryMetadata} from '../../../dist-electron/electron/projects/RepositoryProvenance.js';
import {planRepositoryIndex} from '../../../dist-electron/electron/projects/RepositoryIndexPlan.js';
import {ProjectRetrievalCache} from '../../../dist-electron/electron/rag/ProjectRetrievalCache.js';
function canonical(f,id,text){
 const storage=new CanonicalRagStorage(f.db);const doc=storage.createDocument({sourceType:'personal',sourceId:id,name:id,fileType:'project'});
 const rev=storage.createRevision({documentId:doc.id,contentHash:createHash('sha256').update(text).digest('hex'),extractionVersion:'fixture',chunkingVersion:'fixture',normalizationVersion:'fixture'});
 storage.replaceChunks(doc.id,rev.id,[{chunkIndex:0,text}]);storage.setStatus(doc.id,rev.id,'READY',{chunkCount:1,embeddedChunkCount:0});storage.activateRevision(doc.id,rev.id);return {storage,doc,rev};
}
const rows=(f,id)=>f.db.prepare('SELECT id,text,metadata_json FROM personal_file_chunks WHERE file_id=? ORDER BY chunk_index').all(id);

test('verified locators bind exact excerpt text and line range, not only repository membership',async()=>{
 const f=fixture();try{
 const imported=await importFixture('proof',[['backend/main.ts','export function violet() {\n return 42;\n}']]);
 const p=await f.projects.save({name:'Proof',repositoryUrl:imported.repositoryUrl},imported);
 const entry=f.projects.repositorySnapshot(p.id).entries[0],row=rows(f,entry.sourceId)[0],meta=JSON.parse(row.metadata_json),authority=readRepositoryProvenance(f.db,entry.sourceId);
 assert.equal(constrainRepositoryMetadata(meta,authority,row.text).repositoryOrigin,'verified-import');
 for(const [changed,text] of [[{...meta,lineEnd:5000},row.text],[meta,row.text+'\nforged'],[{...meta,columnStart:2},row.text]]){
  const invalid=constrainRepositoryMetadata(changed,authority,text);assert.equal(invalid.repositoryOrigin,'user-supplied-or-unverified');assert.equal(invalid.sourceLocator,undefined);
 }
 const old={...authority,entry:{...entry}};delete old.entry.chunkProofs;
 assert.equal(constrainRepositoryMetadata(meta,old,row.text).sourceLocator,undefined);
 }finally{f.close();}
});
test('managed excerpt with altered text or locator is not returned as an ordinary user note',async()=>{
 const f=fixture();try{
 const imported=await importFixture('proof',[['backend/main.ts','const violet_original = true;']]);
 const p=await f.projects.save({name:'Proof',repositoryUrl:imported.repositoryUrl},imported),entry=f.projects.repositorySnapshot(p.id).entries[0];
 assert.ok(f.files.search('violet_original',8,[entry.sourceId]).length);
 f.db.prepare('UPDATE personal_file_chunks SET text=? WHERE file_id=?').run('violet_forged_canary',entry.sourceId);
 assert.deepEqual(f.files.search('violet_forged_canary',8,[entry.sourceId]),[]);
 assert.deepEqual(f.files.searchRelevant('Proof implementation',8,'project',[entry.sourceId]),[]);
 }finally{f.close();}
});
test('corrupted prior immutable anchor is never recycled into a newly verified snapshot',async()=>{
 const imported=await importFixture('proof',[['backend/main.ts','const violet = 42;']]);
 const previous=planRepositoryIndex(imported,undefined,()=>false).snapshot;
 previous.entries[0].anchorCommit='f'.repeat(40);
 const next=planRepositoryIndex({...imported,commit:'b'.repeat(40)},previous,()=>true);
 assert.notEqual(next.entries[0].entry.sourceId,previous.entries[0].sourceId);assert.equal(next.entries[0].entry.anchorCommit,'b'.repeat(40));assert.equal(next.entries[0].reuse,false);
});
test('changed repository copy retires both read paths and preserves history for verified repair',async()=>{
 const f=fixture();try{
 const imported=await importFixture('proof',[['backend/main.ts','const violet_original = true;']]);
 const p=await f.projects.save({name:'Proof',repositoryUrl:imported.repositoryUrl},imported),entry=f.projects.repositorySnapshot(p.id).entries[0];
 const {storage,doc,rev}=canonical(f,entry.sourceId,'violet_original');const file=f.files.getFile(entry.sourceId);
 fs.appendFileSync(file.filePath,'\nforged text');let indexCalls=0;f.files.ragManager={indexDocument:async()=>{indexCalls++;return{status:'ready'};},setIndexStatus:()=>{}};
 await assert.rejects(f.files.reindexStoredFile(entry.sourceId),/Refresh GitHub/);assert.equal(indexCalls,0);
 assert.equal(f.projects.get(p.id).indexState,'Failed');assert.equal(f.projects.isSourceAvailable(entry.sourceId),false);
 assert.equal(storage.readDocument(doc.id).currentRevisionId,null);assert.ok(storage.readRevision(rev.id));assert.deepEqual(rows(f,entry.sourceId),[]);
 await f.projects.save({...p},imported);assert.equal(f.projects.get(p.id).indexState,'Ready');assert.ok(f.files.search('violet_original',8,[entry.sourceId]).length);
 }finally{f.close();}
});
test('explicit project deletion purges current and newly retired owned canonical history; shared and independent remain',async()=>{
 const f=fixture();try{
 const one=await importFixture('proof',[['backend/main.ts','const violet_old = true;']]);
 const p=await f.projects.save({name:'Proof',repositoryUrl:one.repositoryUrl},one),old=f.projects.repositorySnapshot(p.id).entries[0];
 const prior=canonical(f,old.sourceId,'violet_old');
 const two=await importFixture('proof',[['backend/main.ts','const violet_new = true;']],'b'.repeat(40));
 await f.projects.save({...p},two);const current=f.projects.repositorySnapshot(p.id).entries[0];const active=canonical(f,current.sourceId,'violet_new');
 assert.ok(prior.storage.readRevision(prior.rev.id),'refresh retains history');
 const original=path.join(f.dir,'independent.txt'),sharedPath=path.join(f.dir,'shared.txt');fs.writeFileSync(original,'independent amber');fs.writeFileSync(sharedPath,'shared amber');
 const independent=await f.files.ingestFile(original,'project'),shared=await f.files.ingestFile(sharedPath,'project');const other=await f.projects.save({name:'Other'});
 f.projects.attach(p.id,independent.id,false);f.projects.attach(p.id,shared.id,true);f.projects.attach(other.id,shared.id,false);
 const ind=canonical(f,independent.id,'independent amber'),sh=canonical(f,shared.id,'shared amber');
 f.projects.remove(p.id);assert.equal(prior.storage.readDocument(prior.doc.id),null);assert.equal(active.storage.readDocument(active.doc.id),null);assert.equal(prior.storage.readRevision(prior.rev.id),null);assert.equal(active.storage.readRevision(active.rev.id),null);
 assert.ok(ind.storage.readDocument(ind.doc.id));assert.ok(sh.storage.readDocument(sh.doc.id));assert.ok(f.files.getFile(independent.id));assert.ok(f.files.getFile(shared.id));assert.ok(fs.existsSync(original));assert.ok(fs.existsSync(sharedPath));
 f.projects.remove(other.id);assert.equal(sh.storage.readDocument(sh.doc.id),null);assert.ok(ind.storage.readDocument(ind.doc.id));assert.ok(fs.existsSync(sharedPath));
 }finally{f.close();}
});
test('failed application-copy unlink is durable and retried on manager recreation after revocation',async()=>{
 const f=fixture();try{
 const p=await f.projects.save({name:'Cleanup',description:'violet cleanup'}),file=f.files.getFile(p.id),c=canonical(f,p.id,'violet cleanup');
 const original=f.files.purgeStoredCopy.bind(f.files);f.files.purgeStoredCopy=()=>{throw new Error('synthetic filesystem failure');};
 assert.throws(()=>f.projects.remove(p.id),/cleanup is pending/);assert.equal(f.projects.get(p.id),undefined);assert.equal(c.storage.readDocument(c.doc.id),null);assert.equal(f.files.getFile(p.id),null);assert.ok(fs.existsSync(file.filePath));
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM project_pending_cleanup').get().n,1);
 f.files.purgeStoredCopy=original;new ProjectKnowledgeManager(f.db,f.files);assert.equal(fs.existsSync(file.filePath),false);assert.equal(f.db.prepare('SELECT count(*) AS n FROM project_pending_cleanup').get().n,0);
 }finally{f.close();}
});
test('status mapping uses injected database, not global runtime singleton',async()=>{
 const f=fixture();try{const p=await f.projects.save({name:'Local connection'});
 f.db.exec('CREATE TABLE IF NOT EXISTS rag_index_status(source_type TEXT, document_id TEXT,status TEXT)');
 f.db.prepare('INSERT INTO rag_index_status (source_type,document_id,status) VALUES (?,?,?)').run('personal',p.id,'FAILED');
 assert.equal(f.files.getFile(p.id).ragIndexStatus,'FAILED');assert.equal(f.projects.isSourceAvailable(p.id),false);
 }finally{f.close();}
});
test('cache identity changes when persisted manifest authority changes without project revision bump',async()=>{
 const f=fixture();try{const imported=await importFixture('proof',[['backend/main.ts','const violet = 42;']]);
 const p=await f.projects.save({name:'Proof',repositoryUrl:imported.repositoryUrl},imported),snapshot=f.projects.repositorySnapshot(p.id),id=snapshot.entries[0].sourceId;
 const cache=new ProjectRetrievalCache(f.db);try{const before=cache.key([id],'same');assert.ok(before);cache.put(before,['old']);
 snapshot.entries[0].anchorCommit='f'.repeat(40);f.db.prepare('UPDATE project_repository_snapshots SET manifest_json=? WHERE project_id=?').run(JSON.stringify(snapshot),p.id);
 const after=cache.key([id],'same');assert.ok(after);assert.notEqual(after,before);assert.equal(cache.get(after),undefined);
 }finally{cache.dispose();}
 }finally{f.close();}
});
