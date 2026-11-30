import type { RepositorySource } from './RepositoryEvidence';
import type { RepositoryRelationship, RepositoryLocation } from './RepositoryRelationships';

type Row={line:number;code:string};
type Method={name:string;line:number;end:number;route?:{key:string;line:number}};
type JavaType={source:RepositorySource;name:string;qualified:string;line:number;imports:Map<string,string>;rows:Row[];methods:Method[];fields:Map<string,{type:string;line:number}>;prefixLine?:number;entityLine?:number;jpaEntity?:string;entity:boolean};
const web='org.springframework.web.bind.annotation.';
const jpa='org.springframework.data.jpa.repository.JpaRepository';
const literalPath=/^\/[A-Za-z0-9/_-]*$/;
const location=(source:RepositorySource,line:number):RepositoryLocation=>({path:source.path,commit:source.commit,blobSha:source.sha,line});
// Strip string literals before counting braces. No inference about interpolated or dynamic Java code.
const mask=(code:string)=>code.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,'""');
const delta=(code:string)=>[...mask(code)].reduce((n,c)=>n+(c==='{'?1:c==='}'?-1:0),0);
function parse(source:RepositorySource,rows:Row[]):JavaType|undefined {
  const pkg=rows.map(r=>r.code.match(/^package\s+([\w.]+);$/)?.[1]).find(Boolean);
  const types=rows.filter(r=>/^(?:(?:public|abstract|final)\s+)*(?:class|interface)\s+\w+\b/.test(r.code));
  if(!pkg||types.length!==1)return;
  const decl=types[0], match=decl.code.match(/^(?:(?:public|abstract|final)\s+)*(class|interface)\s+(\w+)\b/)!;
  if(!decl.code.endsWith('{')||delta(decl.code)!==1)return;
  const imports=new Map<string,string>();
  for(const row of rows){const spec=row.code.match(/^import\s+([\w.]+);$/)?.[1];if(spec){const name=spec.split('.').pop()!;if(imports.has(name)&&imports.get(name)!==spec)return;imports.set(name,spec);}}
  const pre=rows.filter(r=>r.line<decl.line);
  const controller=imports.get('RestController')===web+'RestController'&&pre.some(r=>r.code==='@RestController');
  const entity=['jakarta.persistence.Entity','javax.persistence.Entity'].includes(imports.get('Entity')??'')&&pre.some(r=>r.code==='@Entity');
  const prefixRows=pre.filter(r=>r.code.startsWith('@RequestMapping'));
  const prefix=prefixRows.length===1&&imports.get('RequestMapping')===web+'RequestMapping'?prefixRows[0].code.match(/^@RequestMapping\(\s*(?:value\s*=\s*)?"([^"\\]*)"\s*\)$/)?.[1]:undefined;
  const routeAllowed=controller&&(!prefixRows.length||(prefix!==undefined&&literalPath.test(prefix)));
  const repo=match[1]==='interface'&&imports.get('JpaRepository')===jpa?decl.code.match(/\bextends\s+JpaRepository<\s*(\w+)\s*,\s*\w+\s*>\s*\{$/)?.[1]:undefined;
  const type:JavaType={source,name:match[2],qualified:pkg+'.'+match[2],line:decl.line,imports,rows,methods:[],fields:new Map(),jpaEntity:repo,entity,prefixLine:prefix!==undefined?prefixRows[0].line:undefined,entityLine:entity?pre.find(r=>r.code==='@Entity')?.line:undefined};
  let depth=1, current:Method|undefined, pending:Method['route'];
  for(const row of rows.filter(r=>r.line>decl.line)){
    if(depth<=0)break;
    const code=row.code;
    if(depth===1){
      const field=code.match(/^private\s+final\s+(\w+)\s+(\w+)\s*;$/);
      if(field){if(type.fields.has(field[2]))return;type.fields.set(field[2],{type:field[1],line:row.line});}
      const mapping=code.match(/^@(Get|Post|Put|Patch|Delete)Mapping\(\s*(?:value\s*=\s*)?"([^"\\]*)"\s*\)$/);
      if(routeAllowed&&mapping&&imports.get(mapping[1]+'Mapping')===web+mapping[1]+'Mapping'&&literalPath.test(mapping[2])){
        const full=(prefix??'').replace(/\/$/,'')+mapping[2]; pending={key:mapping[1].toUpperCase()+' '+full,line:row.line};
      }else if(/^@(?:RequestMapping|GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping)\b/.test(code))pending=undefined;
      const method=code.match(/^(?:(?:public|protected|private|final|synchronized|static)\s+)+[\w.<>?, \[\]]+\s+(\w+)\s*\([^;{}]*\)\s*(?:throws\s+[\w., ]+\s*)?\{$/);
      if(method&&delta(code)===1){current={name:method[1],line:row.line,end:0,route:pending};pending=undefined;}
      else if(code&&!code.startsWith('@'))pending=undefined;
    }
    depth+=delta(code);
    if(depth<0)return;
    if(current&&depth===1){current.end=row.line;type.methods.push(current);current=undefined;}
  }
  // A truncated or structurally unbalanced type has no trusted method boundaries.
  if(depth!==0||current)return;
  return type;
}

/** Static type and literal declaration observations only. Not DI resolution,
 * overload resolution, runtime execution or a general Java parser. */
export function javaRepositoryRelationships(sources:readonly RepositorySource[],lines:(s:RepositorySource)=>Row[]):RepositoryRelationship[]{
  const types=sources.filter(s=>/\.java$/i.test(s.path)).flatMap(s=>{const t=parse(s,lines(s));return t?[t]:[];});
  const index=new Map<string,JavaType[]>();
  for(const type of types){const key=type.source.commit+'\0'+type.qualified;index.set(key,[...(index.get(key)??[]),type]);}
  const resolve=(owner:JavaType,name:string)=>{const qualified=owner.imports.get(name)??owner.qualified.slice(0,owner.qualified.lastIndexOf('.')+1)+name;const found=index.get(owner.source.commit+'\0'+qualified);return found?.length===1?found[0]:undefined;};
  const result:RepositoryRelationship[]=[];
  const routeCounts=new Map<string,number>();
  for(const type of types)for(const method of type.methods)if(method.route){const key=type.source.commit+'\0'+method.route.key;routeCounts.set(key,(routeCounts.get(key)??0)+1);}
  const inherited=new Set(['findAll','findById','existsById','count','save','saveAll','delete','deleteById']);
  for(const owner of types){
    if(owner.jpaEntity){const entity=resolve(owner,owner.jpaEntity);if(entity?.entity&&entity!==owner)result.push({kind:'java-jpa-entity',from:location(owner.source,owner.line),to:location(entity.source,entity.line),detail:`${owner.name} declares JpaRepository<${entity.name}, …>; runtime mapping unverified`.slice(0,200),callerLine:owner.line,...(entity.entityLine?{toSupportLines:[entity.entityLine]}:{})});}
    for(const method of owner.methods){
      if(owner.methods.filter(m=>m.name===method.name).length!==1||method.route&&routeCounts.get(owner.source.commit+'\0'+method.route.key)!==1)continue;
      const body=owner.rows.filter(r=>r.line>method.line&&r.line<method.end);
      let bodyDepth=1;
      for(const row of body){
        const direct=bodyDepth===1;bodyDepth+=delta(row.code);if(!direct)continue;
        const call=row.code.match(/^(?:return\s+)?(this\.)?(\w+)\.(\w+)\s*\([^;{}]*\)\s*;$/);
        if(!call)continue;
        const [,explicit,field,name]=call, fieldDecl=owner.fields.get(field);
        if(!fieldDecl)continue;const fieldType=fieldDecl.type;
        // Without explicit this, refuse any other occurrence of the field name
        // in the signature/body except the simple receiver spelling. This
        // avoids optimistic resolution of shadowing locals and parameters.
        if(!explicit){const word=new RegExp(`\\b${field}\\b`);const receiver=new RegExp(`^(?:return\\s+)?(?:this\\.)?${field}\\.\\w+\\s*\\(`);const sig=owner.rows.find(r=>r.line===method.line)!;if(word.test(sig.code)||body.some(r=>word.test(r.code.replace(receiver,''))))continue;}
        const target=resolve(owner,fieldType);if(!target||target===owner)continue;
        const found=target.methods.filter(m=>m.name===name);
        const to=found.length===1?found[0].line:found.length===0&&target.jpaEntity&&inherited.has(name)?target.line:undefined;
        if(!to)continue;
        result.push({kind:method.route?'spring-route-call':'java-field-call',from:location(owner.source,row.line),to:location(target.source,to),callerLine:method.line,fromSupportLines:[fieldDecl.line,...(method.route&&owner.prefixLine?[owner.prefixLine]:[])],...(method.route?{routeKey:method.route.key,routeLine:method.route.line}:{}),detail:`${method.route?method.route.key+' → ':''}${fieldType}.${name} (declared field type and call spelling; DI/runtime unverified)`.slice(0,200)});
      }
    }
  }
  return result;
}
