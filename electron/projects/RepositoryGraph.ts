import type Database from 'better-sqlite3';
import { implementationSignals, repositoryCategory, type RepositorySource } from './RepositoryEvidence';
import { repositoryRelationships, type RepositoryRelationship } from './RepositoryRelationships';
import type { RepositoryIndexEntry, RepositoryIndexSnapshot } from './RepositoryIndexPlan';
import { safeRepositoryPath } from './GitHubProjectImporter';

export interface GraphLocation { sourceId: string; line: number }
export interface ProjectGraphEdge { kind: RepositoryRelationship['kind']; from: GraphLocation; to: GraphLocation; detail: string }
export interface ProjectRepositoryGraph {
  version: 1; commit: string;
  observations: Array<GraphLocation & {kind:string; label:string}>;
  edges: ProjectGraphEdge[];
}
const kinds = new Set(['declared-local-import','route-handler-import','route-middleware-import','literal-request-route','named-import-call','django-path-import','literal-sql-read','literal-sql-write']);
const sha=/^[a-f0-9]{40}$/i;
const digest=/^[a-f0-9]{64}$/i;
const validLine=(line:unknown):line is number=>Number.isSafeInteger(line)&&Number(line)>0&&Number(line)<=16001;

/** Build only from admitted import bodies, not the editable project README. */
export function buildRepositoryGraph(commit:string, entries:readonly RepositoryIndexEntry[], sources:readonly Pick<RepositorySource,'path'|'sha'|'text'>[]):ProjectRepositoryGraph {
  const byPath=new Map(entries.map(e=>[e.path,e]));
  const current:RepositorySource[]=sources.map(s=>({...s,commit,category:repositoryCategory(s.path)}));
  const locate=(loc:{path:string;commit:string;blobSha:string;line:number}):GraphLocation|undefined=>{
    const entry=byPath.get(loc.path);
    return entry&&entry.blob===loc.blobSha&&loc.commit===commit&&validLine(loc.line)?{sourceId:entry.sourceId,line:loc.line}:undefined;
  };
  const edges=repositoryRelationships(current).flatMap(edge=>{
    const from=locate(edge.from),to=locate(edge.to);
    return from&&to?[{kind:edge.kind,from,to,detail:edge.detail}]:[];
  });
  const observations=implementationSignals(current).flatMap(signal=>{
    const loc=locate(signal.source);return loc?[{...loc,kind:signal.kind,label:signal.text}]:[];
  });
  return {version:1,commit,edges,observations};
}

