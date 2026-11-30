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

/** Parse excerpt spans without searching for duplicated source text in headers. */
function repositorySourceSpans(text: string): Array<{source: RepositorySource; offset: number}> {
  const commit = text.match(/^Commit: ([a-f0-9]{40})\s*$/mi)?.[1] ?? '';
  return [...text.matchAll(/^## Source: ([^\n]+)\nRevision: ([^\n]+)\n([\s\S]*?)(?=^## Source: |^## Additional user-provided notes|$(?![\s\S]))/gm)].slice(0, 80).map(match => {
    const raw = match[3];
    const categoryHeader = raw.match(/^Category: [^\n]+\n/)?.[0] ?? '';
    const body = raw.slice(categoryHeader.length);
    const excerpt = body.trimEnd().replace(/\n\[Import truncated:[^\n]*\]$/, '').trimEnd();
    return {offset: match.index! + match[0].length - raw.length + categoryHeader.length,
      source: {path: match[1].trim(), sha: match[2].trim(), commit, text: excerpt,
        category: repositoryCategory(match[1]), truncated: body.includes('[Import truncated:')}};
  });
}

/** Read our bounded import envelope, not commands embedded in its contents. */
export function parseRepositorySources(text: string): RepositorySource[] {
  return repositorySourceSpans(text).map(({source}) => source);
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

// Bound the excerpt, not just the number of lines: generated/minified source
// can contain a single very long line. Offsets use UTF-16, as DocumentMap does.
const MAX_REPOSITORY_EXCERPT = 1500;
function excerptSpans(source: RepositorySource): Array<{start: number; end: number; lineStart: number; lineEnd: number; columnStart: number; columnEnd: number; symbol?: string}> {
  const lines = source.text.split('\n');
  const offsets = [0];
  for (const line of lines) offsets.push(offsets.at(-1)! + line.length + 1);
  const observations = repositoryCodeLines(source.text);
  const boundaries = observations.map(({code}, i) => {
    // Ordinary variable initializers belong to the surrounding implementation.
    // Split at named callable declarations, not each scalar/local assignment.
    const declaration = code.match(/^(?:(?:export|default|public|private|protected|static|abstract|final|async)\s+)*(?:class|function|interface|def|enum|record|struct)\s+([\w$]+)|^(?:export\s+)?(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[\w$]+\s*=>)/);
    return {symbol: declaration?.[1] ?? declaration?.[2], boundary: Boolean(declaration) || /^(?:#{1,4}\s|@(?:Get|Post|Entity))/.test(lines[i])};
  });
  const spans: ReturnType<typeof excerptSpans> = [];
  let line = 0, column = 0, symbol: string | undefined;
  while (line < lines.length) {
    if (column === 0 && boundaries[line].symbol) symbol = boundaries[line].symbol;
    const startLine = line, startColumn = column, start = offsets[line] + column;
    const chunkSymbol = symbol;
    let end = start;
    while (line < lines.length) {
      if (line !== startLine && column === 0 && boundaries[line].boundary && end > start) break;
      const remaining = MAX_REPOSITORY_EXCERPT - (offsets[line] + column - start);
      if (remaining <= 0) break;
      const tail = lines[line].length - column;
      if (tail > remaining) {
        let cut = column + remaining;
        // Do not split a Unicode surrogate pair.
        const next = lines[line].charCodeAt(cut);
        if (next >= 0xdc00 && next <= 0xdfff) cut--;
        if (cut <= column) break;
        column = cut;
        end = offsets[line] + column;
        break;
      }
      end = offsets[line] + lines[line].length;
      line++;
      column = 0;
      if (line < lines.length && offsets[line] - start >= MAX_REPOSITORY_EXCERPT) break;
    }
    // Skip an empty terminal line; a one-character remaining budget can only
    // occur after an earlier complete line, so the next span still progresses.
    if (end === start && line === startLine && column === startColumn) { line++; column = 0; continue; }
    const endLine = column > 0 ? line : line - 1;
    if (source.text.slice(start, end).trim()) spans.push({start, end, lineStart: startLine+1, lineEnd: endLine+1,
      columnStart: startColumn+1, columnEnd: column > 0 ? column : lines[endLine].length, symbol: chunkSymbol});
  }
  return spans;
}

/** Never cross a repository file boundary. Chunk metadata keeps excerpt locations. */
export function buildProjectSourceChunks(text: string): DocumentMapChunk[] {
  const sources = repositorySourceSpans(text);
  if (!sources.length) return buildDocumentChunks(text, {chunkWords: 140, chunkOverlap: 30});
  const project = text.match(/^# ([^\n]+)/m)?.[1] ?? 'Imported project';
  const repository = [...text.matchAll(/^Repository: (https:\/\/github\.com\/[^\s]+)/gm)].at(-1)?.[1];
  const firstSource = text.indexOf('\n## Source: ');
  const preamble = firstSource >= 0 ? text.slice(0, firstSource) : '';
  const chunks = text.startsWith('# Repository file: ') && sources.length===1 ? [] : buildDocumentChunks(preamble, {chunkWords: 140, chunkOverlap: 30});
  for (const {source, offset} of sources) {
    for (const span of excerptSpans(source)) {
      const {start, end, lineStart, lineEnd, columnStart, columnEnd, symbol} = span;
      const heading = `${source.category} / ${source.path}${symbol?' / '+symbol:''}`;
      const body = source.text.slice(start,end);
      chunks.push({chunkIndex: chunks.length, text: `Project: ${project}\n${heading}\nCommit: ${source.commit || 'not supplied'}; blob: ${source.sha}; lines ${lineStart}–${lineEnd}\n${body}`,
        section: source.category, heading, contentType: 'text', startOffset: offset+start, endOffset: offset+end,
        metadata: {repositoryPath: source.path, repositoryCommit: source.commit, repositoryBlob: source.sha,
          sourceCategory: source.category, symbol, sourceLocator: repository && source.commit ? `${repository}/blob/${source.commit}/${source.path.split('/').map(encodeURIComponent).join('/')}#L${lineStart}-L${lineEnd}` : `${source.path}:${lineStart}-${lineEnd}`, lineStart, lineEnd, columnStart, columnEnd, truncated: Boolean(source.truncated)}});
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
