import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readCustomStreamLines,checkLocalStreamEvent} from '../../../dist-electron/electron/llm/CustomStreamFraming.js';
test('custom stream preserves every byte across fragmented UTF-8 and JSON events',async()=>{
 const text='data: {"choices":[{"delta":{"content":"हैलो 🌍"}}]}\r\n\ndata: [DONE]\n';const bytes=new TextEncoder().encode(text);
 async function* chunks(){for(const byte of bytes)yield Uint8Array.of(byte);}
 const lines=[];for await(const line of readCustomStreamLines(chunks()))lines.push(line);
 assert.equal(lines[0],'data: {"choices":[{"delta":{"content":"हैलो 🌍"}}]}');assert.equal(lines.at(-1),'data: [DONE]');
});
test('local completion explicitly rejects length, error and malformed events',()=>{
 assert.equal(checkLocalStreamEvent('data: [DONE]'),true);
 assert.equal(checkLocalStreamEvent('data: {"choices":[{"finish_reason":"stop"}]}'),false);
 assert.throws(()=>checkLocalStreamEvent('data: {"choices":[{"finish_reason":"length"}]}'),/incomplete/);
 assert.throws(()=>checkLocalStreamEvent('data: {"error":"private diagnostics"}'),/generation failed/);
 assert.throws(()=>checkLocalStreamEvent('data: {invalid'),/malformed/);
});
test('JSON without trailing newline is retained for nonstreaming providers',async()=>{
 async function* body(){yield new TextEncoder().encode('{"response":"ok"}');}const lines=[];for await(const line of readCustomStreamLines(body()))lines.push(line);assert.deepEqual(lines,['{"response":"ok"}']);
});
