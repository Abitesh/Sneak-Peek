import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
test('document OCR consent is wired to native selected My Files, project and profile uploads, not background reindex',()=>{
 const personal=read('electron/personalKnowledge/person1Ipc.ts'),projects=read('electron/projects/projectKnowledgeIpc.ts'),ipc=read('electron/ipcHandlers.ts'),manager=read('electron/personalKnowledge/PersonalKnowledgeManager.ts');
 assert.match(personal,/ingestFile\(filePath,'general',requestLocalDocumentOcr\)/);
 assert.match(projects,/ingestFileWithOwnership\(paths\[i\],'project',requestLocalDocumentOcr\)/);
 assert.match(projects,/ingestFileWithOwnership\(selected\.filePaths\[0\],'project',requestLocalDocumentOcr\)/);
 assert.match(ipc,/ingestDocument\(resolvedPath, DocType\.RESUME, requestLocalDocumentOcr\)/);
 assert.match(ipc,/ingestDocument\(resolvedPath, DocType\.JD, requestLocalDocumentOcr\)/);
 const reindex=manager.slice(manager.indexOf('async reindexStoredFile'),manager.indexOf('listFiles():',manager.indexOf('async reindexStoredFile')));
 assert.match(reindex,/readStoredOcr\(id,file\.filePath\)/);assert.doesNotMatch(reindex,/requestPdfOcr|recoverLocalPdfPages/);
 assert.match(personal,/deleteFile\(fileId,true\)/);
});
test('real partial PDF asks for consent once; declining cannot publish a My Files or Profile record',async()=>{
 // Actual pdf-parse and native SQLite on the normal Electron test runtime.
 // No OCR binaries or provider credentials are needed for the declined path.
 const {syntheticPdf}=await import('./syntheticDocuments.mjs');
 const {default:Database}=await import('better-sqlite3');
 const {PersonalKnowledgeManager}=await import('../../../dist-electron/electron/personalKnowledge/PersonalKnowledgeManager.js');
 const {KnowledgeOrchestrator}=await import('../../../dist-electron/premium/electron/knowledge/KnowledgeOrchestrator.js');
 const {KnowledgeDatabaseManager}=await import('../../../dist-electron/premium/electron/knowledge/KnowledgeDatabaseManager.js');
 const {DocType}=await import('../../../dist-electron/premium/electron/knowledge/types.js');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sp-ocr-surface-')),db=new Database(path.join(dir,'fixture.db'));
 let profileDb;try{
  const pdf=path.join(dir,'partial.pdf');fs.writeFileSync(pdf,syntheticPdf(['Violet dispatch notes.','']));
  PersonalKnowledgeManager.instance=null;const manager=PersonalKnowledgeManager.getInstance(db);
  let personalConsent=0;await assert.rejects(manager.ingestFile(pdf,'project',async()=>{personalConsent++;return false;}),/no readable text/i);
  assert.equal(personalConsent,1);assert.equal(manager.listFiles().length,0);assert.ok(fs.existsSync(pdf));
  profileDb=new KnowledgeDatabaseManager(new Database(':memory:'));profileDb.initializeSchema();
  const orchestrator=new KnowledgeOrchestrator(profileDb);let profileConsent=0,providerCalls=0;
  orchestrator.setGenerateContentFn(async()=>{providerCalls++;throw Error('declined partial document must not reach provider');});
  const outcome=await orchestrator.ingestDocument(pdf,DocType.RESUME,async()=>{profileConsent++;return false;});
  assert.equal(outcome.success,false);assert.match(outcome.error,/no readable text/i);assert.equal(profileConsent,1);assert.equal(providerCalls,0);
  assert.equal(profileDb.getDb().prepare('SELECT COUNT(*) AS n FROM profile_documents').get().n,0);
 }finally{try{profileDb?.close?.();}finally{db.close();PersonalKnowledgeManager.instance=null;fs.rmSync(dir,{recursive:true,force:true});}}
});
