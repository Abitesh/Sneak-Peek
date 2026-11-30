import type Database from 'better-sqlite3';
import { readScopedProjectGraph, selectProjectFlowEdges, type GraphLocation } from '../projects/RepositoryGraph';
import { constrainRepositoryMetadata } from '../projects/RepositoryProvenance';
import { CanonicalRagStorage } from './canonical/CanonicalRagStorage';
import { toLegacyRagSearchResult } from './canonical/CanonicalRagReadAdapter';
import type { PersonalStorageAdapter } from './storage/PersonalStorageAdapter';
import type { RagSearchResult } from './storage/RagStorageTypes';

/** Read existing chunks only. Structural candidate priority is not a similarity score.
 * Require both locations to be readable, from the same current authorized snapshot. */
export function readProjectFlowCandidates(db:Database.Database, input:{sourceIds:readonly string[];canonical:boolean;limit:number;target?:string;signal?:AbortSignal;sourceId?:string;ownerId?:string;scopeId?:string},legacy?:PersonalStorageAdapter):RagSearchResult[] {
  if(input.signal?.aborted||input.limit<2||input.sourceId!==undefined)return [];
  const graph=readScopedProjectGraph(db,input.sourceIds);
  if(!graph)return [];
  const cap=Math.min(6,input.limit);
  const storage=new CanonicalRagStorage(db);
  const memo=new Map<string,RagSearchResult[]>();
  const load=(loc:GraphLocation):RagSearchResult|undefined=>{
    if(input.signal?.aborted)return;
    const entry=graph.entries.get(loc.sourceId);if(!entry)return;
    let hits=memo.get(loc.sourceId);
    if(!hits){
      const file=db.prepare("SELECT content_hash,file_type FROM personal_files WHERE id=?").get(loc.sourceId) as {content_hash:string;file_type:string}|undefined;
      if(!file||file.file_type!=='project'||file.content_hash!==entry.indexedContentHash)return;
      // The scoped snapshot already validated the unique project, owned links,
      // revision and digest fields. Reuse that authority during this synchronous
      // read rather than parsing the same manifest per endpoint.
      const authority={url:graph.url,entry};
      if(input.canonical){
        const d=storage.readDocumentBySource('personal',loc.sourceId);
        if(!d||d.deletedAt||d.fileType!=='project'||!d.currentRevisionId||!entry.indexedContentHash||![entry.bodyHash,entry.indexedContentHash].includes(d.contentHash??'')||storage.readRevision(d.currentRevisionId)?.contentHash!==d.contentHash||storage.getStatus(d.id,d.currentRevisionId)?.status!=='READY'||(input.ownerId!==undefined&&d.ownerId!==input.ownerId)||(input.scopeId!==undefined&&d.scopeId!==input.scopeId))return;
        hits=storage.readChunks(d.currentRevisionId).map(chunk=>{const {lexicalScore:_,...hit}=toLegacyRagSearchResult({chunk,document:d,score:0.9});return hit;});
      }else{
        // Legacy personal documents have no owner/scope field: cannot satisfy those filters.
        if(!legacy||input.ownerId!==undefined||input.scopeId!==undefined)return;
        const source=legacy.readDocument(loc.sourceId);if(!source||source.metadata.fileType!=='project'||source.metadata.contentHash!==entry.indexedContentHash)return;
        hits=legacy.readChunks(loc.sourceId).map(chunk=>({source,chunk,score:0.9}));
      }
      hits=hits.map(hit=>({...hit,chunk:{...hit.chunk,metadata:constrainRepositoryMetadata(hit.chunk.metadata,authority,hit.chunk.text)}})).filter(hit=>hit.chunk.metadata.repositoryOrigin==='verified-import');
      memo.set(loc.sourceId,hits);
    }
    const matches=hits.filter(h=>Number(h.chunk.metadata.lineStart)<=loc.line&&Number(h.chunk.metadata.lineEnd)>=loc.line);
    // A line split into multiple minified spans is ambiguous; never select a guessed location.
    return matches.length===1?matches[0]:undefined;
  };
  try {
    const selected=new Map<string,RagSearchResult>();
    const edges=selectProjectFlowEdges(graph.edges,4,input.target);
    const reached=new Set(edges.length?[edges[0].from.sourceId]:[]);
    const key=(id:string,line:number)=>JSON.stringify([id,line]);
    const anchor=(edge:typeof edges[number])=>edge.routeLine??edge.callerLine??edge.from.line;
    const reachedAnchors=new Set(edges.length?[key(edges[0].from.sourceId,anchor(edges[0]))]:[]);
    for(const edge of edges){
      if(!reached.has(edge.from.sourceId))continue;
      if((edge.callerLine!==undefined||edge.routeLine!==undefined||edge.kind.includes('route')||edge.kind==='django-path-import')&&!reachedAnchors.has(key(edge.from.sourceId,anchor(edge))))continue;
      const from=load(edge.from),to=load(edge.to);if(!from||!to)continue;
      const route=edge.routeLine!==undefined?load({sourceId:edge.from.sourceId,line:edge.routeLine}):undefined;
      if(edge.routeLine!==undefined&&!route)continue;
      const support=[...(edge.callerLine!==undefined?[{sourceId:edge.from.sourceId,line:edge.callerLine}]:[]),...(edge.fromSupportLines??[]).map(line=>({sourceId:edge.from.sourceId,line})),...(edge.toSupportLines??[]).map(line=>({sourceId:edge.to.sourceId,line}))].map(load);
      if(support.some(hit=>!hit))continue;
      const hits=new Map([...(route?[route]:[]),from,to,...support.filter((hit):hit is RagSearchResult=>hit!==undefined)].map(hit=>[hit.chunk.id,hit]));
      const newCount=[...hits.keys()].filter(id=>!selected.has(id)).length;
      if(selected.size+newCount>cap)continue;
      for(const [id,hit] of hits)selected.set(id,hit);
      reached.add(edge.to.sourceId);reachedAnchors.add(key(edge.to.sourceId,edge.to.line));
    }
    return input.signal?.aborted?[]:[...selected.values()].map(hit=>({...hit,chunk:{...hit.chunk,metadata:{...hit.chunk.metadata,repositoryFlowObservation:'static-file-level'}}}));
  }catch {return [];} // graph enrichment is optional, cannot widen the baseline retrieval
}
