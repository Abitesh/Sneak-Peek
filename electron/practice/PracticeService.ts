import type Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { coachPractice } from './PracticeCoach';
import type { ProjectKnowledgeManager } from '../projects/ProjectKnowledgeManager';
export const PRACTICE_BANK:Record<string,string[]>={
 technical:['Explain the difference between a process and a thread.','When would you use a cache, and what can go wrong?','How do you investigate a slow API?'],
 coding:['Implement binary search and explain its boundary cases.','Find two numbers whose sum matches a target. Explain complexity.','Design an LRU cache and test its eviction behavior.'],
 fundamentals:['Explain database transactions and isolation levels.','Compare a mutex with a counting semaphore.','Explain TCP versus UDP and when each is appropriate.'],
 system_design:['Design a URL shortener. Start by clarifying requirements.','Design a location-based dispatch service and discuss failure modes.','Design a notification service for millions of users.'],
 behavioral:['Describe a difficult technical decision using a real example.','Tell me about a setback and what you learned.','How did you handle disagreement within a team?'],
 resume:['Introduce yourself using only your actual experience.','Which accomplishment can you explain with evidence?','What did you personally contribute to your most relevant project?'],
 followup:['Explain the implementation flow.','What alternatives did you consider?','What limitation would you address next?'],
};
export interface PracticeQuestion {id:string;text:string;projectId?:string;answer:string;feedback?:string;feedbackVersion?:string;answerRevision?:string;parentId?:string;parentAnswerHash?:string}
export interface PracticeSession {id:string;category:string;createdAt:string;updatedAt:string;projectIds:string[];questions:PracticeQuestion[];focus?:string}
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
/** Offline practice state. It never records audio or invokes a provider. */
export class PracticeService {
 constructor(private db:Database.Database,private projects:ProjectKnowledgeManager){db.exec('CREATE TABLE IF NOT EXISTS practice_sessions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, content_json TEXT NOT NULL)');}
 list():PracticeSession[]{return (this.db.prepare('SELECT content_json FROM practice_sessions ORDER BY updated_at DESC LIMIT 100').all() as any[]).map(row=>this.visible(JSON.parse(row.content_json)));}
 private raw(id:string):PracticeSession|undefined {const row=this.db.prepare('SELECT content_json FROM practice_sessions WHERE id=?').get(id) as any;return row?JSON.parse(row.content_json):undefined;}
 private projectVersion(q:PracticeQuestion):string|undefined {
  if(!q.projectId)return 'no-project';
  const p=this.projects.get(q.projectId);
  if(!p?.enabled||(p.indexState!==undefined&&p.indexState!=='Ready'))return undefined;
  try {
   const sources=(p.sources??[]).map(s=>{
    const row=this.db.prepare('SELECT content_hash,updated_at FROM personal_files WHERE id=?').get(s.id);
    if(s.status==='Ready'&&!row)throw new Error('Ready source missing');
    return [s.id,s.status,row];
   });
   return digest(JSON.stringify([p.id,p.revision,p.repositoryCommit,sources]));
  }catch{return undefined;}
 }
 private version(session:PracticeSession,q:PracticeQuestion){const source=this.projectVersion(q);return source===undefined?undefined:digest(JSON.stringify([session.id,q.id,q.text,q.answer,q.answerRevision,source]));}
 private visible(session:PracticeSession):PracticeSession {
  return {...session,questions:session.questions.map(q=>{const {feedbackVersion,...visible}=q;const version=q.feedback?this.version(session,q):undefined;
   // Legacy feedback has no answer/source binding. Keep it on disk but do not expose it.
   if(q.feedback&&(!version||feedbackVersion!==version))delete visible.feedback;
   return visible;
  })};
 }
 get(id:string){const session=this.raw(id);return session?this.visible(session):undefined;}
 private question(id:string,questionId:string){const session=this.raw(id);if(!session)throw new Error('Practice session not found.');const question=session.questions.find(q=>q.id===questionId);if(!question)throw new Error('Practice question not found.');return {session,question};}
 private persist(session:PracticeSession){session.updatedAt=new Date().toISOString();this.db.prepare('UPDATE practice_sessions SET updated_at=?,content_json=? WHERE id=?').run(session.updatedAt,JSON.stringify(session),session.id);return this.visible(session);}
 create(category:string,projectIds:string[]=[],focus=''):PracticeSession {
  if(!Object.hasOwn(PRACTICE_BANK,category)&&category!=='projects')throw new Error('Unknown practice category.');
  if(typeof focus!=='string'||focus.length>160||/[\u0000-\u001f]/.test(focus))throw new Error('Practice focus must be a short topic or role.');
  focus=focus.trim();
  if(!Array.isArray(projectIds)||projectIds.length>8||projectIds.some(id=>typeof id!=='string'||!this.projects.get(id)?.enabled))throw new Error('Selected project is unavailable.');
  if(category==='projects'&&!projectIds.length)throw new Error('Select at least one available project.');
  projectIds=category==='projects'?[...new Set(projectIds)]:[];
  const questions=category==='projects'?projectIds.flatMap(id=>{
   const name=this.projects.get(id)!.name;
   return [`Explain what ${name} does to a nontechnical person.`,`Explain the architecture and implementation flow of ${name}.`,`What did you personally contribute to ${name}?`,`Which technology choices and trade-offs in ${name} can you support with evidence?`].map(text=>({id:randomUUID(),text,projectId:id,answer:''}));
  }):(focus?[`Explain a core concept relevant to ${focus}.`,`Work through a representative ${category.replace('_',' ')} example relevant to ${focus}.`,`Discuss a limitation or trade-off relevant to ${focus}.`]:PRACTICE_BANK[category]).map(text=>({id:randomUUID(),text,answer:''}));
  const now=new Date().toISOString(),session={id:randomUUID(),category,createdAt:now,updatedAt:now,projectIds,questions,...(focus?{focus}:{})};
  this.db.prepare('INSERT INTO practice_sessions(id,created_at,updated_at,content_json) VALUES (?,?,?,?)').run(session.id,now,now,JSON.stringify(session));return session;
 }
 answer(id:string,questionId:string,answer:string,feedback?:string){
  const {session,question}=this.question(id,questionId);
  if(typeof answer!=='string'||answer.length>32000)throw new Error('Practice text is too large.');
  if(feedback!==undefined)throw new Error('Use version-checked feedback saving.');
  if(question.answer!==answer){delete question.feedback;delete question.feedbackVersion;question.answerRevision=randomUUID();}
  question.answer=answer;return this.persist(session);
 }
 coaching(id:string,questionId:string){
  const {session,question}=this.question(id,questionId);
  if(this.projectVersion(question)===undefined)throw new Error('Selected project is unavailable.');
  return coachPractice(session.category,question.text,question.answer);
 }
 followUp(id:string,questionId:string){
  const {session,question}=this.question(id,questionId);
  if(question.parentId)throw new Error('Only one follow-up per original question is supported.');
  if(this.projectVersion(question)===undefined)throw new Error('Selected project is unavailable.');
  if(!question.answer.trim())throw new Error('Save an answer first.');
  const existing=session.questions.find(q=>q.parentId===question.id);
  if(existing)return {session:this.visible(session),questionId:existing.id};
  if(session.questions.length>=64)throw new Error('Practice question limit reached.');
  const coaching=coachPractice(session.category,question.text,question.answer);
  const next={id:randomUUID(),text:coaching.followUp,projectId:question.projectId,answer:'',parentId:question.id,parentAnswerHash:digest(question.answer)};
  session.questions.splice(session.questions.indexOf(question)+1,0,next);
  return {session:this.persist(session),questionId:next.id};
 }
 feedbackContext(id:string,questionId:string){const {session,question}=this.question(id,questionId);const version=this.version(session,question);
  if(!version||!question.answer.trim())throw new Error('Saved answer or selected project is unavailable.');
  return {version,question:this.visible(session).questions.find(q=>q.id===questionId)!};
 }
 saveFeedback(id:string,questionId:string,version:string,feedback:string){const {session,question}=this.question(id,questionId);
  if(typeof version!=='string'||!version||this.version(session,question)!==version)throw new Error('Answer or project changed; request feedback again.');
  if(typeof feedback!=='string'||!feedback.trim()||feedback.length>32000)throw new Error('Feedback is empty or too large.');
  question.feedback=feedback;question.feedbackVersion=version;return this.persist(session);
 }
 remove(id:string){return this.db.prepare('DELETE FROM practice_sessions WHERE id=?').run(id).changes>0;}
 review(id:string){const session=this.get(id);if(!session)throw new Error('Practice session not found.');return {answered:session.questions.filter(q=>q.answer.trim()).length,total:session.questions.length,
  observations:session.questions.map(q=>({id:q.id,question:q.text,hasAnswer:Boolean(q.answer.trim()),wordCount:q.answer.trim()?q.answer.trim().split(/\s+/).length:0,hasAiFeedback:Boolean(q.feedback),sourceAvailable:this.projectVersion(q)!==undefined,followUp:q.parentId!==undefined,priorAnswerChanged:!!q.parentId&&q.parentAnswerHash!==digest(session.questions.find(parent=>parent.id===q.parentId)?.answer??''),coaching:q.answer.trim()&&this.projectVersion(q)!==undefined?coachPractice(session.category,q.text,q.answer):undefined}))};}
}
