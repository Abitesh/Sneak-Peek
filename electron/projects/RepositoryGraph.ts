import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { implementationSignals, repositoryCategory, type RepositorySource } from './RepositoryEvidence';
import { repositoryRelationships, type RepositoryRelationship } from './RepositoryRelationships';
import type { RepositoryIndexEntry, RepositoryIndexSnapshot } from './RepositoryIndexPlan';
import { validProjectFlowTarget } from './ProjectFlowTarget';
import { parseGitHubRepository, safeRepositoryPath } from './GitHubProjectImporter';

export interface GraphLocation { sourceId: string; line: number }
export interface ProjectGraphEdge { kind: RepositoryRelationship['kind']; from: GraphLocation; to: GraphLocation; detail: string; callerLine?:number; routeKey?:string; routeLine?:number; fromSupportLines?:number[]; toSupportLines?:number[] }
export interface ProjectRepositoryGraph {
  version: 1|2; commit: string; inputHash?:string;
  observations: Array<GraphLocation & {kind:string; label:string}>;
  edges: ProjectGraphEdge[];
}
const kinds = new Set(['declared-local-import','route-handler-import','route-middleware-import','literal-request-route','named-import-call','django-path-import','literal-sql-read','literal-sql-write','spring-route-call','java-field-call','java-jpa-entity']);
const sha=/^[a-f0-9]{40}$/i;
const digest=/^[a-f0-9]{64}$/i;
const validLine=(line:unknown):line is number=>Number.isSafeInteger(line)&&Number(line)>0&&Number(line)<=16001;

// Stable file identities and content hashes are the complete input to this
// bounded static graph. A changed file can affect other files' uniqueness, so
// never carry a subset of old edges across a changed input set.
function graphInputHash(entries:readonly RepositoryIndexEntry[]):string {
  return createHash('sha256').update(JSON.stringify(entries.map(e=>[e.path,e.sourceId,e.blob,e.excerptHash,e.anchorCommit,e.bodyHash,e.indexedContentHash]).sort((a,b)=>String(a[0])<String(b[0])?-1:String(a[0])>String(b[0])?1:0))).digest('hex');
}
/** Build only from admitted import bodies, not the editable project README. */
export function buildRepositoryGraph(commit:string, entries:readonly RepositoryIndexEntry[], sources:readonly Pick<RepositorySource,'path'|'sha'|'text'>[], prior?:RepositoryIndexSnapshot):ProjectRepositoryGraph {
  const inputHash=graphInputHash(entries);
  const previous=prior?.graph;
  if(prior&&!prior.accessRevoked&&previous?.version===2&&previous.commit===prior.commit&&previous.inputHash===inputHash&&graphInputHash(prior.entries)===inputHash&&Array.isArray(previous.edges)&&previous.edges.length<=80&&Array.isArray(previous.observations)&&previous.observations.length<=180) {
    return {...structuredClone(previous),commit};
  }
  const byPath=new Map(entries.map(e=>[e.path,e]));
  const current:RepositorySource[]=sources.map(s=>({...s,commit,category:repositoryCategory(s.path)}));
  const locate=(loc:{path:string;commit:string;blobSha:string;line:number}):GraphLocation|undefined=>{
    const entry=byPath.get(loc.path);
    return entry&&entry.blob===loc.blobSha&&loc.commit===commit&&validLine(loc.line)?{sourceId:entry.sourceId,line:loc.line}:undefined;
  };
  const edges=repositoryRelationships(current).flatMap(edge=>{
    const from=locate(edge.from),to=locate(edge.to);
    return from&&to?[{kind:edge.kind,from,to,detail:edge.detail,...(edge.callerLine!==undefined?{callerLine:edge.callerLine}:{}),...(edge.routeKey&&edge.routeLine?{routeKey:edge.routeKey,routeLine:edge.routeLine}:{}),...(edge.fromSupportLines?{fromSupportLines:edge.fromSupportLines}:{}),...(edge.toSupportLines?{toSupportLines:edge.toSupportLines}:{})}]:[];
  });
  const observations=implementationSignals(current).flatMap(signal=>{
    const loc=locate(signal.source);return loc?[{...loc,kind:signal.kind,label:signal.text}]:[];
  });
  return {version:2,commit,inputHash,edges,observations};
}

