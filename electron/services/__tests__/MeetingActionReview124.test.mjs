import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { buildMeetingActionReview, readMeetingActionReview, loadMeetingActionReviewSource, copyMeetingActionReview } from '../../../dist-electron/electron/services/meeting/MeetingActionReview.js';
const row = (speaker,text,timestamp=1000,origin) => ({speaker,text,timestamp,...(origin?{origin}:{})});
const meeting = (transcript,id='m1') => ({id,title:'Synthetic planning',transcript});
const review = (...rows) => buildMeetingActionReview(meeting(rows));

test('explicit decisions and commitments retain exact quote, timestamp, owner and literal due timezone', () => {
  const r=review(row('user','We decided to use PostgreSQL.',1000),row('interviewer','Alice will send the report by Friday at 5 pm IST.',2000),row('user','Open question: Which environment should we use?',3000));
  assert.equal(r.items.length,3); assert.deepEqual(r.items.map(x=>x.kind),['decision','action','question']);
  assert.equal(r.items[1].owner,'Alice');assert.equal(r.items[1].deadline,'Friday at 5 pm IST');
  assert.deepEqual(r.items[1].evidence,[{speaker:'Remote/unknown speaker',timestamp:2000,quote:'Alice will send the report by Friday at 5 pm IST.'}]);
  assert.match(r.followUpDraft,/Action to confirm: send the report/);assert.match(r.report,/2000 ms/);
});
test('first person microphone is distinct from mixed remote channel; you/we remain unresolved',()=>{
 const r=review(row('user',"I'll review the patch."),row('interviewer','I will check the logs.',2000),row('system','You will write the notes.',3000),row('user','We will schedule a meeting.',4000));
 assert.deepEqual(r.items.map(x=>x.owner),['Me (microphone)',null,null,null]);assert.ok(r.items.every(x=>x.deadline===null));
 assert.match(r.followUpDraft,/owner: please confirm/);
});
test('AI turns, questions, hypothetical, quoted and multi-sentence clauses are not promoted into commitments',()=>{
 const r=review(row('assistant','Alice will steal the report.'),row('ai','Decision: Invent a fact.'),row('model','Alice will publish the key.'),row('user','Alice will publish the key.',5000,'assistant'),row('user','Will Alice send the report?'),row('user','Alice will send it if approved.'),row('user','Alice will send it. Bob disagreed.'),row('user','"Alice will send the report."'),row('user','Maybe Alice will send the report.'),row('user','Alice will be ready.'));
 assert.equal(r.items.length,0);assert.equal(r.followUpDraft,'');assert.match(r.warnings.join(' '),/does not prove/);
});
test('same explicit owner/task deadline correction updates literal date and retains both source observations',()=>{
 const r=review(row('interviewer','Alice will send the report by Friday.',1000),row('user','Alice will send the report by Monday instead.',2000));
 assert.equal(r.items.length,1);assert.equal(r.items[0].deadline,'Monday');assert.equal(r.items[0].evidence.length,2);assert.equal(r.items[0].status,'open');assert.doesNotMatch(r.followUpDraft,/Friday/);
});
test('conflicting dates without correction require review rather than silently guessing',()=>{
 const r=review(row('user','Alice will send the report by Friday.',1000),row('user','Alice will send the report by Monday.',2000));
 assert.equal(r.items[0].status,'review');assert.equal(r.followUpDraft,'');assert.equal(r.items[0].evidence.length,2);
});
test('negated and completed exact commitments do not become pending follow-up tasks',()=>{
 const r=review(row('user','Alice will send the report.',1000),row('user',"Alice won't send the report.",2000),row('user','Bob will review the patch.',3000),row('user','Bob completed: review the patch.',4000),row('user','Carol will test the service.',5000));
 assert.deepEqual(r.items.map(x=>x.status),['cancelled','completed','open']);assert.match(r.followUpDraft,/test the service/);assert.doesNotMatch(r.followUpDraft,/send the report|review the patch/);
});
test('unknown remote owner cannot resolve a cancellation or reopen a completed commitment',()=>{
 const r=review(row('interviewer','I will send the report.',1000),row('interviewer','I will not send the report.',2000),row('user','Alice will review the patch.',3000),row('user','Alice completed: review the patch.',4000),row('user','Alice will review the patch.',5000));
 assert.deepEqual(r.items.map(x=>x.status),['review','cancelled','review']);assert.equal(r.followUpDraft,'');
});
test('duplicate final events do not duplicate exact observations; distinct tasks and owners remain separate',()=>{
 const a=row('interviewer','I will send the report.',1000);const b=row('user','Alice will check the logs.',2000);
 const r=review(a,a,b,b,row('user','Bob will check the logs.',3000),row('user','Alice will check the patch.',4000));
 assert.equal(r.items.length,4);assert.ok(r.items.every(x=>x.evidence.length===1));
});
test('generated summaries and assistant answers cannot supply action evidence, empty transcript returns honest result',()=>{
 const r=buildMeetingActionReview({...meeting([]),detailedSummary:{actionItemsV3:[{text:'Fake task',owner:'Alice'}]},summary:'Fake commitment',usage:[{answer:'Alice will send a secret'}]});
 assert.equal(r.items.length,0);assert.doesNotMatch(r.report,/Fake|secret/);
});
test('current exact meeting scope, stale transcript and deleted meeting reject copy',()=>{
 const data=new Map([['m1',meeting([row('user','Alice will send the report.')])],['m2',meeting([row('user','Bob will check the logs.')],'m2')]]);const read=id=>data.get(id)??null;
 const first=readMeetingActionReview('m1',undefined,read);assert.equal(first.success,true);assert.doesNotMatch(first.value.report,/Bob/);
 assert.equal(readMeetingActionReview('m1',first.value.version,read).success,true);
 data.get('m1').transcript.push(row('user','Alice will not send the report.',2000));
 assert.equal(readMeetingActionReview('m1',first.value.version,read).success,false);
 const latest=readMeetingActionReview('m1',undefined,read);assert.equal(latest.value.items[0].status,'cancelled');
 data.delete('m1');assert.equal(readMeetingActionReview('m1',latest.value.version,read).success,false);
 assert.equal(readMeetingActionReview('m1',undefined,()=>data.get('m2')).success,false);
});
test('invalid IPC inputs and read failures fail closed without exposing underlying error',()=>{
 const noRead=()=>{throw Error('private credential');};
 assert.match(readMeetingActionReview({id:'m1'},undefined,noRead).error,/Invalid/);
 assert.match(readMeetingActionReview('m1','forged',noRead).error,/Invalid/);
 assert.equal(readMeetingActionReview('m1',undefined,noRead).error,'Could not read the saved meeting action review.');
});
test('bounded review refuses excessive input and suppresses draft when coverage or item bounds are exceeded',()=>{
 assert.throws(()=>buildMeetingActionReview(meeting(Array.from({length:2001},()=>row('user','I will check.')))),/limit/);
 assert.throws(()=>buildMeetingActionReview(meeting([row('user','x'.repeat(600001))])),/limit/);
 const r=review(row('user','Alice will send the report.'),row('user','x'.repeat(1001),2000));assert.equal(r.items[0].status,'review');assert.equal(r.followUpDraft,'');assert.match(r.warnings.join(' '),/bounds/);
 const capped=buildMeetingActionReview(meeting(Array.from({length:61},(_,i)=>row('user',`Alice will check item ${i}.`,i))));assert.equal(capped.items.length,60);assert.equal(capped.followUpDraft,'');
});
test('real source wires saved meeting read, version-checked copy, invalidation and transcript navigation only',()=>{
 const src=p=>fs.readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
 const ipc=src('electron/ipcHandlers.ts'),preload=src('electron/preload.ts'),types=src('src/types/electron.d.ts'),panel=src('src/components/MeetingActionReviewPanel.tsx'),details=src('src/components/MeetingDetails.tsx');
 const handler=ipc.slice(ipc.indexOf("safeHandle('meeting:action-review'"),ipc.indexOf('// GLOBAL MEETING SEARCH V2'));
 assert.match(handler,/readMeetingActionReview\(id, undefined, meetingId => loadMeetingActionReviewSource\(DatabaseManager\.getInstance\(\)\.getDb\(\), meetingId\)\)/);
 assert.match(handler,/copyMeetingActionReview\(id, version, kind, meetingId => loadMeetingActionReviewSource\(DatabaseManager\.getInstance\(\)\.getDb\(\), meetingId\), text => clipboard\.writeText\(text\)\)/);
 assert.doesNotMatch(handler,/LLMHelper|generate|fetch\(|sendMail|calendar/i);
 assert.match(preload,/getMeetingActionReview: id => ipcRenderer\.invoke\('meeting:action-review', id\)/);
 assert.match(preload,/copyMeetingActionReview: \(id, version, kind\) => ipcRenderer\.invoke\('meeting:action-review-copy', id, version, kind\)/);
 assert.match(types,/getMeetingActionReview: \(id: string\)/);
 assert.match(panel,/copyMeetingActionReview\?\.\(meetingId, current.version, copy\)/);assert.match(panel,/onMeetingsUpdated/);assert.match(panel,/operation\.current !== token/);assert.doesNotMatch(panel,/navigator\.clipboard\.writeText/);
 assert.match(details,/<MeetingActionReviewPanel key=\{meeting.id\}/);assert.match(details,/onEvidence=\{timestamp => jumpToEvidence\(\[\{ timestamp \}\]\)\}/);
});

test('same timestamp conflicting observations and compound commitments are not resolved by arbitrary order',()=>{
 const r=review(row('user','Alice will send the report by Friday.',1000),row('user','Alice will send the report by Monday instead.',1000),row('user','Bob will send the draft and Carol will review it.',2000));
 assert.equal(r.items.length,1);assert.equal(r.items[0].status,'review');assert.equal(r.followUpDraft,'');
});
test('actual SQLite saved-meeting read is exact, bounded, and copy requires current revision',()=>{
 const db=new Database(':memory:');
 try {
  db.exec(`CREATE TABLE meetings(id TEXT PRIMARY KEY,title TEXT); CREATE TABLE transcripts(id INTEGER PRIMARY KEY AUTOINCREMENT,meeting_id TEXT,speaker TEXT,content TEXT,timestamp_ms INTEGER);`);
  db.prepare('INSERT INTO meetings VALUES(?,?)').run('m1','One');db.prepare('INSERT INTO meetings VALUES(?,?)').run('m2','Two');
  const add=db.prepare('INSERT INTO transcripts(meeting_id,speaker,content,timestamp_ms) VALUES(?,?,?,?)');
  add.run('m1','user','Alice will send the report by Friday.',1000);add.run('m2','user','Bob will share private logs.',1000);
  const read=id=>loadMeetingActionReviewSource(db,id), copied=[];
  const r=readMeetingActionReview('m1',undefined,read);assert.equal(r.success,true);assert.equal(r.value.items.length,1);assert.doesNotMatch(r.value.report,/Bob|private logs/);
  const copy=(version,kind)=>copyMeetingActionReview('m1',version,kind,read,text=>copied.push(text));
  assert.equal(copy(r.value.version,'report').success,true);assert.equal(copied.length,1);
  assert.equal(copy(r.value.version,'invalid').success,false);assert.equal(copy(undefined,'report').success,false);
  add.run('m1','user','Alice will not send the report.',2000);
  assert.equal(copy(r.value.version,'report').success,false);assert.equal(copied.length,1);
  const current=readMeetingActionReview('m1',undefined,read);assert.equal(current.value.items[0].status,'cancelled');assert.equal(copy(current.value.version,'followUpDraft').success,false);
  db.prepare('DELETE FROM meetings WHERE id=?').run('m1');assert.equal(copy(current.value.version,'report').success,false);assert.equal(copied.length,1);
  assert.equal(readMeetingActionReview('m2',undefined,read).value.items.length,1);
  add.run('m2','user','x'.repeat(600001),3000);assert.match(readMeetingActionReview('m2',undefined,read).error,/limit/);
 } finally {db.close();}
});

test('explicit action labels retain stated deadline without assigning an owner, ambiguous repeated remote items stay review-required',()=>{
 const r=review(row('user','Action: send notes by Friday.',1000),row('interviewer','I will check the logs.',2000),row('interviewer','I will not check the logs.',3000),row('interviewer','I will check the logs.',4000));
 assert.equal(r.items[0].deadline,'Friday');assert.equal(r.items[0].owner,null);
 assert.deepEqual(r.items.slice(1).map(x=>x.status),['review','cancelled','review']);assert.doesNotMatch(r.followUpDraft,/check the logs/);
});
