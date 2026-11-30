import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProjectFileScopeForTurn as resolve, projectRetrievalQuery } from '../../../../dist-electron/electron/intelligence/engine/ProjectFileScope.js';
import { planContext } from '../../../../dist-electron/electron/intelligence/engine/ContextPlanner.js';
import { understandTurn } from '../../../../dist-electron/electron/context-intelligence/question/question-resolver.js';
import { SneakPeekIntelligenceEngine } from '../../../../dist-electron/electron/intelligence/engine/SneakPeekIntelligenceEngine.js';
import * as store from '../../../../dist-electron/electron/context-intelligence/question/conversation-state-store.js';

const descriptor = (id, projectId, projectName) => ({ id, projectId, projectName, fileType: 'project' });
const catalog = [descriptor('atlas-file', 'atlas', 'Atlas'), descriptor('ledger-file', 'ledger', 'Atlas Ledger'), descriptor('ledger-file', 'ledger', 'Ledger'), descriptor('other-file', 'other', 'Willow Dispatch')];
const pair = (text, answer, n = 1, metadata, source = 'manual') => [
  { id: `u${n}`, role: 'user', text, source, finalized: true, generationStatus: 'completed', requestSequence: n, metadata },
  { id: `a${n}`, role: 'assistant', text: answer, source, finalized: true, generationStatus: 'completed', requestSequence: n },
];
const scope = (q, history = [], files = catalog, source = 'manual') => resolve(q, files, [...history, { id: 'current', role: 'user', text: q, source, finalized: true }], 'current');
const ledgerHistory = pair('Explain Atlas Ledger project.', 'It manages invoices.');

