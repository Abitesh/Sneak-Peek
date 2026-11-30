import { buildRepositoryGraph, type ProjectRepositoryGraph } from './RepositoryGraph';
import { createHash, randomUUID } from 'node:crypto';
import { parseGitHubRepository, safeRepositoryPath, type importPublicGitHubProject } from './GitHubProjectImporter';
import { repositoryCategory } from './RepositoryEvidence';
export type ImportedRepository = Awaited<ReturnType<typeof importPublicGitHubProject>>;
export interface RepositoryIndexEntry { path:string; blob:string; excerptHash:string; sourceId:string; anchorCommit:string; bodyHash?:string; indexedContentHash?:string; }
export interface RepositoryIndexSnapshot { url:string; commit:string; restricted:boolean; expanded?:boolean; accessRevoked?:boolean; entries:RepositoryIndexEntry[]; graph?:ProjectRepositoryGraph; }
const sha=/^[a-f0-9]{40}$/i;
/** Plan only from a main-process verified import, never an editable README or renderer manifest. */
export function planRepositoryIndex(imported:ImportedRepository, previous:RepositoryIndexSnapshot|undefined, ready:(id:string)=>boolean, newId=()=>`project_${randomUUID()}`) {
 const url=parseGitHubRepository(imported.repositoryUrl).url;
 if(!sha.test(imported.commit))throw new Error('Invalid imported revision.');
 const prior=previous?.url.toLowerCase()===url.toLowerCase()&&previous.restricted===imported.restricted?previous:undefined;
 const byPath=new Map(prior?.entries.map(e=>[e.path,e]));
 const seen=new Set<string>();
 const entries:Array<{entry:RepositoryIndexEntry;body:string;reuse:boolean}>=[];
 for(const source of imported.sourceContents){
  if(seen.has(source.path)||!safeRepositoryPath(source.path)||!sha.test(source.sha))throw new Error('Invalid imported source identity.');
  seen.add(source.path);
  const excerptHash=createHash('sha256').update(source.text).digest('hex');
  const old=byPath.get(source.path);
  const match=old?.blob===source.sha&&old.excerptHash===excerptHash;
  // The original immutable commit is still a valid citation for identical bytes.
  // Snapshot records membership at the newly validated commit separately.
  const entry:RepositoryIndexEntry=match&&old?{...old}:{path:source.path,blob:source.sha,excerptHash,sourceId:newId(),anchorCommit:imported.commit};
  const body=`# Repository file: ${url.split('/').slice(-2).join('/')}\nRepository: ${url}\nCommit: ${entry.anchorCommit}\n\n## Source: ${source.path}\nRevision: ${source.sha}\nCategory: ${repositoryCategory(source.path)}\n${source.text}`;
  entry.bodyHash=createHash('sha256').update(body.replace(/\r\n?/g, '\n').trim()).digest('hex');
  entry.indexedContentHash=createHash('sha256').update(entry.sourceId+'\n'+body.trim()).digest('hex');
  entries.push({entry,body,reuse:Boolean(match&&ready(entry.sourceId))});
 }
 if(!entries.length)throw new Error('No verified repository sources to index.');
 const snapshot:RepositoryIndexSnapshot={url,commit:imported.commit,restricted:imported.restricted,expanded:imported.expanded,entries:entries.map(e=>e.entry),graph:buildRepositoryGraph(imported.commit,entries.map(e=>e.entry),imported.sourceContents)};
 return {snapshot,entries,removed:(previous?.entries??[]).filter(e=>!entries.some(n=>n.entry.sourceId===e.sourceId)).map(e=>e.sourceId)};
}
