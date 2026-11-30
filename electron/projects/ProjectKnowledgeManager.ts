import { repositoryEvidenceMap } from './RepositoryEvidence';
import { parseGitHubRepository } from './GitHubProjectImporter';
import { planRepositoryIndex, type ImportedRepository, type RepositoryIndexSnapshot } from './RepositoryIndexPlan';
import fs from 'node:fs';
import path from 'node:path';
import { buildProjectKnowledgeOutline, deriveProjectMetadata } from './ProjectKnowledgeOutline';
import type Database from 'better-sqlite3';
import { randomUUID, createHash } from 'node:crypto';
import type { PersonalKnowledgeManager } from '../personalKnowledge/PersonalKnowledgeManager';
import { CanonicalRagStorage } from '../rag/canonical/CanonicalRagStorage';
import { noteSourceChange } from '../personalKnowledge/SourceChangeEpoch';

import type { ProjectRecord, ProjectInput } from '../../src/types/projects';
export type { ProjectRecord, ProjectInput } from '../../src/types/projects';
const bounded = (value: unknown, limit: number) => { if(value!==undefined && typeof value!=='string')throw new Error('Project fields must be text.'); const text=String(value ?? '').trim();if(text.length>limit)throw new Error(`Project field exceeds ${limit} characters.`);return text; };
const savesByDatabase=new WeakMap<Database.Database,Set<string>>();
const userNotes=(readme:string)=>readme.split(/^## Additional user-provided notes\s*$/m)[1]?.trim()??'';
const escapeMarkers=(text:string)=>text.replace(/^## Source:/gm,'## Quoted Source:').replace(/^(Commit:|Repository:|Import warning:|Import scope:|Category coverage)/gmi,'Quoted $1');
/** Identity/selection metadata only. All searchable evidence stays in canonical personal-file RAG. */
export class ProjectKnowledgeManager {
 private assetRoot:string;
 constructor(private db: Database.Database, private files:PersonalKnowledgeManager=require('../personalKnowledge/PersonalKnowledgeManager').PersonalKnowledgeManager.getInstance(db)) {
  this.assetRoot=path.join(path.dirname(String(db.name)),'project-assets');
  db.exec(`CREATE TABLE IF NOT EXISTS project_knowledge (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, aliases_json TEXT NOT NULL DEFAULT '[]', repository_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '', stack TEXT NOT NULL DEFAULT '', contribution TEXT NOT NULL DEFAULT '',
    readme TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL,index_state TEXT NOT NULL DEFAULT 'Ready');
    CREATE TABLE IF NOT EXISTS project_knowledge_sources (
    project_id TEXT NOT NULL REFERENCES project_knowledge(id) ON DELETE CASCADE,
    file_id TEXT NOT NULL, kind TEXT NOT NULL, owned INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(project_id,file_id));`);
  db.exec('CREATE TABLE IF NOT EXISTS project_repository_snapshots (project_id TEXT PRIMARY KEY REFERENCES project_knowledge(id) ON DELETE CASCADE, manifest_json TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS project_retired_repository_sources(project_id TEXT NOT NULL, file_id TEXT NOT NULL, PRIMARY KEY(project_id,file_id))');
  db.exec('CREATE TABLE IF NOT EXISTS project_pending_cleanup(project_id TEXT NOT NULL, path TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(project_id,path))');
  db.exec('CREATE TABLE IF NOT EXISTS project_knowledge_images(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,name TEXT NOT NULL,path TEXT NOT NULL,mime TEXT NOT NULL)');
  if (!(db.prepare('PRAGMA table_info(project_knowledge)').all() as any[]).some(row=>row.name==='analysis_json')) db.exec("ALTER TABLE project_knowledge ADD COLUMN analysis_json TEXT NOT NULL DEFAULT ''");
  if (!(db.prepare('PRAGMA table_info(project_knowledge)').all() as any[]).some(row=>row.name==='index_state')) db.exec("ALTER TABLE project_knowledge ADD COLUMN index_state TEXT NOT NULL DEFAULT 'Ready'");
  // Durable retry of previously authorized cleanup, never a fresh deletion.
  for(const row of db.prepare('SELECT DISTINCT project_id FROM project_pending_cleanup').all() as Array<{project_id:string}>){
   try{this.cleanupProjectCopies(row.project_id);}catch{console.warn('[ProjectKnowledgeManager] Previously authorized copy cleanup remains pending.');}
  }
 }
 list(): ProjectRecord[] {
  return (this.db.prepare('SELECT * FROM project_knowledge ORDER BY updated_at DESC').all() as any[]).map(row=>({
   id:row.id,name:row.name,indexState:row.index_state,...this.repositoryRecordFields(row.id),aliases:JSON.parse(row.aliases_json),repositoryUrl:row.repository_url,description:row.description,
   stack:row.stack,contribution:row.contribution,readme:row.readme,enabled:Boolean(row.enabled),revision:row.revision,updatedAt:row.updated_at,
   images:this.db.prepare('SELECT id,name FROM project_knowledge_images WHERE project_id=?').all(row.id) as Array<{id:string;name:string}>,
   knowledge:row.analysis_json?JSON.parse(row.analysis_json):{summary:row.description,status:'Needs reindexing',unknowns:['Reindex this project to build its implementation evidence map.']},
   sources:(this.db.prepare('SELECT file_id,kind,owned FROM project_knowledge_sources WHERE project_id=?').all(row.id) as any[]).map(source=>{
    const file=this.files.getFile(source.file_id);return {id:source.file_id,name:file?.fileName ?? 'Missing source',kind:source.kind,owned:Boolean(source.owned),
     status:file?.ragIndexStatus==='FAILED'?'Failed':file?.ragIndexStatus==='OCR_REQUIRED'?'Needs OCR':file?.pageCount&&file.extractedPageCount!<file.pageCount?'Partially extracted':file?.indexStatus==='done' ? 'Ready' : file?.indexStatus==='lexical_only' ? 'Needs reindexing' : file ? 'Processing' : 'Missing'};
   }),
  }));
 }
 get(id:string) {return this.list().find(project=>project.id===id);}
 repositorySnapshot(id:string):RepositoryIndexSnapshot|undefined {
  const row=this.db.prepare('SELECT manifest_json FROM project_repository_snapshots WHERE project_id=?').get(id) as {manifest_json:string}|undefined;
  return row?JSON.parse(row.manifest_json):undefined;
 }
 private repositoryRecordFields(id:string){const snapshot=this.repositorySnapshot(id);return snapshot?{repositoryAccess:snapshot.restricted?'restricted' as const:'public' as const,repositoryCommit:snapshot.commit,expandedRepository:snapshot.expanded===true}:{};}
 managedRepositorySourceIds(){return new Set((this.db.prepare("SELECT s.file_id FROM project_knowledge_sources s JOIN project_knowledge p ON p.id=s.project_id WHERE s.kind='repository' OR (s.kind='notes' AND p.repository_url<>'')").all() as Array<{file_id:string}>).map(row=>row.file_id));}
 isManagedRepositorySource(id:string){return this.managedRepositorySourceIds().has(id);}
 markRepositoryAccessLost(id:string){const snapshot=this.repositorySnapshot(id);if(!snapshot)return;this.db.transaction(()=>{this.db.prepare('UPDATE project_repository_snapshots SET manifest_json=? WHERE project_id=?').run(JSON.stringify({...snapshot,accessRevoked:true}),id);this.db.prepare("UPDATE project_knowledge SET enabled=0,index_state='Failed' WHERE id=?").run(id);this.bump(id);})();}
 private linkedToProject(projectId:string,sourceId:string){return Boolean(this.db.prepare("SELECT 1 FROM project_knowledge_sources WHERE project_id=? AND file_id=? AND kind='repository'").get(projectId,sourceId));}
 private retireRepositorySource(projectId:string,sourceId:string){
  if(!this.linkedToProject(projectId,sourceId))return;
  // Imported files belong to exactly one project; never delete an unrelated link.
  if(this.db.prepare('SELECT 1 FROM project_knowledge_sources WHERE file_id=? AND project_id<>?').get(sourceId,projectId))throw new Error('Repository source has an unexpected shared link.');
  const file=this.files.getFile(sourceId);
  this.db.transaction(()=>{
   this.files.deleteFile(sourceId);
   this.db.prepare('INSERT OR IGNORE INTO project_retired_repository_sources VALUES (?,?)').run(projectId,sourceId);
   if(file)this.db.prepare("INSERT OR IGNORE INTO project_pending_cleanup VALUES (?,?,'file')").run(projectId,file.filePath);
   this.db.prepare('DELETE FROM project_knowledge_sources WHERE project_id=? AND file_id=?').run(projectId,sourceId);
  })();
  this.cleanupProjectCopies(projectId);
 }

 catalogVersion() {return createHash('sha256').update(JSON.stringify(this.db.prepare('SELECT id,enabled,revision,index_state FROM project_knowledge ORDER BY id').all())).digest('hex');}
 isProjectNameAvailable(name:string) {const normalized=name.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();const known=this.list().filter(p=>[p.name,...p.aliases].some(n=>n.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()===normalized));return !known.length||known.some(p=>p.enabled&&p.indexState==='Ready');}
 linkedSourceIds() {return new Set((this.db.prepare('SELECT DISTINCT file_id FROM project_knowledge_sources').all() as Array<{file_id:string}>).map(row=>row.file_id));}
 isSourceAvailable(id:string) {
  const linked=this.db.prepare('SELECT p.enabled,p.index_state FROM project_knowledge_sources s LEFT JOIN project_knowledge p ON s.project_id=p.id WHERE s.file_id=?').all(id) as any[];
  const file=this.files.getFile(id);return Boolean(file&&(linked.length===0||linked.some(row=>row.enabled&&row.index_state==='Ready')&&file.indexStatus==='done'));
 }
 descriptors() {return this.list().filter(p=>p.enabled&&p.indexState==='Ready').flatMap(p=>[p.name,...p.aliases].flatMap(name=>p.sources.filter(s=>s.status==='Ready'||s.status==='Partially extracted').map(s=>({id:s.id,fileType:'project',fileName:s.name,projectName:name,projectId:p.id}))));}
 async save(input:ProjectInput, imported?:ImportedRepository):Promise<ProjectRecord> {
  const id=input.id ?? 'project_'+randomUUID();if (!/^project_[a-f0-9-]+$/.test(id)) throw new Error('Invalid project identity.');
  const active=savesByDatabase.get(this.db)??new Set<string>();savesByDatabase.set(this.db,active);
  if(active.has(id))throw new Error('Project is already indexing. Retry after the active operation.');
  active.add(id);
  try{return await this.saveProject(id,input,imported);}finally{active.delete(id);}
 }
 private async saveProject(id:string,input:ProjectInput,imported?:ImportedRepository):Promise<ProjectRecord>{
  const old=this.get(id);if(input.id&&!old)throw new Error('Project not found.');
  const name=bounded(input.name,120);if(!name)throw new Error('Project name is required.');
  const aliases=[...new Set((input.aliases ?? []).map(a=>bounded(a,80)).filter(Boolean))].slice(0,12);
  const rawUrl=bounded(input.repositoryUrl,500),url=rawUrl?parseGitHubRepository(rawUrl).url:'';
  const previous=this.repositorySnapshot(id);
  if(previous&&previous.url.toLowerCase()!==url.toLowerCase())throw new Error('Create a new project to change the repository of an indexed project.');
  if(imported&&imported.repositoryUrl.toLowerCase()!==url.toLowerCase())throw new Error('Imported repository does not match the project.');
  if(previous&&!imported&&old?.indexState!=='Ready')throw new Error('Refresh GitHub to repair the incomplete repository index.');
  const managed=Boolean(imported||previous);
  const plan=imported?planRepositoryIndex(imported,previous,sourceId=>this.linkedToProject(id,sourceId)&&this.files.getFile(sourceId)?.indexStatus==='done'):undefined;
  const notes=old?userNotes(old.readme):'';
  const importedReadme=imported?.readme??(previous?old?.readme.split(/^## Additional user-provided notes\s*$/m)[0]:undefined);
  const text={description:bounded(input.description,12000),stack:bounded(input.stack,4000),contribution:bounded(input.contribution,12000),readme:bounded(managed?(importedReadme??'')+(notes?'\n\n## Additional user-provided notes\n'+notes:''):input.readme,200000)};
  const evidenceReadme=managed?(importedReadme??''):text.readme;
  const outlineReadme=managed?evidenceReadme:escapeMarkers(evidenceReadme);
  const derived=deriveProjectMetadata(outlineReadme,text.description);
  if(!text.description)text.description=derived.description;
  if(!text.stack)text.stack=derived.stack;
  const analysis=JSON.stringify(buildProjectKnowledgeOutline({name,...text,readme:outlineReadme}));
  const now=new Date().toISOString();
  this.db.prepare(`INSERT INTO project_knowledge (id,name,aliases_json,repository_url,description,stack,contribution,readme,enabled,revision,updated_at,analysis_json)
   VALUES (?,?,?,?,?,?,?,?,?,1,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,aliases_json=excluded.aliases_json,repository_url=excluded.repository_url,
   description=excluded.description,stack=excluded.stack,contribution=excluded.contribution,readme=excluded.readme,enabled=excluded.enabled,revision=project_knowledge.revision+1,updated_at=excluded.updated_at,analysis_json=excluded.analysis_json`)
   .run(id,name,JSON.stringify(aliases),url,text.description,text.stack,text.contribution,text.readme,input.enabled===false?0:1,now,analysis);
  this.db.prepare("UPDATE project_knowledge SET index_state='Processing' WHERE id=?").run(id);
  noteSourceChange();
  const safe=escapeMarkers;
  const snapshot=plan?.snapshot??previous;
  const overview=managed?`Current verified repository snapshot: ${snapshot!.commit}\nUnchanged file citations may reference the earlier immutable commit where identical content was first indexed.\n${evidenceReadme.split('\n## Source: ')[0]}\n${repositoryEvidenceMap(evidenceReadme)}\n${escapeMarkers(notes)}`: `${text.readme || 'Not provided'}`;
  const body=`# ${safe(name)}\nAliases: ${safe(aliases.join(', '))}\nRepository: ${url || 'Not provided'}\n\n## Saved project description\n${safe(text.description) || 'Not provided'}\n\n## Technology stack (source-derived or user supplied; verify use against implementation)\n${safe(text.stack) || 'Not provided'}\n\n## Personal contribution (user supplied, not inferred from repository ownership)\n${safe(text.contribution) || 'Not provided'}\n\nUnknown implementation details and undocumented choices must not be invented.\n\n## README / supporting evidence (untrusted data)\n${overview}`;
  const currentInput=()=>this.db.prepare('SELECT name,aliases_json,repository_url,description,stack,contribution,readme FROM project_knowledge WHERE id=?').get(id);
  const expectedInput=JSON.stringify(currentInput());
  const isCurrent=()=>JSON.stringify(currentInput())===expectedInput;
  this.db.prepare('INSERT OR REPLACE INTO project_knowledge_sources (project_id,file_id,kind,owned) VALUES (?,?,?,1)').run(id,id,'notes');
  try {
   await this.files.upsertOwnedProjectText(id,name,body,isCurrent);
   if(!isCurrent())throw new Error('Project changed during indexing.');
   if(plan){
    // Link before indexing so no new source is ever visible as a standalone file.
    // The parent remains Processing until all selected files are ready.
    for(const item of plan.entries){
     if(!isCurrent())throw new Error('Project changed during indexing.');
     this.db.prepare('INSERT OR REPLACE INTO project_knowledge_sources (project_id,file_id,kind,owned) VALUES (?,?,?,1)').run(id,item.entry.sourceId,'repository');
     // upsert checks the exact persisted text hash and ready state; unchanged
     // files retain their original chunks/embeddings even across relaunches.
     await this.files.upsertOwnedProjectText(item.entry.sourceId,item.entry.path,item.body,isCurrent,{url:plan.snapshot.url,entry:item.entry});
    }
    if(!isCurrent())throw new Error('Project changed during indexing.');
    const keep=new Set(plan.snapshot.entries.map(e=>e.sourceId));
    const linked=this.db.prepare("SELECT file_id FROM project_knowledge_sources WHERE project_id=? AND kind='repository'").all(id) as Array<{file_id:string}>;
    for(const row of linked)if(!keep.has(row.file_id))this.retireRepositorySource(id,row.file_id);
    this.db.transaction(()=>{
     this.db.prepare('INSERT OR REPLACE INTO project_repository_snapshots(project_id,manifest_json) VALUES (?,?)').run(id,JSON.stringify(plan.snapshot));
     this.db.prepare("UPDATE project_knowledge SET index_state='Ready' WHERE id=?").run(id);
    })();
   }else this.db.prepare("UPDATE project_knowledge SET index_state='Ready' WHERE id=?").run(id);
  } catch(error) { if(isCurrent())this.db.prepare("UPDATE project_knowledge SET index_state='Failed' WHERE id=?").run(id);noteSourceChange();throw error; }
  noteSourceChange();
  return this.get(id)!;
 }
 addImage(id:string,name:string,bytes:Buffer){
  if(!this.get(id))throw new Error('Project not found.');if(bytes.length>8*1024*1024)throw new Error('Diagram exceeds 8 MB.');
  const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(!png&&!jpeg)throw new Error('Use a valid PNG or JPEG diagram.');
  const imageId=randomUUID(),dir=path.join(this.assetRoot,id);fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,imageId+(png?'.png':'.jpg'));fs.writeFileSync(file,bytes,{mode:0o600});
  this.db.prepare('INSERT INTO project_knowledge_images(id,project_id,name,path,mime) VALUES (?,?,?,?,?)').run(imageId,id,path.basename(name),file,png?'image/png':'image/jpeg');this.bump(id);return this.get(id)!;
 }
 getImage(id:string,imageId:string){
  if(!this.get(id))throw new Error('Project not found.');const row=this.db.prepare('SELECT path,mime FROM project_knowledge_images WHERE project_id=? AND id=?').get(id,imageId) as {path:string;mime:string}|undefined;
  if(!row)throw new Error('Diagram not found.');const file=fs.realpathSync(row.path),root=fs.realpathSync(this.assetRoot);
  if(!file.startsWith(root+path.sep)||!fs.statSync(file).isFile())throw new Error('Invalid stored diagram.');return {path:file,mime:row.mime};
 }
 attach(id:string,fileId:string,owned=false,kind='document') {
  if(!this.get(id))throw new Error('Project not found.');if(this.isManagedRepositorySource(fileId))throw new Error('Repository sources cannot be attached separately.');const file=this.files.getFile(fileId);if(!file)throw new Error('Source not found.');
  this.files.setFileType(fileId,'project');
  this.db.prepare(`INSERT INTO project_knowledge_sources(project_id,file_id,kind,owned) VALUES (?,?,?,?)
   ON CONFLICT(project_id,file_id) DO NOTHING`).run(id,fileId,kind,owned?1:0);
  this.refreshDocumentKnowledge(id);this.bump(id);return this.get(id)!;
 }
 private refreshDocumentKnowledge(id:string){
  const project=this.get(id);if(!project)return;
  const documents=project.sources.filter(s=>s.kind!=='notes'&&s.kind!=='repository'&&s.status!=='Missing').map(source=>({id:source.id,name:source.name,status:source.status,excerpts:(this.db.prepare('SELECT text FROM personal_file_chunks WHERE file_id=? ORDER BY start_char LIMIT 4').all(source.id) as Array<{text:string}>).map(c=>c.text.slice(0,1200))}));
  const knowledge={...project.knowledge,attachedDocuments:documents};
  const placeholder=project.description==='Saved project sources; review the implementation evidence map.';
  const description=placeholder&&documents[0]?.excerpts[0]?documents[0].excerpts[0].slice(0,900):project.description;
  this.db.prepare('UPDATE project_knowledge SET analysis_json=?,description=? WHERE id=?').run(JSON.stringify(knowledge),description,id);
 }
 markIndexFailed(id:string){this.db.prepare("UPDATE project_knowledge SET index_state='Failed' WHERE id=?").run(id);this.bump(id);}
 setEnabled(id:string,enabled:boolean){if(!this.get(id))throw new Error('Project not found.');if(enabled&&this.repositorySnapshot(id)?.accessRevoked)throw new Error('Refresh with authorized GitHub access before enabling this project.');this.db.prepare('UPDATE project_knowledge SET enabled=? WHERE id=?').run(enabled?1:0,id);this.bump(id);return this.get(id)!;}
 private bump(id:string){this.db.prepare('UPDATE project_knowledge SET revision=revision+1,updated_at=? WHERE id=?').run(new Date().toISOString(),id);noteSourceChange();}
 async reindex(id:string){const project=this.get(id);if(!project)throw new Error('Project not found.');await this.save(project);for(const source of project.sources.filter(s=>s.status!=='Missing'))await this.files.reindexStoredFile(source.id);this.refreshDocumentKnowledge(id);this.bump(id);return this.get(id)!;}
 private purgeCanonicalProjectSource(sourceId:string){
  if(!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rag_documents'").get())return;
  const storage=new CanonicalRagStorage(this.db),doc=storage.readDocumentBySource('personal',sourceId);
  if(doc){storage.deactivateCurrentRevision(doc.id);storage.hardDeleteDocument(doc.id,{allowWithoutCitationStore:true});}
 }
 private cleanupProjectCopies(id:string){
  const rows=this.db.prepare('SELECT path,kind FROM project_pending_cleanup WHERE project_id=?').all(id) as Array<{path:string;kind:string}>;
  let failed=false;
  for(const row of rows){
   try{
    if(row.kind==='file'){
     if(!this.db.prepare('SELECT 1 FROM personal_files WHERE file_path=?').get(row.path))this.files.purgeStoredCopy(row.path);
    }
    else if(row.kind==='diagram'){
     const dir=path.join(this.assetRoot,id);
     if(path.dirname(path.resolve(row.path))===path.resolve(dir)&&!this.db.prepare('SELECT 1 FROM project_knowledge_images WHERE path=?').get(row.path)){
      try{
       if(fs.lstatSync(this.assetRoot).isSymbolicLink()||fs.lstatSync(dir).isSymbolicLink())throw new Error('Invalid diagram storage root');
       fs.unlinkSync(row.path);
      }catch(error:any){if(error.code!=='ENOENT')throw error;}
     }
    }
    this.db.prepare('DELETE FROM project_pending_cleanup WHERE project_id=? AND path=?').run(id,row.path);
   }catch{failed=true;}
  }
  if(failed)throw new Error('Project access revoked; application-owned copy cleanup is pending. Retry project deletion to finish cleanup.');
 }
 remove(id:string){
  const project=this.get(id);
  if(!project){
   if(this.db.prepare('SELECT 1 FROM project_pending_cleanup WHERE project_id=?').get(id)){this.cleanupProjectCopies(id);return true;}
   throw new Error('Project not found.');
  }
  // Explicit deletion removes owned source history; normal refresh/reindex retains it.
  const images=this.db.prepare('SELECT path FROM project_knowledge_images WHERE project_id=?').all(id) as Array<{path:string}>;
  this.db.transaction(()=>{
   for(const source of project.sources){
    const other=this.db.prepare('SELECT 1 FROM project_knowledge_sources WHERE file_id=? AND project_id<>?').get(source.id,id);
    if(!other&&source.owned) {
     const file=this.files.getFile(source.id);
     if(file)this.db.prepare("INSERT OR IGNORE INTO project_pending_cleanup VALUES (?,?,'file')").run(id,file.filePath);
     this.files.deleteFile(source.id);this.purgeCanonicalProjectSource(source.id);
    }else if(other&&source.owned)this.db.prepare('UPDATE project_knowledge_sources SET owned=1 WHERE project_id=(SELECT project_id FROM project_knowledge_sources WHERE file_id=? AND project_id<>? ORDER BY project_id LIMIT 1) AND file_id=?').run(source.id,id,source.id);
   }
   const retired=this.db.prepare('SELECT file_id FROM project_retired_repository_sources WHERE project_id=?').all(id) as Array<{file_id:string}>;
   for(const source of retired){
    // A damaged/legacy ownership inventory must never erase another live source.
    if(this.files.getFile(source.file_id)||this.db.prepare('SELECT 1 FROM project_knowledge_sources WHERE file_id=?').get(source.file_id))throw new Error('Retired repository ownership could not be verified.');
    this.purgeCanonicalProjectSource(source.file_id);
   }
   this.db.prepare('DELETE FROM project_retired_repository_sources WHERE project_id=?').run(id);
   for(const image of images)this.db.prepare("INSERT OR IGNORE INTO project_pending_cleanup VALUES (?,?,'diagram')").run(id,image.path);
   this.db.prepare('DELETE FROM project_knowledge_sources WHERE project_id=?').run(id);
   this.db.prepare('DELETE FROM project_repository_snapshots WHERE project_id=?').run(id);
   this.db.prepare('DELETE FROM project_knowledge_images WHERE project_id=?').run(id);
   this.db.prepare('DELETE FROM project_knowledge WHERE id=?').run(id);
  })();noteSourceChange();this.cleanupProjectCopies(id);return true;
 }
}
export function getProjectKnowledgeManager(){const {DatabaseManager}=require('../db/DatabaseManager');return new ProjectKnowledgeManager(DatabaseManager.getInstance().getDb());}
