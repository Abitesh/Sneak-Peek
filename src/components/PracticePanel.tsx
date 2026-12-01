import { useEffect, useRef, useState } from 'react';
import { MeetingModelSelector } from './ui/MeetingModelSelector';
import type { ProjectRecord } from '../types/projects';
type Session={id:string;category:string;projectIds:string[];focus?:string;questions:Array<{id:string;text:string;projectId?:string;answer:string;feedback?:string;parentId?:string}>};
type Coaching={wordCount:number;note:string;followUp:string;cues:Array<{label:string;status:'mentioned'|'not-detected';suggestion:string}>};
type Progress={answered:number;total:number;observations:Array<{id:string;question:string;hasAnswer:boolean;sourceAvailable:boolean;priorAnswerChanged:boolean;coaching?:Coaching}>};
const categories=[['technical','Technical'],['coding','Coding / DSA'],['fundamentals','CS Fundamentals'],['projects','Projects'],['resume','Résumé'],['system_design','System design'],['behavioral','Behavioral'],['followup','Follow-up']];
const control='rounded-lg border border-border-subtle bg-bg-elevated p-2 text-sm text-text-primary';
export function PracticePanel(){
 const [sessions,setSessions]=useState<Session[]>([]),[session,setSession]=useState<Session|null>(null),[category,setCategory]=useState('technical');
 const [projects,setProjects]=useState<ProjectRecord[]>([]),[selected,setSelected]=useState<string[]>([]),[index,setIndex]=useState(0),[answer,setAnswer]=useState('');
 const [focus,setFocus]=useState(''),[coaching,setCoaching]=useState<Coaching|null>(null),[progress,setProgress]=useState<Progress|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState('');
 const [meetings,setMeetings]=useState<Array<{id:string;title:string}>>([]),[review,setReview]=useState<any>(null);
 const owner=useRef<symbol|null>(null),cancelled=useRef(false);
 const value=(r:{success:boolean;value?:any;error?:string})=>{if(!r.success)throw new Error(r.error||'Practice operation failed.');return r.value;};
 async function refresh(){const [s,p,m]=await Promise.all([window.electronAPI.practiceList(),window.electronAPI.projectsList(),window.electronAPI.practiceMeetings()]);setSessions(value(s));setProjects(value(p));setMeetings(value(m));}
 useEffect(()=>{void refresh().catch(()=>setError('Practice could not be loaded.'));return()=>{if(owner.current){cancelled.current=true;owner.current=null;void window.electronAPI.cancelChatStream();}};},[]);
 const question=session?.questions[index];
 useEffect(()=>{setAnswer(question?.answer ?? '');setFeedback(question?.feedback ?? '');setCoaching(null);setProgress(null);},[session?.id,question?.id]);
 async function save(){if(!session||!question)return;const updated=value(await window.electronAPI.practiceAnswer(session.id,question.id,answer));setSession(updated);setFeedback(updated.questions.find((q:Session['questions'][number])=>q.id===question.id)?.feedback??'');setSessions(current=>current.map(s=>s.id===updated.id?updated:s));return updated;}
 const run=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Practice operation failed.');}finally{setBusy(false);}};
 async function askFeedback(){
  if(!session||!question||!answer.trim()||owner.current)return;
  await run(async()=>{
   const token=Symbol();owner.current=token;cancelled.current=false;
   const current=()=>owner.current===token&&!cancelled.current;
   setFeedback('');
   try{
    await save();if(!current())return;
    setFeedback('');
    const response=await window.electronAPI.practiceGenerateFeedback(session.id,question.id);
    if(!current())return;
    const updated=value(response);setFeedback(updated.questions.find((q:Session['questions'][number])=>q.id===question.id)?.feedback??'');setSession(updated);setSessions(current=>current.map(s=>s.id===updated.id?updated:s));
   }finally{if(owner.current===token)owner.current=null;}

  });
 }
 return <section className="space-y-5 text-text-primary" aria-label="Practice and session review">
  <header><h2 className="text-xl font-semibold">Practice & session review</h2><p className="text-sm text-text-secondary mt-1">Text-first practice works offline. AI feedback is optional and uses your selected model.</p></header>
  {error&&<p role="alert" className="text-sm text-red-400">{error}</p>}
  <div className="flex flex-wrap gap-2"><select aria-label="Practice category" className={control} value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
   <button disabled={busy} className="rounded-lg px-3 py-2 bg-accent-primary text-white text-sm" onClick={()=>void run(async()=>{const created=value(await window.electronAPI.practiceCreate(category,category==='projects'?selected:[],category==='projects'?'':focus));setSession(created);setIndex(0);await refresh();})}>Start text practice</button>
   <select aria-label="Saved practice session" className={control} value={session?.id??''} disabled={busy} onChange={e=>{setSession(sessions.find(s=>s.id===e.target.value)??null);setIndex(0);}}><option value="">Saved practice sessions</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.category} · {s.questions.filter(q=>q.answer.trim()).length}/{s.questions.length} answered</option>)}</select></div>
  {category!=='projects'&&<label className="block text-sm text-text-secondary">Optional practice topic or role<input className={control+' w-full mt-1'} value={focus} maxLength={160} disabled={busy} onChange={e=>setFocus(e.target.value)} placeholder="e.g. Backend engineering"/></label>}
  {category==='projects'&&<fieldset className="rounded-xl border border-border-subtle p-3 space-y-2"><legend className="px-1 text-sm">Available projects</legend>{projects.filter(p=>p.enabled).map(project=><label className="flex items-center gap-2 text-sm" key={project.id}><input type="checkbox" checked={selected.includes(project.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,project.id]:ids.filter(id=>id!==project.id))}/>{project.name}</label>)}{!projects.some(p=>p.enabled)&&<p className="text-sm text-text-secondary">Add or enable a project in Projects first.</p>}</fieldset>}
  {session&&question&&<article className="rounded-xl border border-border-subtle p-4 space-y-4">
   <div className="flex justify-between gap-3 text-xs text-text-secondary"><span>Question {index+1} of {session.questions.length}</span><span>{session.questions.filter(q=>q.answer.trim()).length} saved answers</span></div>
   <h3 className="font-medium">{question.text}</h3>
   {question.parentId&&<p className="text-xs text-text-secondary">Follow-up based on your saved earlier answer.</p>}
   <label className="block text-sm text-text-secondary">Your answer<textarea aria-label="Practice answer" value={answer} disabled={busy} onChange={e=>{setAnswer(e.target.value);setFeedback('');setCoaching(null);setProgress(null);}} className={control+' w-full min-h-[160px] mt-2'} maxLength={32000}/></label>
   <div className="flex flex-wrap items-center gap-3 text-sm">
    <button disabled={busy} className={control} onClick={()=>void run(async()=>{await save();await refresh();})}>Save answer</button>
    <button disabled={busy||index===0} onClick={()=>void run(async()=>{await save();setIndex(i=>i-1);})}>Previous</button>
    <button disabled={busy||index>=session.questions.length-1} onClick={()=>void run(async()=>{await save();setIndex(i=>i+1);})}>Next question</button>
    <button disabled={busy||!answer.trim()} className={control} onClick={()=>void run(async()=>{await save();setCoaching(value(await window.electronAPI.practiceCoaching(session.id,question.id)));})}>Review answer locally</button>
    <button disabled={busy||!answer.trim()||!!question.parentId} className={control} onClick={()=>void run(async()=>{await save();const result=value(await window.electronAPI.practiceFollowUp(session.id,question.id));setSession(result.session);setSessions(current=>current.map(s=>s.id===result.session.id?result.session:s));setIndex(result.session.questions.findIndex((q:Session['questions'][number])=>q.id===result.questionId));})}>Practice follow-up</button>
    <button disabled={busy} className={control} onClick={()=>void run(async()=>{await save();setProgress(value(await window.electronAPI.practiceReview(session.id)));})}>Review progress</button>
    <MeetingModelSelector/>
    <button disabled={busy||!answer.trim()} className={control} onClick={()=>void askFeedback()}>Request AI feedback</button>
    {owner.current&&<button className="text-red-400" onClick={()=>{cancelled.current=true;setFeedback('');void window.electronAPI.cancelChatStream();}}>Stop feedback</button>}
   </div>
   <p className="text-xs text-text-secondary">Only Request AI feedback sends this saved question, draft and authorized selected project evidence to your configured model. It may consume provider credits. No microphone capture starts here.</p>
   {coaching&&<div className="rounded-lg bg-bg-elevated p-3 space-y-2"><h4 className="font-medium text-sm">Local coaching checklist · {coaching.wordCount} words</h4><p className="text-xs text-text-secondary">{coaching.note}</p>{coaching.cues.map(c=><p key={c.label} className="text-sm"><strong>{c.label} · {c.status==='mentioned'?'Wording detected':'Consider adding'}</strong> — {c.suggestion}</p>)}<p className="text-sm">Suggested follow-up: {coaching.followUp}</p></div>}
   {progress&&<div className="rounded-lg bg-bg-elevated p-3 space-y-2"><h4 className="font-medium text-sm">Practice progress · {progress.answered}/{progress.total} saved answers</h4>{progress.observations.map(o=><div key={o.id} className="border-t border-border-subtle pt-2 text-sm"><p>{o.question}</p><p className="text-xs text-text-secondary">{!o.sourceAvailable?'Project unavailable':!o.hasAnswer?'Not answered':o.priorAnswerChanged?'Follow-up based on an earlier answer':'Saved answer'}</p>{o.coaching?.cues.filter(c=>c.status==='not-detected').map(c=><p key={c.label} className="text-xs">Next practice: {c.suggestion}</p>)}</div>)}</div>}
   {feedback&&<div className="rounded-lg bg-bg-elevated p-3"><h4 className="text-xs text-text-secondary mb-2">AI feedback · verify factual claims</h4><p className="text-sm whitespace-pre-wrap">{feedback}</p></div>}
   <button disabled={busy} className="text-xs text-red-400" onClick={()=>{if(confirm('Delete this practice draft and its saved feedback?'))void run(async()=>{value(await window.electronAPI.practiceDelete(session.id));setSession(null);await refresh();});}}>Delete practice session</button>
  </article>}
  <section className="rounded-xl border border-border-subtle p-4 space-y-3"><h3 className="font-medium">Review a saved meeting</h3>
   <select aria-label="Review saved meeting" className={control+' w-full'} defaultValue="" onChange={e=>{const id=e.target.value;if(id)void run(async()=>{setReview(value(await window.electronAPI.practiceMeetingReview(id)));});}}><option value="">Choose a meeting</option>{meetings.map(m=><option value={m.id} key={m.id}>{m.title}</option>)}</select>
   {review&&<div className="space-y-3"><h4>{review.title}</h4><p className="text-xs text-text-secondary">{review.note}</p>{review.summary&&<details><summary className="text-sm cursor-pointer">Saved summary · verify against transcript</summary><p className="text-sm whitespace-pre-wrap mt-2">{review.summary}</p></details>}{!!review.topics?.length&&<p className="text-sm text-text-secondary">Recorded topics: {review.topics.join(', ')}</p>}{review.suggestions?.map((suggestion:string)=><p key={suggestion} className="text-xs text-text-secondary">{suggestion}</p>)}{!review.questions.length&&<p className="text-sm text-text-secondary">No question-shaped transcript entries were found.</p>}{review.questions.map((q:any,i:number)=><div key={i} className="border-t border-border-subtle pt-3"><p className="text-xs text-text-secondary">{q.speaker==='user'?'Me':'Other speaker'} · recorded timestamp {q.timestamp}</p><p className="text-sm">{q.question}</p><p className="text-sm mt-2 text-text-secondary whitespace-pre-wrap">{q.recordedAnswer||'No generated answer recorded before the next question.'}</p></div>)}</div>}
  </section>
 </section>;
}
