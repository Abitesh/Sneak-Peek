import type Database from 'better-sqlite3';
/** No linked project source is eligible while all of its parents are unavailable. */
export function unavailableProjectSourceIds(db:Database.Database):Set<string>{
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_knowledge_sources'").get())return new Set();
 try{return new Set((db.prepare("SELECT DISTINCT s.file_id FROM project_knowledge_sources s WHERE NOT EXISTS (SELECT 1 FROM project_knowledge_sources a JOIN project_knowledge p ON p.id=a.project_id WHERE a.file_id=s.file_id AND p.enabled=1 AND p.index_state='Ready')").all() as Array<{file_id:string}>).map(r=>r.file_id));}
 catch{return new Set((db.prepare('SELECT DISTINCT file_id FROM project_knowledge_sources').all() as Array<{file_id:string}>).map(r=>r.file_id));}
}