export interface ScopedProjectGraph { entries: Map<string,RepositoryIndexEntry>; edges: ProjectGraphEdge[]; commit:string; url:string }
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
    if(snapshot.accessRevoked||!sha.test(snapshot.commit)||!graph||![1,2].includes(graph.version)||graph.commit!==snapshot.commit||!Array.isArray(snapshot.entries)||snapshot.entries.length>80||!Array.isArray(graph.edges)||graph.edges.length>80)return;
    if(graph.version===2&&graph.inputHash!==graphInputHash(snapshot.entries))return;
    const allowed=new Set(links.filter(l=>l.kind==='repository'&&l.owned===1).map(l=>l.file_id));
    // Match the original per-source provenance lookup's uniqueness across
    // all snapshot links (including malformed orphaned project links).
    const memberships=db.prepare(`SELECT s.file_id,COUNT(*) AS count FROM project_knowledge_sources s
      JOIN project_repository_snapshots r ON r.project_id=s.project_id
      WHERE s.kind='repository' AND s.owned=1 AND s.file_id IN (${ids.map(()=>'?').join(',')}) GROUP BY s.file_id`).all(...ids) as Array<{file_id:string;count:number}>;
    const uniqueMembership=new Set(memberships.filter(m=>m.count===1).map(m=>m.file_id));
    const entries=new Map<string,RepositoryIndexEntry>();
    const paths=new Set<string>();
    for(const entry of snapshot.entries){
      if(!entry||!safeRepositoryPath(entry.path)||!sha.test(entry.blob)||!sha.test(entry.anchorCommit)||!digest.test(entry.bodyHash??'')||!digest.test(entry.indexedContentHash??'')||!digest.test(entry.excerptHash)||paths.has(entry.path))return;
      paths.add(entry.path);
      if(!allowed.has(entry.sourceId)||!uniqueMembership.has(entry.sourceId))continue;
      if(entries.has(entry.sourceId))return;
      entries.set(entry.sourceId,entry);
    }
    const valid=(loc:GraphLocation)=>loc&&entries.has(loc.sourceId)&&validLine(loc.line);
    const url=parseGitHubRepository(snapshot.url).url;
    const validSupport=(v:unknown)=>v===undefined||Array.isArray(v)&&v.length<=3&&v.every(validLine);
    const edges=graph.edges.filter(e=>e&&kinds.has(e.kind)&&valid(e.from)&&valid(e.to)&&e.from.sourceId!==e.to.sourceId&&typeof e.detail==='string'&&e.detail.length<=200
      &&validSupport(e.fromSupportLines)&&validSupport(e.toSupportLines)
      &&(e.callerLine===undefined||validLine(e.callerLine))
      &&(e.kind==='spring-route-call'?(typeof e.routeKey==='string'&&validProjectFlowTarget(e.routeKey)&&!e.routeKey.startsWith('* ')&&validLine(e.routeLine)&&validLine(e.callerLine)):(e.routeKey===undefined&&e.routeLine===undefined))
      &&(!['java-field-call','java-jpa-entity'].includes(e.kind)||validLine(e.callerLine)));
    if(!edges.length)return;
    return {entries,edges,commit:snapshot.commit,url};
  }catch {return undefined;} // old/invalid snapshots grant no graph expansion
}

/** Prefer a unique explicitly requested route. Older edges without function
 * anchors are usable as route roots only; explicit refresh restores continuation. */
export function selectProjectFlowEdges(edges:readonly ProjectGraphEdge[], maxEdges=4, target?:string):ProjectGraphEdge[] {
  const order:Record<ProjectGraphEdge['kind'],number>={'literal-request-route':0,'django-path-import':1,'route-handler-import':2,'route-middleware-import':3,'spring-route-call':4,'named-import-call':5,'java-field-call':6,'java-jpa-entity':7,'literal-sql-read':8,'literal-sql-write':9,'declared-local-import':10};
  const usable=edges.filter(e=>e.kind!=='declared-local-import').sort((a,b)=>order[a.kind]-order[b.kind]);
  const rootKey=(e:ProjectGraphEdge)=>e.kind==='spring-route-call'?e.routeKey:e.kind==='django-path-import'?`* /${e.detail.split(' → ')[0].replace(/^\//,'')}`:e.detail.match(/^(GET|POST|PUT|PATCH|DELETE) (\/[A-Za-z0-9/_-]+)(?: |$)/)?.[0].trim();
  const isRoute=(e:ProjectGraphEdge)=>['django-path-import','route-handler-import','route-middleware-import','spring-route-call'].includes(e.kind);
  const routeAnchor=(e:ProjectGraphEdge)=>e.routeLine??e.from.line;
  let root:ProjectGraphEdge|undefined;
  if(target!==undefined){
    if(!validProjectFlowTarget(target))return [];
    const [method,path]=target.split(' ');
    const matches=usable.filter(e=>{if(!isRoute(e))return false;const key=rootKey(e);if(!key)return false;const [m,p]=key.split(' ');return p===path&&(method==='*'||m===method);});
    const groups=new Set(matches.map(e=>JSON.stringify([e.from.sourceId,routeAnchor(e),rootKey(e)])));
    if(groups.size!==1)return [];
    root=matches.find(e=>e.kind!=='route-middleware-import');
  }else root=usable.find(e=>order[e.kind]<=4);
  if(!root)return [];
  const result:ProjectGraphEdge[]=[];
  const cap=Math.min(4,Math.max(0,maxEdges));
  const bySource=new Map<string,ProjectGraphEdge[]>();
  for(const edge of usable){const list=bySource.get(edge.from.sourceId)??[];list.push(edge);bySource.set(edge.from.sourceId,list);}
  const queue:Array<{id:string;line:number;depth:number;kind:'root'|'route'|'call'}>=[{id:root.from.sourceId,line:routeAnchor(root),depth:0,kind:'root'}];
  const visited=new Set<string>();
  while(queue.length&&result.length<cap){
    const next=queue.shift()!;
    const key=JSON.stringify([next.id,next.line,next.kind]);
    if(visited.has(key)||next.depth>=4)continue;visited.add(key);
    for(const edge of bySource.get(next.id)??[]){
      if(result.length>=cap)break;
      if(next.kind==='root'){
        if(root.kind==='literal-request-route'?edge!==root:!isRoute(edge)||routeAnchor(edge)!==next.line||rootKey(edge)!==rootKey(root))continue;
      }else if(next.kind==='route'){
        if(!['route-handler-import','route-middleware-import'].includes(edge.kind)||edge.from.line!==next.line)continue;
      }else{
        if(!['named-import-call','java-field-call','java-jpa-entity','literal-sql-read','literal-sql-write'].includes(edge.kind))continue;
        if(edge.callerLine!==next.line)continue;
      }
      if(result.includes(edge))continue;
      result.push(edge);
      if(edge.kind==='literal-request-route')queue.push({id:edge.to.sourceId,line:edge.to.line,depth:next.depth+1,kind:'route'});
      else if(!['route-middleware-import','literal-sql-read','literal-sql-write','java-jpa-entity'].includes(edge.kind))queue.push({id:edge.to.sourceId,line:edge.to.line,depth:next.depth+1,kind:'call'});
    }
  }
  return result;
}
