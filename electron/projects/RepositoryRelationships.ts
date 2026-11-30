import { posix } from 'node:path';
import { javaRepositoryRelationships } from './JavaRepositoryRelationships';
import type { RepositorySource } from './RepositoryEvidence';

export interface RepositoryLocation {path: string; commit: string; blobSha: string; line: number}
export interface RepositoryRelationship {
  kind: 'declared-local-import' | 'route-handler-import' | 'route-middleware-import' | 'literal-request-route' | 'named-import-call' | 'django-path-import' | 'literal-sql-read' | 'literal-sql-write' | 'spring-route-call' | 'java-field-call' | 'java-jpa-entity';
  callerLine?: number;
  routeKey?: string;
  routeLine?: number;
  fromSupportLines?: number[];
  toSupportLines?: number[];
  from: RepositoryLocation;
  to: RepositoryLocation;
  detail: string;
}
const JS = /\.[cm]?[jt]sx?$/i;
const JAVA = /\.java$/i;
const PY = /\.py$/i;
const SQL = /\.sql$/i;
const location = (s: RepositorySource, line: number): RepositoryLocation => ({path:s.path,commit:s.commit,blobSha:s.sha,line});

/** Conservative line observations, not execution or a language-complete AST. */
export function repositoryCodeLines(text: string): Array<{line: number; code: string}> {
  let block = false, quote = '';
  return text.split('\n').map((raw, i) => {
    let code = '';
    for (let j=0; j<raw.length; j++) {
      const c=raw[j], pair=raw.slice(j,j+2), triple=raw.slice(j,j+3);
      if (block) {if(pair==='*/'){block=false;j++;} continue;}
      if (quote) {
        if (quote.length===3 && triple===quote) {quote='';j+=2;continue;}
        if (quote==='`' && c==='`') {quote='';continue;}
        if(c==='\\')j++;
        continue;
      }
      if (pair==='/*') {block=true;j++;continue;}
      if (pair==='//' || c==='#') break;
      if (triple==='"""' || triple==="'''") {quote=triple;j+=2;continue;}
      if (c==='`') { // Preserve only static single-line literals, never interpolated paths.
        const end=raw.indexOf('`',j+1);
        const literal=end>=0?raw.slice(j+1,end):'';
        if(end>=0&&!literal.includes('${')&&!literal.includes('\\')){code+=raw.slice(j,end+1);j=end;continue;}
        quote='`';continue;
      }
      if (c==='"'||c==="'") { // preserve ordinary string specifiers, never interpret their contents as code
        code+=c;
        while (++j<raw.length) {code+=raw[j];if(raw[j]==='\\'&&j+1<raw.length){code+=raw[++j];continue;}if(raw[j]===c)break;}
        continue;
      }
      code+=c;
    }
    return {line:i+1,code:code.trim()};
  });
}

/** Recognize bounded top-level named function bodies for call-site attribution.
 * Unknown or unsupported syntax does not grant targeted continuation. */
