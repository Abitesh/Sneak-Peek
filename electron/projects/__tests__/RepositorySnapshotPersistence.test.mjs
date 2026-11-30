import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {ProjectKnowledgeManager} from '../../../dist-electron/electron/projects/ProjectKnowledgeManager.js';
import {PersonalKnowledgeManager} from '../../../dist-electron/electron/personalKnowledge/PersonalKnowledgeManager.js';
import {installCanonicalRagSchema} from '../../../dist-electron/electron/rag/canonical/CanonicalRagSchema.js';
import {unavailableProjectSourceIds} from '../../../dist-electron/electron/projects/ProjectSourceAvailability.js';
import {importAuthorizedGitHubProject} from '../../../dist-electron/electron/projects/GitHubProjectImporter.js';
const URL='https://github.com/example/private-index',A='a'.repeat(40),B='b'.repeat(40),T='c'.repeat(40);
const auth={token:'github_pat_'+ 'fixture_'.repeat(6),allowStoredCopy:true,allowConfiguredProviders:true};
async function imported(commit,items){const blobs=items.map(([path,text])=>{const bytes=Buffer.from(text);return{path,bytes,size:bytes.length,sha:createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),mode:'100644',type:'blob'};});return importAuthorizedGitHubProject(URL,auth,{fetch:async url=>{const e=blobs.find(e=>url.endsWith('/'+e.sha));return new Response(JSON.stringify(url.includes('/commits/')?{sha:commit,commit:{tree:{sha:T}}}:url.includes('/git/trees/')?{sha:T,tree:blobs.map(({bytes,...b})=>b)}:e?{sha:e.sha,encoding:'base64',content:e.bytes.toString('base64')}:{name:'private-index',full_name:'example/private-index',default_branch:'main',private:true,visibility:'private'}));}});}
const first=[['README.md','Stable lavender implementation overview.'],['api/routes.ts','export const old_route_canary = 1;'],['db/schema.sql','CREATE TABLE removed_table_canary (id INT);']];
const second=[first[0],['api/routes.ts','export const new_route_canary = 2;']];
test('native SQLite project refresh persists unchanged source and chunk identity across reopen and revokes obsolete evidence',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sneak-incremental-'));let db,files,projects;
 function open(){db=new Database(path.join(dir,'test.db'));PersonalKnowledgeManager.instance=null;files=PersonalKnowledgeManager.getInstance(db);installCanonicalRagSchema(db);projects=new ProjectKnowledgeManager(db,files);}
 const input={name:'Private Index',repositoryUrl:URL};
 try{open();const p=await projects.save(input,await imported(A,first));const before=projects.repositorySnapshot(p.id);assert.equal(before.entries.length,3);const stable=before.entries.find(e=>e.path==='README.md');const oldIds=before.entries.filter(e=>e.path!=='README.md').map(e=>e.sourceId);const chunks=()=>db.prepare('SELECT id,text,metadata_json FROM personal_file_chunks WHERE file_id=? ORDER BY chunk_index').all(stable.sourceId);const initialChunks=chunks();assert.ok(initialChunks.length);const updated=files.getFile(stable.sourceId).updatedAt;db.close();db=undefined;open();assert.deepEqual(projects.repositorySnapshot(p.id),before);
 const next=await projects.save({...input,id:p.id},await imported(B,second));assert.equal(next.indexState,'Ready');assert.equal(projects.repositorySnapshot(p.id).commit,B);assert.deepEqual(chunks(),initialChunks);assert.equal(files.getFile(stable.sourceId).updatedAt,updated);assert.ok(oldIds.every(id=>!files.getFile(id)));assert.ok(projects.isManagedRepositorySource(stable.sourceId));assert.ok(projects.isManagedRepositorySource(p.id));assert.throws(()=>projects.attach(p.id,stable.sourceId),/cannot be attached/);
 projects.markRepositoryAccessLost(p.id);assert.equal(projects.get(p.id).enabled,false);assert.ok(unavailableProjectSourceIds(db).has(stable.sourceId));assert.throws(()=>projects.setEnabled(p.id,true),/authorized/);assert.equal(files.search('lavender',8,[stable.sourceId]).length,0);assert.equal(files.searchRelevant('lavender',8,'project',[stable.sourceId]).length,0);await projects.save({...input,id:p.id,enabled:true},await imported(B,second));assert.equal(projects.repositorySnapshot(p.id).accessRevoked,undefined);assert.equal(projects.isSourceAvailable(stable.sourceId),true);assert.ok(files.search('lavender',8,[stable.sourceId]).length);projects.remove(p.id);assert.equal(files.getFile(stable.sourceId),null);assert.equal(projects.repositorySnapshot(p.id),undefined);
 }finally{db?.close();PersonalKnowledgeManager.instance=null;fs.rmSync(dir,{recursive:true,force:true});}
});
test('deleting a project does not delete a pre-existing independently uploaded source',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sneak-independent-'));const db=new Database(path.join(dir,'test.db'));PersonalKnowledgeManager.instance=null;const files=PersonalKnowledgeManager.getInstance(db);installCanonicalRagSchema(db);const projects=new ProjectKnowledgeManager(db,files);
 try{const original=path.join(dir,'independent.txt');fs.writeFileSync(original,'Independent lavender project notes.');const independent=await files.ingestFile(original,'project');const p=await projects.save({name:'Independent'});projects.attach(p.id,independent.id,false);projects.remove(p.id);assert.ok(files.getFile(independent.id));assert.ok(fs.existsSync(original));assert.ok(files.search('lavender',8,[independent.id]).length);}finally{db.close();PersonalKnowledgeManager.instance=null;fs.rmSync(dir,{recursive:true,force:true});}
});
