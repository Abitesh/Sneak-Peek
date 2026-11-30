import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import Database from 'better-sqlite3';
import { PersonalKnowledgeManager } from '../../../dist-electron/electron/personalKnowledge/PersonalKnowledgeManager.js';
import { CanonicalRagStorage } from '../../../dist-electron/electron/rag/canonical/CanonicalRagStorage.js';
import { installCanonicalRagSchema } from '../../../dist-electron/electron/rag/canonical/CanonicalRagSchema.js';
import { ProjectKnowledgeManager } from '../../../dist-electron/electron/projects/ProjectKnowledgeManager.js';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const recognized='[Page 1]\n[Local OCR transcription — may contain recognition errors]\nViolet leases keep dispatch jobs safe.';
function fixture() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sp-ocr-110-')), dbPath=path.join(dir,'test.db');
  let db,files;
  function open(){db=new Database(dbPath);db.pragma('foreign_keys = ON');PersonalKnowledgeManager.instance=null;files=PersonalKnowledgeManager.getInstance(db);installCanonicalRagSchema(db);return files;}
  open();return {dir,get db(){return db;},get files(){return files;},reopen(){db.close();return open();},close(){db.close();PersonalKnowledgeManager.instance=null;fs.rmSync(dir,{recursive:true,force:true});}};
}
// A completed OCR record is seeded here to test persistence independently of
// OCR tool availability. Actual recognition is checked in a separate fixture.
function seedCompletedOcr(f) {
  const id='pfile_ocr_110', original=path.join(f.dir,'original.pdf'), stored=path.join(f.dir,'personal-files',`${id}.pdf`);
  const bytes=Buffer.from('%PDF-1.4\nsynthetic source identity');fs.writeFileSync(original,bytes);fs.writeFileSync(stored,bytes);
  f.db.prepare(`INSERT INTO personal_files(id,file_name,file_path,mime_type,size_bytes,content_hash,created_at,updated_at,file_type,page_count,extracted_page_count,local_ocr_text) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,'original.pdf',stored,'application/pdf',bytes.length,digest(bytes),'2026-11-30','2026-11-30','general',1,1,recognized);
  return {id,original,stored};
}
function canonicalFixture(db,id) {
  const storage=new CanonicalRagStorage(db),document=storage.createDocument({sourceType:'personal',sourceId:id,name:'Fixture'});
  const revision=storage.createRevision({documentId:document.id,contentHash:'ocr-fixture',extractionVersion:'fixture',chunkingVersion:'fixture',normalizationVersion:'fixture'});
  storage.replaceChunks(document.id,revision.id,[{chunkIndex:0,text:recognized}]);
  storage.setStatus(document.id,revision.id,'READY',{chunkCount:1,embeddedChunkCount:0});storage.activateRevision(document.id,revision.id);
  return {storage,document,revision};
}
test('completed OCR persists across reopen, reindex uses the exact saved page text, deletion preserves the original',async()=>{
  const f=fixture();try{
    const {id,stored,original}=seedCompletedOcr(f);f.reopen();let observed;
    f.files.setRAGManager({indexDocument:async input=>{observed=input;return {status:'ready'};}});
    await f.files.reindexStoredFile(id);
    assert.equal(observed.content,recognized);assert.equal(observed.pageCount,1);assert.equal(observed.extractedPageCount,1);
    assert.equal(observed.filePath,stored);assert.equal(f.files.getStoredFilePreview(id),recognized);
    assert.ok(!('local_ocr_text' in f.files.getFile(id)),'never expose raw OCR in renderer metadata');
    assert.equal(f.files.deleteFile(id,true),true);assert.ok(!fs.existsSync(stored));assert.ok(fs.existsSync(original));
    assert.equal(f.db.prepare('SELECT local_ocr_text FROM personal_files WHERE id=?').get(id),undefined);
  }finally{f.close();}
});
test('modified stored OCR bytes revoke old lexical and canonical evidence before refusing reindex',async()=>{
  const f=fixture();try{
    const {id,stored}=seedCompletedOcr(f),{storage,document,revision}=canonicalFixture(f.db,id);
    f.db.prepare('INSERT INTO personal_file_chunks(id,file_id,chunk_index,text,start_char,end_char) VALUES(?,?,?,?,?,?)').run('ocr-legacy',id,0,recognized,0,recognized.length);
    assert.equal(storage.searchLexical('violet',{sourceType:'personal',limit:3}).length,1);
    fs.writeFileSync(stored,'different bytes');let calls=0,status;
    f.files.setRAGManager({indexDocument:async()=>{calls++;return {status:'ready'};},setIndexStatus:(_family,_id,value)=>{status=value;}});
    await assert.rejects(f.files.reindexStoredFile(id),/Remove and re-upload/);
    assert.equal(calls,0);assert.equal(status,'FAILED');assert.ok(storage.readDocument(document.id).deletedAt);
    assert.equal(storage.searchLexical('violet',{sourceType:'personal',limit:3}).length,0);
    assert.equal(f.files.search('violet').length,0);assert.ok(storage.readRevision(revision.id),'logical revocation retains history');
  }finally{f.close();}
});
test('concurrent duplicate uploads report the actual creator and preserve independent ownership',async()=>{
  const f=fixture();try{
    const original=path.join(f.dir,'notes.txt');fs.writeFileSync(original,'Violet dispatch notes.');
    const [independent,attached]=await Promise.all([f.files.ingestFileWithOwnership(original),f.files.ingestFileWithOwnership(original,'project')]);
    assert.equal(independent.created,true);assert.equal(attached.created,false);assert.equal(independent.file.id,attached.file.id);
    assert.equal(f.files.listFiles().length,1);assert.equal(fs.readFileSync(independent.file.filePath,'utf8'),'Violet dispatch notes.');
    const projects=new ProjectKnowledgeManager(f.db,f.files);const project=await projects.save({name:'Violet'});
    projects.attach(project.id,attached.file.id,attached.created);projects.remove(project.id);
    assert.ok(f.files.getFile(independent.file.id));assert.ok(fs.existsSync(original));
    f.files.deleteFile(independent.file.id,true);const replacement=await f.files.ingestFile(original);
    assert.notEqual(replacement.id,independent.file.id,'retired source identity is never silently reused');
  }finally{f.close();}
});
test('a thrown indexing operation revokes partial canonical evidence and cleans only its application copy',async()=>{
  const f=fixture();try{
    const original=path.join(f.dir,'broken.txt');fs.writeFileSync(original,'Violet dispatch note.');let id,copy,canonical;
    f.files.setRAGManager({setIndexStatus(){},indexDocument:async input=>{
      id=input.documentId;copy=f.files.getFile(id).filePath;canonical=canonicalFixture(f.db,id);throw Error('fixture indexing failed');
    }});
    await assert.rejects(f.files.ingestFile(original),/fixture indexing failed/);
    assert.ok(id);assert.equal(f.files.getFile(id),null);assert.ok(!fs.existsSync(copy));assert.ok(fs.existsSync(original));
    assert.ok(canonical.storage.readDocument(canonical.document.id).deletedAt);
    assert.equal(canonical.storage.searchLexical('violet',{sourceType:'personal',limit:3}).length,0);
  }finally{f.close();}
});