test('longest complete project mention does not turn its contained shorter name into a second project', () => {
  assert.deepEqual(scope('Explain Atlas Ledger project.').selectedFileIds, ['ledger-file']);
  assert.deepEqual(scope('How does the database work?', ledgerHistory).selectedFileIds, ['ledger-file']);
});
test('two separately mentioned project names remain ambiguous, but two aliases of one stable identity are not', () => {
  const ambiguous = scope('Compare Atlas and Atlas Ledger projects.');
  assert.equal(ambiguous.ambiguousReference, true);
  assert.deepEqual(ambiguous.selectedFileIds, []);
  assert.deepEqual(scope('Explain Atlas Ledger (Ledger) project.').selectedFileIds, ['ledger-file']);
});
test('identical alias on two stable projects and ambiguous prefixes never choose arbitrary files', () => {
  const duplicate = [...catalog, descriptor('decoy', 'other', 'Ledger')];
  assert.equal(scope('Explain Ledger project.', [], duplicate).ambiguousReference, true);
  const prefixes = [descriptor('one','one','Cedar North'), descriptor('two','two','Cedar South')];
  assert.equal(scope('Explain Cedar project.', [], prefixes).ambiguousReference, true);
});
test('explicit correction rejects the old named target and retrieves only the affirmative target', () => {
  const q = 'No, not Atlas Ledger, I meant Willow Dispatch.';
  assert.deepEqual(scope(q, ledgerHistory).selectedFileIds, ['other-file']);
  assert.deepEqual(scope('No, not Atlas Ledger, I meant Missing Service.', ledgerHistory).selectedFileIds, []);
});
test('generic topic change cannot establish a project from a generated answer mentioning its name', () => {
  const history = [...ledgerHistory, ...pair('What is a mutex?', 'Atlas Ledger is an unrelated example.', 2)];
  assert.deepEqual(scope('How does the database work?', history).selectedFileIds, []);
  const partial = [...ledgerHistory, ...pair('What is a mutex?', 'Willow Dispatch is an unrelated example.', 2)];
  assert.deepEqual(scope('Please elaborate Willow.', partial).selectedFileIds, []);
});
test('a short component follow-up cannot adopt a decoy named in an earlier assistant answer', () => {
  const history = [...ledgerHistory, ...pair('How does the database work?', 'Unlike Willow Dispatch, it uses a relational store.', 2)];
  assert.deepEqual(scope('And the API?', history).selectedFileIds, ['ledger-file']);
});
test('compacted stable focus follows renames and refuses same-name replacement of a removed project', () => {
  const history = pair('Explain the flow.', 'The service handles requests. Willow Dispatch is unrelated.', 1, { projectFocusName:'Atlas Ledger', projectFocusId:'ledger' });
  assert.deepEqual(scope('How does the database work?', history, [descriptor('new-file','ledger','Nimbus Books'), catalog[3]]).selectedFileIds, ['new-file']);
  assert.deepEqual(scope('How does the database work?', history, [descriptor('replacement','replacement','Atlas Ledger'),catalog[3]]).selectedFileIds, []);
  const legacy = pair('Explain the flow.', 'Willow Dispatch is an unrelated example.', 1, { projectFocusName:'Removed Ledger' });
  assert.deepEqual(scope('How does the database work?', legacy).selectedFileIds, []);
});
test('same-source completed pair and current owner required for contextual reuse', () => {
  assert.deepEqual(scope('How does the database work?', ledgerHistory, catalog, 'meeting').selectedFileIds, []);
  const failed = [...ledgerHistory, ...pair('How does the API work?', 'Willow Dispatch.', 2)];
  failed[3].generationStatus = 'cancelled';
  assert.deepEqual(scope('How does the database work?', failed).selectedFileIds, []);
  const turns = [...ledgerHistory, {id:'current',role:'user',source:'manual',text:'How does the database work?'},{id:'newer',role:'user',source:'manual',text:'What is DBMS?'}];
  assert.deepEqual(resolve('How does the database work?', catalog, turns, 'current').selectedFileIds, []);
});
test('short component questions and multilingual referential patterns keep the exact current identity', () => {
  for (const q of ['And the database?', 'What about its API?', 'How is it deployed?', 'How does it scale?', 'इसका आर्किटेक्चर कैसे काम करता है?', 'Explica su base de datos.', 'Comment fonctionne sa base de données?', 'Wie funktioniert seine Datenbank?', 'దీని డేటాబేస్ ఎలా పనిచేస్తుంది?', '这个项目的数据库是如何工作的？']) {
    assert.deepEqual(scope(q, ledgerHistory).selectedFileIds, ['ledger-file'], q);
    assert.deepEqual(scope(q, ledgerHistory, []).selectedFileIds, [], q);
  }
  assert.equal(scope('What is a database?', ledgerHistory).selectedFileIds, undefined);
});
test('multilingual explicit registered project names resolve without reusing earlier identity', () => {
  for (const q of ['Explica Willow Dispatch proyecto.', 'Willow Dispatch ప్రాజెక్ట్ వివరించండి', 'Willow Dispatch プロジェクトを説明して', '解释 Willow Dispatch 项目']) {
    assert.deepEqual(scope(q, ledgerHistory).selectedFileIds, ['other-file'], q);
  }
});
test('retrieval retains component request and comparison text after a correction or elaboration', () => {
  const q = 'No, I meant Atlas Ledger. Explain the database and the authentication flow.';
  const query = projectRetrievalQuery(q, 'Atlas Ledger', ['ledger-file']);
  assert.match(query, /database and the authentication flow/);
  assert.match(projectRetrievalQuery('Please elaborate. Include deployment.', 'Atlas Ledger', ['ledger-file']), /Include deployment/);
  assert.equal(projectRetrievalQuery('What is AtlasLedgers?', 'Atlas Ledger', ['ledger-file']), 'What is AtlasLedgers? (project: Atlas Ledger)');
});
const request = (question, activeContext = {}, sessionId = 'continuity-102') => ({ requestId:'r', sessionId, surface:'manual-chat', userMessage:question, manualQuestion:question,
  currentTurn:{id:'current',role:'user',content:question}, recentConversation:[], activeContext,
  contextPermissions:{conversation:true, project:true, profile:true, files:true, memory:true, generalKnowledge:true, mode:false, transcript:false, screen:false} });
