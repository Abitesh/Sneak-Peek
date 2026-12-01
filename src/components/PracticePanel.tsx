import { useEffect, useRef, useState } from 'react';
import { MeetingModelSelector } from './ui/MeetingModelSelector';
import { Toast, ToastTitle, ToastClose } from './ui/toast';
import { createPracticeActionController, initialPracticeActionState, type PracticeAction } from '../lib/practiceActionState';
import type { ProjectRecord } from '../types/projects';
type Session={id:string;category:string;projectIds:string[];focus?:string;questions:Array<{id:string;text:string;projectId?:string;answer:string;feedback?:string;parentId?:string}>};
type Coaching={wordCount:number;note:string;followUp:string;cues:Array<{label:string;status:'mentioned'|'not-detected';suggestion:string}>};
type Progress={answered:number;total:number;observations:Array<{id:string;question:string;hasAnswer:boolean;sourceAvailable:boolean;priorAnswerChanged:boolean;coaching?:Coaching}>};
const categories=[['technical','Technical'],['coding','Coding / DSA'],['fundamentals','CS Fundamentals'],['projects','Projects'],['resume','Résumé'],['system_design','System design'],['behavioral','Behavioral'],['followup','Follow-up']];
const control='rounded-lg border border-border-subtle bg-bg-elevated p-2 text-sm text-text-primary';
const actionClass=control+' sp-practice-action';
export function PracticePanel(){
 const [sessions,setSessions]=useState<Session[]>([]),[session,setSession]=useState<Session|null>(null),[category,setCategory]=useState('technical');
 const [projects,setProjects]=useState<ProjectRecord[]>([]),[selected,setSelected]=useState<string[]>([]),[index,setIndex]=useState(0),[answer,setAnswer]=useState('');
 const [focus,setFocus]=useState(''),[coaching,setCoaching]=useState<Coaching|null>(null),[progress,setProgress]=useState<Progress|null>(null);
 const [action,setAction]=useState(initialPracticeActionState),[loading,setLoading]=useState(true),[error,setError]=useState(''),[feedback,setFeedback]=useState('');
 const [meetings,setMeetings]=useState<Array<{id:string;title:string}>>([]),[review,setReview]=useState<any>(null);
 const [controller]=useState(()=>createPracticeActionController(setAction));
 const feedbackInFlight=useRef(false);
 const busy=loading||action.pending!==null;
 const value=(r:{success:boolean;value?:any;error?:string})=>{if(!r?.success||r.value===undefined||r.value===null)throw new Error('Practice operation failed.');return r.value;};
 useEffect(()=>{let mounted=true;
  void Promise.all([window.electronAPI.practiceList(),window.electronAPI.projectsList(),window.electronAPI.practiceMeetings()]).then(([s,p,m])=>{if(mounted){setSessions(value(s));setProjects(value(p));setMeetings(value(m));}}).catch(()=>{if(mounted)setError('Practice could not be loaded.');}).finally(()=>{if(mounted)setLoading(false);});
  return()=>{mounted=false;controller.invalidate();if(feedbackInFlight.current){try{window.electronAPI.cancelChatStream();}catch{/* window closing */}};};
 },[controller]);
 const question=session?.questions[index];
 useEffect(()=>{setAnswer(question?.answer ?? '');setFeedback(question?.feedback ?? '');setCoaching(null);setProgress(null);},[session?.id,question?.id]);
 const updateSession=(updated:Session)=>{setSession(updated);setSessions(current=>[updated,...current.filter(s=>s.id!==updated.id)].slice(0,100));};
 async function save(current:()=>boolean){
  if(!session||!question)throw new Error('No practice question selected.');
  const updated:Session=value(await window.electronAPI.practiceAnswer(session.id,question.id,answer));
  const saved=updated.questions.find(q=>q.id===question.id);
  if(updated.id!==session.id||!saved||saved.answer!==answer)throw new Error('Save not acknowledged.');
  if(current()){updateSession(updated);setFeedback(saved.feedback??'');}return updated;
 }
 const run=(name:PracticeAction,fn:(current:()=>boolean)=>Promise<string>)=>controller.run(name,fn);
 const label=(name:PracticeAction,idle:string,working:string)=>action.pending===name?working:idle;
 async function askFeedback(){
  if(!session||!question||!answer.trim())return;
  await run('feedback',async current=>{
   await save(current);if(!current())return '';
   setFeedback('');feedbackInFlight.current=true;
   try{
    const response=await window.electronAPI.practiceGenerateFeedback(session.id,question.id);
    if(!current())return '';
    const updated:Session=value(response);const saved=updated.questions.find(q=>q.id===question.id);
    if(updated.id!==session.id||saved?.answer!==answer||!saved.feedback?.trim())throw new Error('Feedback not acknowledged.');
    setFeedback(saved.feedback);updateSession(updated);return 'AI feedback received and saved.';
   }finally{feedbackInFlight.current=false;}
  });
 }
 return <section className="space-y-5 text-text-primary" aria-label="Practice and session review">
  <header><h2 className="text-xl font-semibold">Practice & session review</h2><p className="text-sm text-text-secondary mt-1">Text-first practice works offline. AI feedback is optional and uses your selected model.</p></header>
  {loading&&<p role="status" className="text-xs text-text-secondary">Loading practice sessions…</p>}
  {error&&<p role="alert" className="text-sm text-red-400">{error}</p>}
  {action.notice&&<Toast key={action.notice.id} open variant={action.notice.kind} className="sp-practice-action-toast" data-outcome={action.notice.kind} duration={action.notice.kind==='error'?8500:3500} onOpenChange={open=>{if(!open)setAction(state=>state.notice?.id===action.notice?.id?{...state,notice:null}:state);}}>
   <ToastTitle>{action.notice.message}</ToastTitle><ToastClose aria-label="Dismiss practice notification"/>
  </Toast>}
  <div className="flex flex-wrap gap-2"><select aria-label="Practice category" className={control} value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}>{categories.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
   <button disabled={busy} className="sp-practice-action rounded-lg px-3 py-2 bg-accent-primary text-white text-sm" aria-busy={action.pending==='create'} onClick={()=>void run('create',async current=>{const created:Session=value(await window.electronAPI.practiceCreate(category,category==='projects'?selected:[],category==='projects'?'':focus));if(current()){updateSession(created);setIndex(0);}return 'Practice session created and saved.';})}>{label('create','Start text practice','Starting…')}</button>
   <select aria-label="Saved practice session" className={control} value={session?.id??''} disabled={busy} onChange={e=>{setSession(sessions.find(s=>s.id===e.target.value)??null);setIndex(0);}}><option value="">Saved practice sessions</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.category} · {s.questions.filter(q=>q.answer.trim()).length}/{s.questions.length} answered</option>)}</select></div>
  {category!=='projects'&&<label className="block text-sm text-text-secondary">Optional practice topic or role<input className={control+' w-full mt-1'} value={focus} maxLength={160} disabled={busy} onChange={e=>setFocus(e.target.value)} placeholder="e.g. Backend engineering"/></label>}
  {category==='projects'&&<fieldset className="rounded-xl border border-border-subtle p-3 space-y-2"><legend className="px-1 text-sm">Available projects</legend>{projects.filter(p=>p.enabled).map(project=><label className="flex items-center gap-2 text-sm" key={project.id}><input type="checkbox" disabled={busy} checked={selected.includes(project.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,project.id]:ids.filter(id=>id!==project.id))}/>{project.name}</label>)}{!projects.some(p=>p.enabled)&&<p className="text-sm text-text-secondary">Add or enable a project in Projects first.</p>}</fieldset>}
  {session&&question&&<article className="rounded-xl border border-border-subtle p-4 space-y-4">
   <div className="flex justify-between gap-3 text-xs text-text-secondary"><span>Question {index+1} of {session.questions.length}</span><span>{session.questions.filter(q=>q.answer.trim()).length} saved answers</span></div>
   <h3 className="font-medium">{question.text}</h3>
   {question.parentId&&<p className="text-xs text-text-secondary">Follow-up based on your saved earlier answer.</p>}
   <label className="block text-sm text-text-secondary">Your answer<textarea aria-label="Practice answer" value={answer} disabled={busy} onChange={e=>{setAnswer(e.target.value);setFeedback('');setCoaching(null);setProgress(null);}} className={control+' w-full min-h-[160px] mt-2'} maxLength={32000}/></label>
   <div className="flex flex-wrap items-center gap-3 text-sm" aria-busy={busy}>
    <button disabled={busy} className={actionClass} onClick={()=>void run('save',async current=>{await save(current);return 'Answer saved.';})}>{label('save','Save answer','Saving…')}</button>
    <button disabled={busy||index===0} className={actionClass} onClick={()=>void run('previous',async current=>{await save(current);if(current())setIndex(i=>i-1);return 'Answer saved. Previous question opened.';})}>{label('previous','Previous','Saving…')}</button>
    <button disabled={busy||index>=session.questions.length-1} className={actionClass} onClick={()=>void run('next',async current=>{await save(current);if(current())setIndex(i=>i+1);return 'Answer saved. Next question opened.';})}>{label('next','Next question','Saving…')}</button>
    <button disabled={busy||!answer.trim()} className={actionClass} onClick={()=>void run('coaching',async current=>{await save(current);if(!current())return '';const result=value(await window.electronAPI.practiceCoaching(session.id,question.id));if(current())setCoaching(result);return 'Local coaching checklist ready.';})}>{label('coaching','Review answer locally','Reviewing…')}</button>
    <button disabled={busy||!answer.trim()||!!question.parentId} className={actionClass} onClick={()=>void run('followUp',async current=>{await save(current);if(!current())return '';const result=value(await window.electronAPI.practiceFollowUp(session.id,question.id));const nextIndex=result.session.questions.findIndex((q:Session['questions'][number])=>q.id===result.questionId);if(nextIndex<0)throw new Error('Follow-up unavailable.');if(current()){updateSession(result.session);setIndex(nextIndex);}return 'Saved follow-up opened.';})}>{label('followUp','Practice follow-up','Preparing…')}</button>
    <button disabled={busy} className={actionClass} onClick={()=>void run('progress',async current=>{await save(current);if(!current())return '';const result=value(await window.electronAPI.practiceReview(session.id));if(current())setProgress(result);return 'Practice progress ready.';})}>{label('progress','Review progress','Reviewing…')}</button>
    <MeetingModelSelector/>
    <button disabled={busy||!answer.trim()} className={actionClass} onClick={()=>void askFeedback()}>{label('feedback','Request AI feedback',action.stopping?'Stopping…':'Requesting feedback…')}</button>
    {action.pending==='feedback'&&<button disabled={action.stopping} className="sp-practice-action text-red-400" onClick={()=>controller.stopFeedback(()=>{if(feedbackInFlight.current)window.electronAPI.cancelChatStream();})}>{action.stopping?'Stopping…':'Stop feedback'}</button>}
   </div>
   {busy&&<p role="status" className="text-xs text-text-secondary">{action.stopping?'Stop requested. Waiting for the request to settle.':action.pending==='feedback'?'Requesting AI feedback. You can stop this request.':'Working on your practice action…'}</p>}
   {!busy&&action.notice&&<p className="text-xs text-text-secondary">{action.notice.message}</p>}
   <p className="text-xs text-text-secondary">Only Request AI feedback sends this saved question, draft and authorized selected project evidence to your configured model. It may consume provider credits. No microphone capture starts here.</p>
   {coaching&&<div className="rounded-lg bg-bg-elevated p-3 space-y-2"><h4 className="font-medium text-sm">Local coaching checklist · {coaching.wordCount} words</h4><p className="text-xs text-text-secondary">{coaching.note}</p>{coaching.cues.map(c=><p key={c.label} className="text-sm"><strong>{c.label} · {c.status==='mentioned'?'Wording detected':'Consider adding'}</strong> — {c.suggestion}</p>)}<p className="text-sm">Suggested follow-up: {coaching.followUp}</p></div>}
   {progress&&<div className="rounded-lg bg-bg-elevated p-3 space-y-2"><h4 className="font-medium text-sm">Practice progress · {progress.answered}/{progress.total} saved answers</h4>{progress.observations.map(o=><div key={o.id} className="border-t border-border-subtle pt-2 text-sm"><p>{o.question}</p><p className="text-xs text-text-secondary">{!o.sourceAvailable?'Project unavailable':!o.hasAnswer?'Not answered':o.priorAnswerChanged?'Follow-up based on an earlier answer':'Saved answer'}</p>{o.coaching?.cues.filter(c=>c.status==='not-detected').map(c=><p key={c.label} className="text-xs">Next practice: {c.suggestion}</p>)}</div>)}</div>}
   {feedback&&<div className="rounded-lg bg-bg-elevated p-3"><h4 className="text-xs text-text-secondary mb-2">AI feedback · verify factual claims</h4><p className="text-sm whitespace-pre-wrap">{feedback}</p></div>}
   <button disabled={busy} className="sp-practice-action text-xs text-red-400" onClick={()=>{if(confirm('Delete this practice draft and its saved feedback?'))void run('delete',async current=>{if(value(await window.electronAPI.practiceDelete(session.id))!==true)throw new Error('Deletion not acknowledged.');if(current()){setSession(null);setSessions(items=>items.filter(s=>s.id!==session.id));}return 'Practice session deleted.';});}}>{label('delete','Delete practice session','Deleting…')}</button>
  </article>}
  <section className="rounded-xl border border-border-subtle p-4 space-y-3"><h3 className="font-medium">Review a saved meeting</h3>
   <select aria-label="Review saved meeting" className={control+' w-full'} defaultValue="" disabled={busy} onChange={e=>{const id=e.target.value;if(id)void run('meeting',async current=>{setReview(null);const result=value(await window.electronAPI.practiceMeetingReview(id));if(current())setReview(result);return 'Saved meeting review ready.';});else setReview(null);}}><option value="">Choose a meeting</option>{meetings.map(m=><option value={m.id} key={m.id}>{m.title}</option>)}</select>
   {review&&<div className="space-y-3"><h4>{review.title}</h4><p className="text-xs text-text-secondary">{review.note}</p>{review.summary&&<details><summary className="text-sm cursor-pointer">Saved summary · verify against transcript</summary><p className="text-sm whitespace-pre-wrap mt-2">{review.summary}</p></details>}{!!review.topics?.length&&<p className="text-sm text-text-secondary">Recorded topics: {review.topics.join(', ')}</p>}{review.suggestions?.map((suggestion:string)=><p key={suggestion} className="text-xs text-text-secondary">{suggestion}</p>)}{!review.questions.length&&<p className="text-sm text-text-secondary">No question-shaped transcript entries were found.</p>}{review.questions.map((q:any,i:number)=><div key={i} className="border-t border-border-subtle pt-3"><p className="text-xs text-text-secondary">{q.speaker==='user'?'Me':'Other speaker'} · recorded timestamp {q.timestamp}</p><p className="text-sm">{q.question}</p><p className="text-sm mt-2 text-text-secondary whitespace-pre-wrap">{q.recordedAnswer||'No generated answer recorded before the next question.'}</p></div>)}</div>}
  </section>
 </section>;
}
