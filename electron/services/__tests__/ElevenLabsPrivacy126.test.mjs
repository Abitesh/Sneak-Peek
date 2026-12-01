import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import ts from 'typescript';

// Execute the actual adapter with controlled sockets and disk spy, not the network.
function fixture(){
 const logs=[],writes=[],opens=[],sockets=[],errors=[],transcripts=[];
 class Socket extends EventEmitter {
  static OPEN=1; readyState=1;
  constructor(){super();sockets.push(this);}
  send(data){writes.push(JSON.parse(data));}
  close(){this.readyState=3;this.emit('close',1000,Buffer.from('SECRET_CLOSE_REASON'));}
 }
 const log=(...args)=>logs.push(args.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' '));
 const output=ts.transpileModule(fs.readFileSync(new URL('../../audio/ElevenLabsStreamingSTT.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const exports={};const context={exports,Buffer,Int16Array,Error,process:{env:{NODE_ENV:'development'}},console:{log,warn:log,error:log},setTimeout,clearTimeout,require(id){
  if(id==='events')return {EventEmitter};if(id==='ws')return Socket;
  if(id==='./wsSafeTeardown')return {safeDetachAndClose:ws=>{ws.removeAllListeners();ws.close();}};
  if(id==='./dnsHelpers')return {streamingStttWsOptions:x=>x};if(id==='../config/languages')return {RECOGNITION_LANGUAGES:{}};
  if(id==='fs')return {createWriteStream:p=>{opens.push(p);return {write:data=>opens.push(data),end(){}};}};
  if(id==='os')return {homedir:()=>'/disposable'};if(id==='path')return {join:(...x)=>x.join('/')};throw Error('Unexpected import '+id);
 }};
 vm.runInNewContext(output,context);const stt=new exports.ElevenLabsStreamingSTT('SECRET_KEY');stt.on('error',e=>errors.push(e));stt.on('transcript',t=>transcripts.push(t));
 const start=()=>{stt.setSampleRate(16000);stt.start();const socket=sockets.at(-1);socket.emit('open');return socket;};
 const message=(socket,value)=>socket.emit('message',Buffer.from(JSON.stringify(value)));
 return {stt,start,message,logs,writes,opens,errors,transcripts};
}
test('ElevenLabs development prewarm and captured PCM never create a raw recording; audio still reaches the selected socket',()=>{
 const f=fixture();const s=f.start();f.message(s,{message_type:'session_started',config:{private:'SECRET_SESSION'}});const pcm=Buffer.alloc(8000,23);f.stt.write(pcm);f.stt.stop();
 assert.equal(f.opens.length,0,'no raw-audio file or disk writes');assert.equal(f.writes.length,1);assert.deepEqual(Buffer.from(f.writes[0].audio_base_64,'base64'),pcm);
 assert.doesNotMatch(f.logs.join('\n'),/SECRET_SESSION|SECRET_KEY|SECRET_CLOSE_REASON/);
});
test('provider transcript contents and malformed payloads do not enter diagnostics, while partial/final text is delivered unchanged',()=>{
 const f=fixture();const s=f.start();f.message(s,{message_type:'session_started'});f.message(s,{message_type:'partial_transcript',text:'PRIVATE_PARTIAL'});f.message(s,{message_type:'committed_transcript',text:'PRIVATE_FINAL'});s.emit('message',Buffer.from('PRIVATE_INVALID_JSON'));f.stt.stop();
 assert.deepEqual(f.transcripts.map(t=>[t.text,t.isFinal]),[['PRIVATE_PARTIAL',false],['PRIVATE_FINAL',true]]);assert.doesNotMatch(f.logs.join('\n'),/PRIVATE_/);
});
test('auth, quota and network errors retain safe actionable categories without passing raw provider objects to main',()=>{
 const f=fixture();const s=f.start();f.message(s,{message_type:'quota_error',error:{message:'transcription_quota_exceeded PRIVATE_ACCOUNT'}});s.emit('error',new Error('429 PRIVATE_SOCKET'));f.message(s,{message_type:'auth_error',message:'PRIVATE_KEY'});
 assert.equal(f.errors.length,3);assert.ok(f.errors.every(e=>e instanceof Error));assert.match(f.errors[0].message,/quota exceeded/);assert.match(f.errors[1].message,/rate limited/);assert.match(f.errors[2].message,/authentication failed/);assert.doesNotMatch(f.logs.join('\n')+'\n'+f.errors.map(e=>e.message).join('\n'),/PRIVATE_/);f.stt.stop();
});
