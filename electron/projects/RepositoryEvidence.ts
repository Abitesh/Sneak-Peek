import { repositoryCodeLines, repositoryRelationships } from './RepositoryRelationships';
import { buildDocumentChunks, type DocumentMapChunk } from '../services/modes/DocumentMap';

export type RepositoryCategory = 'overview' | 'dependencies' | 'backend' | 'frontend' | 'api' | 'database' | 'architecture' | 'implementation' | 'deployment';
export interface RepositorySource {
  path: string; sha: string; commit: string; text: string; category: RepositoryCategory;
  truncated?: boolean;
}

export function repositoryCategory(file: string): RepositoryCategory {
  if (/(?:^|\/)(?:Dockerfile(?:\.[^/]+)?|(?:docker-)?compose(?:\.[^/]+)?\.ya?ml|Procfile)$|(?:^|\/)(?:k8s|kubernetes|helm|deploy(?:ment)?s?)\/[^\n]+\.ya?ml$|^\.github\/workflows\/[^/]+\.ya?ml$/i.test(file)) return 'deployment';
  if (/(?:^|\/)readme(?:\.|$)/i.test(file)) return 'overview';
  if (/(?:package\.json|pom\.xml|pyproject\.toml|requirements[^/]*\.txt|Cargo\.toml|go\.mod|build\.gradle)$/i.test(file)) return 'dependencies';
  if (/schema|migration|(?:^|\/)(?:entities|prisma|database|db|repositories)(?:\/|\.)|\.sql$/i.test(file)) return 'database';
  if (/\.(?:tsx|jsx|vue|svelte|html|pug|ejs)$/i.test(file)) return 'frontend';
  if (/(?:Service|SecurityConfig|AuthenticationFilter)\.java$|\.service\.[jt]s$|(?:^|\/)middleware\//i.test(file)) return 'backend';
  if (/Controller\.java$|openapi|swagger|(?:^|\/)(?:api|routes?|controllers?)(?:\/|\.)/i.test(file)) return 'api';
  if (/architecture|(?:^|\/)docs\//i.test(file)) return 'architecture';
  if (/\.(?:tsx|jsx|vue|svelte|html|pug|ejs)$|(?:^|\/)(?:client|frontend|components?|pages?|views?)(?:\/|\.)/i.test(file)) return 'frontend';
  if (/(?:^|\/)(?:server|backend|services?|middleware|auth)(?:\/|\.)|(?:app|server|index|main)\.(?:ts|js|py|java|go)$/i.test(file)) return 'backend';
  return 'implementation';
}

/** Read our bounded import envelope, not commands embedded in its contents. */
export function parseRepositorySources(text: string): RepositorySource[] {
  const commit = text.match(/^Commit: ([a-f0-9]{40})\s*$/mi)?.[1] ?? '';
  return [...text.matchAll(/^## Source: ([^\n]+)\nRevision: ([^\n]+)\n([\s\S]*?)(?=^## Source: |^## Additional user-provided notes|$(?![\s\S]))/gm)].map(match => {
    const body = match[3].replace(/^Category: [^\n]+\n/, '');
    return { path: match[1].trim(), sha: match[2].trim(), commit, text: body.replace(/\n\[Import truncated:[^\n]*\]/g,'').trimEnd(),
      category: repositoryCategory(match[1]), truncated: body.includes('[Import truncated:') };
  }).slice(0, 80);
}

export interface ImplementationSignal {
  kind: 'route' | 'request' | 'import' | 'schema' | 'symbol' | 'technology-import' | 'security-declaration' | 'deployment-declaration';
  text: string;
  source: { path: string; commit: string; blobSha: string; line: number };
}

/** Ignore pattern-like strings when looking for declarations or call expressions. */
function codePosition(line: string, index: number): boolean {
  let quote = '';
  for(let i=0;i<index;i++) {
    const ch=line[i];
    if(quote){if(ch==='\\'){i++;continue;}if(ch===quote)quote='';}
    else if(ch==='"'||ch==="'"||ch==='`')quote=ch;
  }
  return !quote;
}

/** Syntax observations only: these are not runtime guarantees or authorship. */
export function implementationSignals(sources: readonly RepositorySource[]): ImplementationSignal[] {
  const groups: ImplementationSignal[][] = [];
  for (const source of sources) {
    if (/\.(?:md|markdown|txt)$/i.test(source.path) || source.category==='dependencies') continue;
    const fileSignals: ImplementationSignal[]=[];
    const byKind=new Map<ImplementationSignal['kind'],number>();
    for (const {line: lineNumber, code: line} of repositoryCodeLines(source.text)) {
      const add = (kind: ImplementationSignal['kind'], text: string) => {
        if((byKind.get(kind)??0)>=12)return;
        byKind.set(kind,(byKind.get(kind)??0)+1);
        fileSignals.push({kind, text: text.slice(0, 240),
          source: {path: source.path, commit: source.commit, blobSha: source.sha, line: lineNumber}});
      };
      if (source.category === 'deployment') {
        if (/^(?:FROM|EXPOSE|ENTRYPOINT|CMD|WORKDIR)\s+|^(?:image|ports|services|kind|replicas|uses|web|worker):/i.test(line)) add('deployment-declaration', line);
        continue;
      }
      const external = line.match(/^import\s+(?:.+?\s+from\s*)?['"]([^.'"][^'"]*)['"]/)
        ?? line.match(/^import\s+([\w.]+)\s*;$/)
        ?? line.match(/^(?:from\s+([\w.]+)\s+import|import\s+([\w.]+)(?:\s+as\s+\w+)?$)/);
      if (external) add('technology-import', external[1] ?? external[2]);
      if (/^@(?:PreAuthorize|Secured|RolesAllowed|PermitAll|DenyAll|login_required)\b|^(?:app|router)\.use\(\s*[\w$.]*(?:auth|security|jwt)[\w$.]*\s*\)/i.test(line)) add('security-declaration', line);
      const route = line.match(/\b(?:router|app|route)\.(get|post|put|patch|delete|use)\s*\(\s*['"`]([^'"`]+)['"`]/i)
        ?? line.match(/@(Get|Post|Put|Patch|Delete)Mapping\s*\(\s*(?:value\s*=\s*)?["']([^"']+)["']/);
      if (route && codePosition(line, route.index ?? 0)) add('route', `${route[1].toUpperCase()} ${route[2]}`);
      const request = line.match(/\b(?:fetch|axios\.(?:get|post|put|delete|patch))\s*\(\s*['"`]([^'"`]+)['"`]/);
      if (request && codePosition(line, request.index ?? 0)) add('request', request[1]);
      for (const match of line.matchAll(/(?:from\s*['"]|require\s*\(\s*['"])(\.[^'"]+)['"]/g)) if(codePosition(line, match.index ?? 0)) add('import', match[1]);
      if (!/^--/.test(line) && /\b(?:CREATE\s+TABLE|new\s+(?:mongoose\.)?Schema|@Entity|model\s+\w+\s*\{)/i.test(line)) add('schema', line.trim());
      const symbol = line.match(/\b(?:class|function|interface|def)\s+(\w+)|\b(?:export\s+)?(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(/);
      if (symbol && codePosition(line, symbol.index ?? 0)) add('symbol', symbol[1] ?? symbol[2]);
    }
    const priority:ImplementationSignal['kind'][]=['route','security-declaration','schema','deployment-declaration','request','import','technology-import','symbol'];
    groups.push(fileSignals.sort((a,b)=>priority.indexOf(a.kind)-priority.indexOf(b.kind)||a.source.line-b.source.line).slice(0,24));
  }
  const signals:ImplementationSignal[]=[];
  // Balance observations across imported files; a large entrypoint cannot consume all slots.
  for(let round=0;round<24&&signals.length<180;round++)for(const group of groups){
    if(group[round])signals.push(group[round]);
    if(signals.length>=180)break;
  }
  return signals;
}

/** Never cross a repository file boundary. Chunk metadata keeps exact locations. */
export function buildProjectSourceChunks(text: string): DocumentMapChunk[] {
  const sources = parseRepositorySources(text);
  if (!sources.length) return buildDocumentChunks(text, {chunkWords: 140, chunkOverlap: 30});
  const project = text.match(/^# ([^\n]+)/m)?.[1] ?? 'Imported project';
  const repository = [...text.matchAll(/^Repository: (https:\/\/github\.com\/[^\s]+)/gm)].at(-1)?.[1];
  const firstSource = text.indexOf('\n## Source: ');
  const preamble = firstSource >= 0 ? text.slice(0, firstSource) : '';
  const chunks = text.startsWith('# Repository file: ') && sources.length===1 ? [] : buildDocumentChunks(preamble, {chunkWords: 140, chunkOverlap: 30});
  for (const source of sources) {
    const lines = source.text.split('\n');
    const envelopeStart=text.indexOf(`## Source: ${source.path}\n`);
    const bodyOffset=text.indexOf(source.text,Math.max(0,envelopeStart));
    const offsets=[0];for(const line of lines)offsets.push(offsets.at(-1)!+line.length+1);
    let start = 0;
    while (start < lines.length) {
      let end = start, chars = 0;
      while (end < lines.length && (chars < 1500 || end === start)) {
        // Prefer the next function/module/Markdown section as a clean boundary.
        if (end > start + 5 && chars > 500 && /^(?:#{1,4}\s|export |(?:async )?function |class |def |@(?:Get|Post|Entity))/.test(lines[end])) break;
        chars += lines[end].length + 1; end++;
      }
      const body = lines.slice(start, end).join('\n');
      if (body.trim()) {
        const declaration=lines.slice(0,start+1).reverse().find(line=>/\b(?:class|function|interface|def)\s+\w+|(?:const|let)\s+\w+\s*=/.test(line));
        const symbol=declaration?.match(/(?:class|function|interface|def)\s+(\w+)|(?:const|let)\s+(\w+)\s*=/)?.slice(1).find(Boolean);
        const heading = `${source.category} / ${source.path}${symbol?' / '+symbol:''}`;
        chunks.push({chunkIndex: chunks.length, text: `Project: ${project}\n${heading}\nCommit: ${source.commit || 'not supplied'}; blob: ${source.sha}; lines ${start + 1}–${end}\n${body}`,
          section: source.category, heading, contentType: 'text',
          ...(bodyOffset>=0?{startOffset:bodyOffset+offsets[start],endOffset:bodyOffset+Math.min(source.text.length,offsets[end])}:{}),
          metadata: {repositoryPath: source.path, repositoryCommit: source.commit, repositoryBlob: source.sha,
            sourceCategory: source.category, symbol, sourceLocator: repository && source.commit ? `${repository}/blob/${source.commit}/${source.path.split('/').map(encodeURIComponent).join('/')}#L${start + 1}-L${end}` : `${source.path}:${start + 1}-${end}`, lineStart: start + 1, lineEnd: end, truncated: Boolean(source.truncated)}});
      }
      start = end;
    }
  }
  return chunks.map((chunk, chunkIndex) => ({...chunk, chunkIndex}));
}

export function repositoryEvidenceMap(text: string): string {
  const sources = parseRepositorySources(text);
  if (!sources.length) return '';
  const signals = implementationSignals(sources);
  const relationships = repositoryRelationships(sources);
  return ['## Source-derived implementation map (not proof of personal contribution)',
    ...sources.map(source => `- ${source.category}: ${source.path} @ ${source.sha}`),
    ...signals.filter(s => s.kind !== 'symbol').slice(0, 45).map(s => `- ${s.kind}: ${s.text} [${s.source.path}:${s.source.line} @ ${s.source.blobSha}]`),
    ...relationships.slice(0, 35).map(r => `- ${r.kind}: ${r.detail} [${r.from.path}:${r.from.line} @ ${r.from.blobSha}] → [${r.to.path}:${r.to.line} @ ${r.to.blobSha}]`),
    'Relationships are bounded static observations, not proof of runtime calls, authentication enforcement or deployment. Imports show declared module relationships. Routes show declarations, not proof of deployed behavior. README claims and code observations may conflict. Undocumented technology-choice rationales are unknown.'].join('\n');
}