test('explicit ambiguity blocks every planned retrieval source even when other permissions exist', () => {
  const q = 'Compare Atlas and Atlas Ledger projects.';
  const plan = planContext({request:request(q, {projectReferenceAmbiguous:true,projectSourceIds:['atlas-file','ledger-file'],hasResume:true}),understanding:understandTurn({manualQuestion:q})});
  assert.equal(plan.ambiguousProject,true);
  assert.deepEqual(plan.requiredSources,[]);
  assert.deepEqual(plan.sourceIds.project_knowledge,[]);
  assert.equal(plan.generalKnowledgeAllowed,false);
});
test('English ambiguous project clarification uses canonical stream without a model or retrieval call', async () => {
  const engine = new SneakPeekIntelligenceEngine({generationPort:{stream:async function*(){assert.fail('unexpected provider call');}}});
  const run = engine.prepareAndStream(request('Compare Atlas and Atlas Ledger projects.',{projectReferenceAmbiguous:true,projectSourceIds:[]}));
  void run.result.catch(() => undefined);
  let text=''; for await (const chunk of run.stream) text += chunk;
  assert.match(text,/Which project do you mean/);
  const result = await run.result;
  assert.equal(result.finalAnswer.completed,true);
  assert.equal(result.contextPlan.retrievalRequired,false);
  assert.equal(result.evidence.items.length,0);
});
test('planner uses original question for scoped component follow-up rather than a stale decorated referent', () => {
  const q='How does the database work?';
  const r=request(q,{projectName:'Atlas Ledger',projectSourceIds:['ledger-file']});
  const understanding={...understandTurn({manualQuestion:q}),question:q+' (referring to: stale unrelated topic)'};
  assert.ok(planContext({request:r,understanding}).requiredSources.includes('project_knowledge'));
});
test('no-private mode cannot read old unfiltered derived referents', async () => {
  const sid='continuity-102-private'; store.clearConversationState(sid);
  try {
    store.appendConversationTurn({sessionId:sid,role:'user',speaker:'user',text:'What is PRIVATEORCHARD?',source:'manual',requestSequence:1,generationStatus:'completed'});
    store.appendConversationTurn({sessionId:sid,role:'assistant',speaker:'assistant',text:'Confidential project.',source:'manual',requestSequence:1,generationStatus:'completed'});
    assert.ok(store.getConversationReferents(sid).previousQuestion.includes('PRIVATEORCHARD'));
    const engine=new SneakPeekIntelligenceEngine({});
    const result=await engine.handle(request('How does it work?',{modeTemplateType:'cs-fundamentals'},sid));
    assert.doesNotMatch(result.resolvedQuestion,/PRIVATEORCHARD/);
    assert.doesNotMatch(result.prompt.finalPrompt,/PRIVATEORCHARD/);
    assert.ok(!result.contextPlan.requiredSources.includes('project_knowledge'));
  } finally {store.clearConversationState(sid);}
});
test('incomplete assistant and different-source completion do not advance derived referents', () => {
  const sid='continuity-102-store';store.clearConversationState(sid);
  try {
    store.appendConversationTurn({sessionId:sid,role:'user',speaker:'user',text:'Explain Cedar project.',source:'manual',requestSequence:1,generationStatus:'completed'});
    store.appendConversationTurn({sessionId:sid,role:'assistant',speaker:'assistant',text:'Unfinalized.',source:'manual',requestSequence:1,generationStatus:'completed',finalized:false});
    assert.equal(store.getConversationReferents(sid).previousQuestion,undefined);
    store.appendConversationTurn({sessionId:sid,role:'assistant',speaker:'assistant',text:'Wrong source.',source:'meeting',requestSequence:1,generationStatus:'completed'});
    assert.equal(store.getConversationReferents(sid).previousQuestion,undefined);
  } finally {store.clearConversationState(sid);}
});

