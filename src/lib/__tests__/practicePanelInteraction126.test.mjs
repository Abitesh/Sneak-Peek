import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as actions from '../practiceActionState.ts';

// Controlled hook/JSX harness for the actual component's click callbacks. No DOM,
// no Electron, no provider calls. Native Radix positioning/animations are owner tests.
const fixture={id:'practice-one',category:'coding',projectIds:[],questions:[{id:'q1',text:'Explain binary search.',answer:'old answer'},{id:'q2',text:'Next question',answer:''}]};
const response=value=>({success:true,value});
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function harness(overrides={}){
 const slots=[],cleanups=[],calls={list:0,projects:0,meetings:0,save:0,feedback:0,stop:0};let cursor=0,effects=[],tree;
 const hooks={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},useRef(initial){const i=cursor++;if(!(i in slots))slots[i]={current:initial};return slots[i];},useEffect(fn,deps){const i=cursor++;const old=slots[i];if(!old||deps.some((x,k)=>x!==old[k])){slots[i]=deps;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
 const api={practiceList:async()=>{calls.list++;return response([fixture]);},projectsList:async()=>{calls.projects++;return response([]);},practiceMeetings:async()=>{calls.meetings++;return response([]);},practiceAnswer:async(id,q,answer)=>{calls.save++;return overrides.save?overrides.save(id,q,answer):response({...fixture,questions:fixture.questions.map(x=>x.id===q?{...x,answer}:x)});},practiceGenerateFeedback:async(id,q)=>{calls.feedback++;return overrides.feedback?overrides.feedback(id,q):response({...fixture,questions:fixture.questions.map(x=>x.id===q?{...x,feedback:'Real feedback'}:x)});},cancelChatStream:()=>{calls.stop++;}};
 const jsx=(type,props)=>({type,props});const exports={};const source=fs.readFileSync(new URL('../../components/PracticePanel.tsx',import.meta.url),'utf8');const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(compiled,{exports,window:{electronAPI:api},confirm:()=>true,console,require(id){if(id==='react')return hooks;if(id==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'Fragment'};if(id==='./ui/MeetingModelSelector')return {MeetingModelSelector:'ModelSelector'};if(id==='./ui/toast')return {Toast:'Toast',ToastTitle:'ToastTitle',ToastClose:'ToastClose'};if(id==='../lib/practiceActionState')return actions;throw Error('Unexpected import: '+id);}});
 function render(){cursor=0;effects=[];tree=exports.PracticePanel();for(const effect of effects)effect();return tree;}
 function flatten(n){if(!n||typeof n!=='object')return [];if(Array.isArray(n))return n.flatMap(flatten);return [n,...flatten(n.props?.children)];}
 function getText(n){if(n==null||typeof n==='boolean')return '';if(typeof n==='string'||typeof n==='number')return String(n);if(Array.isArray(n))return n.map(getText).join('');return getText(n.props?.children);}
 function get(type,child){return flatten(tree).find(n=>n.type===type&&(child===undefined||getText(n)===child));}
 async function ready(){render();await flush();render();const saved=flatten(tree).find(n=>n.props?.['aria-label']==='Saved practice session');saved.props.onChange({target:{value:fixture.id}});render();render();}
 return {render,get,getText,ready,calls,unmount:()=>cleanups.forEach(fn=>fn?.())};
}
test('actual save callback suppresses duplicate clicks, shows pending then confirmed toast, avoids full list reload',async()=>{
 const pending=deferred(),h=harness({save:()=>pending.promise});await h.ready();const before={...h.calls};const button=h.get('button','Save answer');button.props.onClick();button.props.onClick();h.render();
 assert.equal(h.calls.save,1);assert.equal(h.get('button','Saving…').props.disabled,true);assert.equal(h.get('Toast'),undefined);
 pending.resolve(response(fixture));await flush();h.render();assert.equal(h.get('Toast').props.variant,'success');assert.equal(h.getText(h.get('ToastTitle')),'Answer saved.');
 for(const key of ['list','projects','meetings'])assert.equal(h.calls[key],before[key]);h.unmount();
});
test('actual rejected save shows error rather than success, with draft and retry available',async()=>{
 const h=harness({save:async()=>({success:false,error:'PRIVATE_ERROR_PAYLOAD'})});await h.ready();h.get('textarea').props.onChange({target:{value:'new draft'}});h.render();h.get('button','Save answer').props.onClick();await flush();h.render();
 assert.equal(h.get('Toast').props.variant,'error');assert.match(h.getText(h.get('ToastTitle')),/Save could not be confirmed/);assert.doesNotMatch(h.getText(h.get('ToastTitle')),/PRIVATE_ERROR/);assert.equal(h.get('textarea').props.value,'new draft');assert.equal(h.get('button','Save answer').props.disabled,false);h.unmount();
});
test('actual STOP before saved-answer acknowledgement avoids a provider call and reports a neutral outcome',async()=>{
 const pending=deferred(),h=harness({save:()=>pending.promise});await h.ready();h.get('button','Request AI feedback').props.onClick();h.render();h.get('button','Stop feedback').props.onClick();h.render();assert.ok(h.get('button','Stopping…'));pending.resolve(response(fixture));await flush();h.render();
 assert.equal(h.calls.feedback,0);assert.equal(h.calls.stop,0);assert.equal(h.get('Toast').props.variant,'neutral');h.unmount();
});
test('actual feedback success is acknowledged only after the returned saved answer includes feedback',async()=>{
 const pending=deferred(),h=harness({feedback:()=>pending.promise});await h.ready();h.get('button','Request AI feedback').props.onClick();await flush();h.render();assert.equal(h.calls.feedback,1);assert.ok(h.get('button','Requesting feedback…'));assert.equal(h.get('Toast'),undefined);
 pending.resolve(response({...fixture,questions:fixture.questions.map(q=>q.id==='q1'?{...q,feedback:'Correct answer'}:q)}));await flush();h.render();assert.equal(h.get('Toast').props.variant,'success');assert.match(h.getText(h.get('ToastTitle')),/received and saved/);assert.equal(h.get('p','Correct answer').props.children,'Correct answer');h.unmount();
});

test('single successful save uses one write and no project/meeting/list reload',async()=>{
 const h=harness();await h.ready();const before={...h.calls};h.get('button','Save answer').props.onClick();await flush();h.render();
 const delta=Object.fromEntries(Object.keys(h.calls).map(key=>[key,h.calls[key]-before[key]]));
 assert.deepEqual(delta,{list:0,projects:0,meetings:0,save:1,feedback:0,stop:0});h.unmount();
});
test('success response without actual persisted feedback cannot produce a success notification',async()=>{
 const h=harness({feedback:async()=>response(fixture)});await h.ready();h.get('button','Request AI feedback').props.onClick();await flush();h.render();
 assert.equal(h.calls.feedback,1);assert.equal(h.get('Toast').props.variant,'error');assert.match(h.getText(h.get('ToastTitle')),/could not be confirmed/);h.unmount();
});
