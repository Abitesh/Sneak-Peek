import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProjectSourceChunks } from '../../../dist-electron/electron/projects/RepositoryEvidence.js';
const envelope=(body,path='api/route.ts')=>`# Repository file: ${path}\nRepository: https://github.com/example/repo\nCommit: ${'a'.repeat(40)}\n## Source: ${path}\nRevision: ${'b'.repeat(40)}\nCategory: api\n${body}`;
const chunks=text=>buildProjectSourceChunks(text).filter(c=>c.metadata?.repositoryPath);
const body=(text,c)=>text.slice(c.startOffset,c.endOffset);
test('minified line is bounded, complete and Unicode safe',()=>{
  const source='x'.repeat(1499)+'😀'+'y'.repeat(2200);const text=envelope(source);const result=chunks(text);
  assert.ok(result.length>1);assert.equal(result.map(c=>body(text,c)).join(''),source);
  for(const c of result){const b=body(text,c);assert.ok(b.length<=1500);assert.ok(!/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(b));assert.equal(c.metadata.lineStart,1);assert.equal(c.metadata.lineEnd,1);assert.equal(c.metadata.columnEnd-c.metadata.columnStart+1,b.length);assert.ok(c.text.endsWith(b));}
});
test('source offsets refer to body rather than duplicate header text',()=>{
  const text=envelope('api/route.ts');const [c]=chunks(text);assert.equal(c.startOffset,text.lastIndexOf('api/route.ts'));assert.equal(body(text,c),'api/route.ts');
});
test('adjacent named declarations split at observed symbol boundaries',()=>{
  const text=envelope('export function alpha() {\n  return 1;\n}\n// function fake() {}\nexport function beta() {\n  return 2;\n}');
  const result=chunks(text);assert.deepEqual(result.map(c=>c.metadata.symbol),['alpha','beta']);assert.ok(!body(text,result[0]).includes('function beta'));assert.equal(result[1].metadata.lineStart,5);
});

test('ordinary variable initializers stay with adjacent registration and implementation context',()=>{
  const source='app.use(authMiddleware);\nconst AUTH_CANARY = true;\nlet attempts = 0;\nconst config = (1 + 2);';
  const text=envelope(source,'backend/auth.ts');const result=chunks(text);
  assert.equal(result.length,1);assert.equal(body(text,result[0]),source);
  assert.equal(result[0].metadata.lineStart,1);assert.equal(result[0].metadata.lineEnd,4);
});
test('callable variable declarations keep symbol boundaries but scalar locals remain with their function',()=>{
  const source='export const alpha = () => {\n  const value = 1;\n  return value;\n};\nexport const beta = async item => item;\nconst gamma = function() { return 3; };';
  const text=envelope(source);const result=chunks(text);
  assert.deepEqual(result.map(c=>c.metadata.symbol),['alpha','beta','gamma']);
  assert.match(body(text,result[0]),/const value = 1/);assert.equal(result[1].metadata.lineStart,5);
});