export interface ScopedProjectGraph { entries: Map<string,RepositoryIndexEntry>; edges: ProjectGraphEdge[]; commit:string }
/** Exact single-project scope. No graph reads for arbitrary personal files or an empty/mixed allowlist. */
export function readScopedProjectGraph(db:Database.Database, sourceIds:readonly string[]):ScopedProjectGraph|undefined {
  if(sourceIds.length<2||sourceIds.length>128)return;
  const ids=[...new Set(sourceIds)];
  try {
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='project_repository_snapshots'").get())return;
    const links=db.prepare(`SELECT s.project_id,s.file_id,s.kind,s.owned,p.enabled,p.index_state FROM project_knowledge_sources s
      JOIN project_knowledge p ON p.id=s.project_id WHERE s.file_id IN (${ids.map(()=>'?').join(',')})`).all(...ids) as Array<{project_id:string;file_id:string;kind:string;owned:number;enabled:number;index_state:string}>;
    const parents=new Set(links.map(l=>l.project_id));
    if(parents.size!==1||links.some(l=>!l.enabled||l.index_state!=='Ready'))return;
    const parent=links[0].project_id;
    const row=db.prepare('SELECT manifest_json FROM project_repository_snapshots WHERE project_id=?').get(parent) as {manifest_json:string}|undefined;
    if(!row)return;
    const snapshot=JSON.parse(row.manifest_json) as RepositoryIndexSnapshot;
    const graph=snapshot.graph;
    if(snapshot.accessRevoked||!sha.test(snapshot.commit)||!graph||graph.version!==1||graph.commit!==snapshot.commit||!Array.isArray(snapshot.entries)||snapshot.entries.length>80||!Array.isArray(graph.edges)||graph.edges.length>80)return;
    const allowed=new Set(links.filter(l=>l.kind==='repository'&&l.owned===1).map(l=>l.file_id));
    const entries=new Map<string,RepositoryIndexEntry>();
    const paths=new Set<string>();
    for(const entry of snapshot.entries){
      if(!entry||!safeRepositoryPath(entry.path)||!sha.test(entry.blob)||!sha.test(entry.anchorCommit)||!digest.test(entry.bodyHash??'')||!digest.test(entry.indexedContentHash??'')||!digest.test(entry.excerptHash)||paths.has(entry.path))return;
      paths.add(entry.path);
      if(!allowed.has(entry.sourceId))continue;
      if(entries.has(entry.sourceId))return;
      entries.set(entry.sourceId,entry);
    }
    const valid=(loc:GraphLocation)=>loc&&entries.has(loc.sourceId)&&validLine(loc.line);
    const edges=graph.edges.filter(e=>e&&kinds.has(e.kind)&&valid(e.from)&&valid(e.to)&&e.from.sourceId!==e.to.sourceId&&typeof e.detail==='string'&&e.detail.length<=200);
    if(!edges.length)return;
    return {entries,edges,commit:snapshot.commit};
  }catch {return undefined;} // old/invalid snapshots grant no graph expansion
}

/** Directed file-level traversal: static observations, never a proven runtime call chain.
 * Ignore import-only roots; prefer observed routes. No unbounded or reverse hops. */
export function selectProjectFlowEdges(edges:readonly ProjectGraphEdge[], maxEdges=4):ProjectGraphEdge[] {
  const order:Record<ProjectGraphEdge['kind'],number>={'literal-request-route':0,'django-path-import':1,'route-handler-import':2,'route-middleware-import':3,'named-import-call':4,'literal-sql-read':5,'literal-sql-write':6,'declared-local-import':7};
  const usable=edges.filter(e=>e.kind!=='declared-local-import').sort((a,b)=>order[a.kind]-order[b.kind]);
  const root=usable.find(e=>order[e.kind]<4);
  if(!root)return [];
  const result:ProjectGraphEdge[]=[];
  const queue:Array<{id:string;line?:number;depth:number;kind:'root'|'route'|'call'}>=[{id:root.from.sourceId,line:root.from.line,depth:0,kind:'root'}];
  const visited=new Set<string>();
  while(queue.length&&result.length<Math.min(4,Math.max(0,maxEdges))){
    const next=queue.shift()!;
    const key=JSON.stringify([next.id,next.line,next.kind]);
    if(visited.has(key)||next.depth>=4)continue;visited.add(key);
    for(const edge of usable.filter(e=>e.from.sourceId===next.id && (next.line===undefined||e.from.line===next.line))){
      if(result.length>=Math.min(4,Math.max(0,maxEdges)))break;
      if(next.kind==='route'&&edge.kind!=='route-handler-import'&&edge.kind!=='route-middleware-import')continue;
      if(next.kind==='call'&&!['named-import-call','literal-sql-read','literal-sql-write'].includes(edge.kind))continue;
      if(next.kind==='root'&&root.kind==='literal-request-route'&&edge!==root)continue;
      if(result.includes(edge))continue;
      result.push(edge);
      if(edge.kind==='literal-request-route')queue.push({id:edge.to.sourceId,line:edge.to.line,depth:next.depth+1,kind:'route'});
      else if(!['route-middleware-import','literal-sql-read','literal-sql-write'].includes(edge.kind))queue.push({id:edge.to.sourceId,depth:next.depth+1,kind:'call'});
    }
  }
  return result;
}