function namedFunctionOwners(source:RepositorySource, rows:Array<{line:number;code:string}>):Map<number,number>{
  const out=new Map<number,number>();
  const raw=source.text.split('\n');
  if(PY.test(source.path)){
    let anchor:number|undefined, indent:number|undefined;
    for(const row of rows){const line=raw[row.line-1];if(!row.code)continue;
      if(!/^\s/.test(line)){anchor=/^(?:async\s+)?def\s+\w+\s*\([^)]*\)\s*:/.test(row.code)?row.line:undefined;indent=undefined;continue;}
      if(anchor){
        const leading=line.match(/^ +/)?.[0].length;
        if(leading===undefined||/^(?:async\s+)?def\s|^class\s/.test(row.code)){anchor=undefined;continue;}
        indent??=leading;
        if(leading===indent)out.set(row.line,anchor);
      }
    }
  }else if(JS.test(source.path)){
    let depth=0, anchor:number|undefined, pending:number[]=[];
    for(const row of rows){const code=row.code.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`/g,'');
      if(depth===0&&/^export\s+(?:async\s+)?function\s+[\w$]+\s*\([^)]*\)\s*\{$/.test(code)){anchor=row.line;pending=[];}
      else if(anchor&&depth===1)pending.push(row.line);
      depth+=[...code].reduce((n,c)=>n+(c==='{'?1:c==='}'?-1:0),0);
      if(depth<0)break;
      if(depth===0&&anchor){for(const line of pending)out.set(line,anchor);anchor=undefined;pending=[];}
    }
  }
  return out;
}

/** Resolve only unique, actually imported files in the same admitted revision. */
export function repositoryRelationships(sources: readonly RepositorySource[]): RepositoryRelationship[] {
  const usable = sources.filter(s=>/^[a-f0-9]{40}$/i.test(s.commit) && /^[a-f0-9]{40}$/i.test(s.sha) && (JS.test(s.path)||JAVA.test(s.path)||PY.test(s.path)||SQL.test(s.path)));
  const lines = new Map(usable.map(s=>[s,repositoryCodeLines(s.text)]));
  const byPath = new Map<string, RepositorySource[]>();
  const javaTypes = new Map<string, Array<{source:RepositorySource;line:number}>>();
  for(const s of usable){
    const k=s.commit+'\0'+s.path;
    byPath.set(k,[...(byPath.get(k)??[]),s]);
    if(!JAVA.test(s.path))continue;
    const rows=lines.get(s)!;
    const pkg=rows.map(r=>r.code.match(/^package\s+([\w.]+)\s*;/)?.[1]).find(Boolean);
    if(!pkg)continue;
    for(const r of rows){const decl=r.code.match(/^(?:(?:public|private|protected|abstract|final|sealed|static)\s+)*(?:class|interface|enum|record)\s+(\w+)\b/);if(!decl)continue;
      const key=s.commit+'\0'+pkg+'.'+decl[1];javaTypes.set(key,[...(javaTypes.get(key)??[]),{source:s,line:r.line}]);}
  }
  // Only unqualified, uniquely declared SQL tables in the same imported
  // revision. A matching name is not proof of a runtime database connection.
  const tables=new Map<string,Array<{source:RepositorySource;line:number}>>();
  for(const source of usable.filter(s=>SQL.test(s.path)))for(const row of lines.get(source)!){
    const match=row.code.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)\s*\(/i);
    if(match){const key=source.commit+'\0'+match[1].toLowerCase();tables.set(key,[...(tables.get(key)??[]),{source,line:row.line}]);}
  }
  const result:RepositoryRelationship[]=[];
  let importsCount=0, structuralCount=0;
  const seen=new Set<string>();
  const add=(kind:RepositoryRelationship['kind'], from:RepositoryLocation,to:RepositoryLocation,detail:string,callerLine?:number)=>{
    const key=JSON.stringify([kind,from,to,detail]);if((kind==='declared-local-import'?importsCount:structuralCount)>=80||seen.has(key))return;seen.add(key);if(kind==='declared-local-import')importsCount++;else structuralCount++;result.push({kind,from,to,detail:detail.slice(0,200),...(callerLine!==undefined?{callerLine}:{})});
  };
  const resolve=(s:RepositorySource, candidates:string[])=>{
    const found=[...new Set(candidates)].flatMap(p=>byPath.get(s.commit+'\0'+p)??[]).filter(t=>t!==s);
    return found.length===1?found[0]:undefined;
  };
  const routes=new Map<string, Array<{source:RepositorySource;line:number}>>();
  for(const s of usable){
    if(!JS.test(s.path)||!['api','backend'].includes(s.category))continue;
    for(const r of lines.get(s)!){
      const m=r.code.match(/^(?:router|app|route)\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2\s*,/i);
      if(!m||!/^\/[A-Za-z0-9/_-]*$/.test(m[3]))continue;
      const key=s.commit+'\0'+m[1].toUpperCase()+' '+m[3];routes.set(key,[...(routes.get(key)??[]),{source:s,line:r.line}]);
    }
  }
  for(const s of usable){
    const rows=lines.get(s)!;
    const owners=namedFunctionOwners(s,rows);
    const ownerForCall=(line:number,name:string)=>{const owner=owners.get(line);return owner!==undefined&&!rows[owner-1].code.match(/[\w$]+/g)?.includes(name)?owner:undefined;};
    const bindings=new Map<string,{target:RepositorySource;line:number;callable?:boolean}>();
    for(const r of rows){
      if(JS.test(s.path)){
        const m=r.code.match(/^import\s+(.+?)\s+from\s*['"](\.[^'"]+)['"]\s*;?$/)
          ?? r.code.match(/^(?:const|let|var)\s+(.+?)\s*=\s*require\(\s*['"](\.[^'"]+)['"]\s*\)\s*;?$/);
        const side=r.code.match(/^import\s*['"](\.[^'"]+)['"]\s*;?$/);
        const spec=m?.[2]??side?.[1];if(!spec)continue;
        const base=posix.normalize(posix.join(posix.dirname(s.path),spec));if(base.startsWith('../')||base==='..'||base.startsWith('/'))continue;
        const target=resolve(s,[base,...['.ts','.tsx','.js','.jsx','.mjs','.cjs'].flatMap(ext=>[base+ext,base+'/index'+ext])]);if(!target)continue;
        add('declared-local-import',location(s,r.line),location(target,1),spec);
        // Only named imports with matching explicit export declarations qualify for a handler edge.
        const named=m?.[1].match(/^\{\s*(.*?)\s*\}$/)?.[1];
        if(!named||!r.code.startsWith('import '))continue;
        for(const part of named.split(',')){
          const binding=part.trim().match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);if(!binding)continue;
          const decl=lines.get(target)!.filter(row=>row.code.match(/^export\s+(?:async\s+)?(?:function|const|class)\s+([\w$]+)/)?.[1]===binding[1]);
          if(decl.length===1)bindings.set(binding[2]??binding[1],{target,line:decl[0].line,callable:/^export\s+(?:async\s+)?function\s+/.test(decl[0].code)});
        }
      }else if(JAVA.test(s.path)){
        const spec=r.code.match(/^import\s+([\w.]+)\s*;$/)?.[1];if(!spec)continue;
        const found=javaTypes.get(s.commit+'\0'+spec);if(found?.length===1&&found[0].source!==s)add('declared-local-import',location(s,r.line),location(found[0].source,found[0].line),spec);
      }else if(PY.test(s.path)){
        const m=r.code.match(/^from\s+(\.+)([\w.]+)\s+import\s+(.+)$/);if(!m)continue;
        let dir=posix.dirname(s.path);for(let i=1;i<m[1].length;i++)dir=posix.join(dir,'..');
        const base=posix.normalize(posix.join(dir,m[2].replace(/\./g,'/')));if(base.startsWith('../')||base.startsWith('/'))continue;
        const target=resolve(s,[base+'.py',base+'/__init__.py']);if(!target)continue;
        add('declared-local-import',location(s,r.line),location(target,1),m[1]+m[2]);
        for(const part of m[3].split(',')){
          const binding=part.trim().match(/^([\w]+)(?:\s+as\s+([\w]+))?$/);if(!binding)continue;
          const decl=lines.get(target)!.filter(row=>row.code.match(/^(?:async\s+)?def\s+(\w+)\s*\(/)?.[1]===binding[1]);
          if(decl.length===1)bindings.set(binding[2]??binding[1],{target,line:decl[0].line,callable:true});
        }
      }
    }
    // These are call-site spelling observations, not a resolved call graph.
    // Reject obvious local rebinding; lexical scoping/DI/runtime are unknown.
    const localNames=new Set(rows.flatMap(row=>[
      row.code.match(/^(?:(?:export|async)\s+)*(?:const|let|var|function|class|def)\s+([\w$]+)/)?.[1],
      row.code.match(/^([\w$]+)\s*=/)?.[1],
    ].filter((name):name is string=>Boolean(name))));
    const djangoPath=PY.test(s.path)&&!localNames.has("path")&&rows.some(row=>/^from\s+django\.urls\s+import\s+path(?:\s*,|$)/.test(row.code));
    if(JS.test(s.path)||PY.test(s.path))for(const r of rows){
      const call=r.code.match(/^(?:(?:return|await)\s+)*(?:(?:const|let|var)\s+[\w$]+\s*=\s*(?:await\s+)?)?([\w$]+)\s*\(/);
      const name=call?.[1], binding=name?bindings.get(name):undefined;
      if(binding?.callable && name && !localNames.has(name)){
        add('named-import-call',location(s,r.line),location(binding.target,binding.line),`${name} (call spelling matches named import; binding and runtime unverified)`,ownerForCall(r.line,name));
      }
      const sqlCall=r.code.match(/^(?:(?:return|await)\s+)*(?:(?:const|let|var)\s+[\w$]+\s*=\s*(?:await\s+)?)?(?:db|database|pool|client|cursor)\.(?:query|execute)\(\s*(['"`])([^'"`\\]+)\1\s*(?:,|\))/i);
      const sql=sqlCall?.[2].trim().replace(/;$/, '')??'';
      const read=sql.match(/^SELECT\s+[\w.*, ]+\s+FROM\s+([A-Za-z_]\w*)(?:\s+WHERE\s+[\w? $=<>.]+)?$/i);
      const write=sql.match(/^INSERT\s+INTO\s+([A-Za-z_]\w*)\s*\([\w, ]+\)\s+VALUES\s*\([\w$?, ]+\)$/i)
        ??sql.match(/^UPDATE\s+([A-Za-z_]\w*)\s+SET\s+[\w? $=,.]+(?:\s+WHERE\s+[\w? $=<>.]+)?$/i)
        ??sql.match(/^DELETE\s+FROM\s+([A-Za-z_]\w*)(?:\s+WHERE\s+[\w? $=<>.]+)?$/i);
      const table=(read??write)?.[1];
      const declared=table?tables.get(s.commit+'\0'+table.toLowerCase()):undefined;
      if(table&&declared?.length===1)add(read?'literal-sql-read':'literal-sql-write',location(s,r.line),location(declared[0].source,declared[0].line),`${table} (literal SQL name matches schema; runtime connection unverified)`,owners.get(r.line));
      if(djangoPath){
        const route=r.code.match(/^path\(\s*(['"])([^'"]*)\1\s*,\s*(\w+)\s*(?:,|\))/);
        const target=route&&bindings.get(route[3]);
        if(route&&target?.callable)add('django-path-import',location(s,r.line),location(target.target,target.line),`${route[2]} → ${route[3]} (declared path; runtime routing unknown)`);
      }
    }
    if(JS.test(s.path))for(const r of rows){
      if(s.category==='frontend'){
        const prefix='^(?:(?:const|let|var)\\s+[\\w$]+\\s*=\\s*)?(?:await\\s+)?';
        const request=r.code.match(new RegExp(prefix+"axios\\.(get|post|put|patch|delete)\\(\\s*(['\"`])([^'\"`]+)\\2(?:\\s*,|\\s*\\))",'i'));
        const fetchRequest=r.code.match(new RegExp(prefix+"fetch\\(\\s*(['\"`])([^'\"`]+)\\1\\s*\\)",'i'));
        const method=request?.[1].toUpperCase()??(fetchRequest?'GET':undefined), literal=request?.[3]??fetchRequest?.[2];
        if(method&&literal&&/^\/[A-Za-z0-9/_-]*$/.test(literal)){
          const matches=routes.get(s.commit+'\0'+method+' '+literal);
          if(matches?.length===1)add('literal-request-route',location(s,r.line),location(matches[0].source,matches[0].line),`${method} ${literal} (literal match; mount prefix and runtime target unknown)`);
        }
      }
      const route=r.code.match(/^(?:router|app|route)\.(get|post|put|patch|delete)\(\s*(['"])([^'"]+)\2\s*,\s*([\w$]+)\s*\)\s*;?$/i);
      const binding=route&&bindings.get(route[4]);if(route&&binding)add('route-handler-import',location(s,r.line),location(binding.target,binding.line),`${route[1].toUpperCase()} ${route[3]} → ${route[4]}`);
      // A direct named middleware chain is an observed registration, not proof of enforcement.
      const chain=r.code.match(/^(?:router|app|route)\.(get|post|put|patch|delete)\(\s*(['"])([^'"]+)\2\s*,\s*([\w$]+(?:\s*,\s*[\w$]+)+)\s*\)\s*;?$/i);
      if(chain){const names=chain[4].split(',').map(n=>n.trim());for(const [i,name] of names.entries()){const target=bindings.get(name);if(target)add(i===names.length-1?'route-handler-import':'route-middleware-import',location(s,r.line),location(target.target,target.line),`${chain[1].toUpperCase()} ${chain[3]} → ${name} (declared chain position ${i+1}; runtime enforcement unknown)`);}}

    }
  }
  const java=javaRepositoryRelationships(usable,s=>lines.get(s)!);
  const unique=result.filter(e=>{
    if(!['route-handler-import','route-middleware-import'].includes(e.kind))return true;
    const m=e.detail.match(/^(GET|POST|PUT|PATCH|DELETE) (\/[A-Za-z0-9/_-]+) → /);
    const key=m&&`${m[1]} ${m[2]}`;
    return !key||(routes.get(e.from.commit+'\0'+key)?.length??0)<2;
  });
  return java.length||unique.length>80?[...unique.filter(e=>e.kind!=='declared-local-import'),...java,...unique.filter(e=>e.kind==='declared-local-import')].slice(0,80):unique;
}