test('a bare project name answers a completed ambiguity clarification without guessing from general chat', () => {
  const history = pair('Compare Atlas and Atlas Ledger projects.', 'Which project?', 1, {projectReferenceAmbiguous:true});
  assert.deepEqual(scope('Atlas Ledger',history).selectedFileIds,['ledger-file']);
  assert.equal(scope('Atlas Ledger',ledgerHistory).selectedFileIds,undefined);
  assert.equal(scope('Atlas Ledger',history,catalog,'meeting').selectedFileIds,undefined);
});
test('bare continuation reuses an active project, not a project from an unrelated general question', () => {
  assert.deepEqual(scope('Why?', ledgerHistory).selectedFileIds, ['ledger-file']);
  assert.deepEqual(scope('Give me an example.', ledgerHistory).selectedFileIds, ['ledger-file']);
  const generic=pair('What is a mutex?','A lock.');
  assert.equal(scope('Why?',generic).selectedFileIds,undefined);
  assert.equal(scope('Why?',[]).selectedFileIds,undefined);
});
test('non-English ambiguity does not read data and asks for clarification in the selected language', async () => {
  const engine = new SneakPeekIntelligenceEngine();
  const q='Explica Atlas y Atlas Ledger proyecto.';
  const r={...request(q,{projectReferenceAmbiguous:true,projectSourceIds:[]}),answerContext:{referenceSourceIds:[],personalSourceIds:[],languageInstruction:'You MUST write every single word of your response in Spanish.'}};
  const result=await engine.handle(r);
  assert.deepEqual(result.contextPlan.requiredSources,[]);
  assert.match(result.prompt.finalPrompt,/project_clarification/);
  assert.match(result.prompt.finalPrompt,/Spanish/);
});
test('controlled canonical retrieval for a follow-up admits only the selected project and keeps the actual component question', async () => {
  const {RetrievalCoordinator,createRetrievalCapability}=await import('../../../../dist-electron/electron/intelligence/engine/RetrievalCoordinator.js');
  const q='And the database?'; const focus=scope(q,ledgerHistory);
  let calls=0, captured;
  const engine=new SneakPeekIntelligenceEngine({retrievalCoordinator:new RetrievalCoordinator({capabilities:[createRetrievalCapability('project_knowledge',async input=>{
    calls++;captured=input.query;
    return {items:[{id:'correct',source:'project_knowledge',content:'The ledger stores invoices in PostgreSQL.',metadata:{sourceId:'ledger-file'}},{id:'wrong',source:'project_knowledge',content:'DECOY_DATABASE',metadata:{sourceId:'other-file'}}]};
  })]})});
  const result=await engine.handle(request(q,{projectName:focus.namedProject,projectSourceIds:focus.selectedFileIds}));
  assert.equal(calls,1); assert.match(captured,/database/i);assert.match(captured,/atlas ledger/i);
  assert.match(result.prompt.finalPrompt,/PostgreSQL/);assert.doesNotMatch(result.prompt.finalPrompt,/DECOY_DATABASE/);
});
test('ambiguity is not treated as a missing coding section by final answer validation',async()=>{
  const {validateCanonicalAnswer}=await import('../../../../dist-electron/electron/intelligence/engine/AnswerValidation.js');
  const q='Write code for Atlas and Atlas Ledger projects.';
  const r={...request(q,{projectReferenceAmbiguous:true,projectSourceIds:[]}),answerContext:{referenceSourceIds:[],personalSourceIds:[],answerPlan:{answerType:'coding_question_answer',question:q}}};
  const result=await new SneakPeekIntelligenceEngine().handle(r);
  assert.equal(validateCanonicalAnswer(r,result,'Which project do you mean?'),null);
  assert.equal(validateCanonicalAnswer(r,result,'')?.unsafeToPersist,true);
});
