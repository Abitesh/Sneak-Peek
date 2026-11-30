import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleSneakPeekPrompt } from '../../../../dist-electron/electron/intelligence/engine/PromptAssembler.js';
import { getRecentConversationContext } from '../../../../dist-electron/electron/intelligence/engine/TranscriptContext.js';
import { SneakPeekIntelligenceEngine } from '../../../../dist-electron/electron/intelligence/engine/SneakPeekIntelligenceEngine.js';
import * as store from '../../../../dist-electron/electron/context-intelligence/question/conversation-state-store.js';

const permissions = { conversation:true, transcript:false, screen:false, mode:false, project:false,
  profile:false, files:false, memory:false, generalKnowledge:true };
function turn(id, text, timestamp = 1000, extra = {}) {
  return { id, text, timestamp, role:'user', speaker:'user', finalized:true, source:'manual', ...extra };
}
function input(question = 'Explain the complete flow with <tags> & examples.') {
  const current = turn('now', question, 3000);
  const prior = turn('prior', 'Earlier question', 1000);
  const reply = turn('reply', 'Earlier reply', 2000, { role:'assistant', speaker:'assistant' });
  return {
    request: { requestId:'now', sessionId:'a1-test', surface:'manual-chat', userMessage:question,
      currentTurn:{ id:'now', role:'user', content:question }, recentConversation:[], contextPermissions:permissions },
    question,
    contextPlan: { requiredSources:['recent_conversation','longer_conversation'], optionalSources:[], forbiddenSources:[], retrievalRequired:false },
    conversationContext: { currentTurn:current, immediatePreviousTurns:[reply,prior], recentTranscriptWindow:[prior,reply,current],
      olderConversationTurnsAvailable:0, currentTurnIncluded:true, longTermKnowledgeIncluded:false },
    evidencePack: { items:[] },
  };
}
const count = (text,needle) => text.split(needle).length-1;

test('exact current manual question is serialized once; earlier conversation is unchanged', () => {
  const fixture = input();
  const result = assembleSneakPeekPrompt(fixture);
  assert.equal(count(result.finalPrompt,'Explain the complete flow with &lt;tags&gt; &amp; examples.'),1);
  assert.match(result.finalPrompt, /<current_question>/);
  assert.match(result.finalPrompt, /<turn role="user">Earlier question<\/turn>/);
  assert.match(result.finalPrompt, /<turn role="assistant">Earlier reply<\/turn>/);
  assert.ok(result.includedSections.includes('conversation'));
});

test('a previous turn with identical text is not erased by deduplication', () => {
  const fixture = input('Explain that again.');
  fixture.conversationContext.recentTranscriptWindow[0].text = fixture.question;
  const result = assembleSneakPeekPrompt(fixture);
  assert.equal(count(result.finalPrompt, 'Explain that again.'),2);
});

test('resolved question and original manual wording are both retained if different', () => {
  const fixture = input('How does it work?');
  fixture.question = 'How does the database work?';
  const result = assembleSneakPeekPrompt(fixture);
  assert.match(result.finalPrompt, /How does the database work\?/);
  assert.match(result.finalPrompt, /How does it work\?/);
});

test('transcript, non-user and non-manual turns retain their original context', () => {
  for (const change of [f => { f.request.transcriptContext={text:'Speech',source:'live'}; },
    f => { f.conversationContext.currentTurn.role='interviewer'; },
    f => { f.request.surface='what-to-answer'; },
    f => { f.request.currentTurn.content='Different original request'; }]) {
    const fixture=input('Explain the flow.'); change(fixture);
    assert.equal(count(assembleSneakPeekPrompt(fixture).finalPrompt,'Explain the flow.'),2);
  }
});

test('never adds history when the context plan does not select it', () => {
  const fixture=input(); fixture.contextPlan.requiredSources=[];
  const result=assembleSneakPeekPrompt(fixture);
  assert.doesNotMatch(result.finalPrompt,/Earlier (question|reply)/);
  assert.equal(result.includedSections.includes('conversation'),false);
});

test('bounded scan handles out-of-order timestamps, interim filtering and limits', () => {
  const sessionId='a1-order'; store.clearConversationState(sessionId);
  try {
    for (const [id,timestamp,finalized] of [['a',9000,true],['b',1000,true],['c',9500,false],['d',10000,true]])
      store.appendConversationTurn({sessionId,turnId:id,text:id,role:'user',speaker:'user',timestamp,finalized});
    assert.deepEqual(store.getConversationWindow(sessionId,{seconds:2,limit:2,includeNonFinalized:false}).map(t=>t.id),['a','d']);
    assert.deepEqual(store.getConversationWindow(sessionId,{seconds:2,limit:2}).map(t=>t.id),['c','d']);
    assert.deepEqual(store.getConversationWindow(sessionId,{seconds:2}).map(t=>t.id),['a','c','d']);
    assert.deepEqual(store.getConversationWindow(sessionId,{limit:0}),[]);
    assert.equal(store.countConversationTurnsOutsideWindow(sessionId,new Set(['d','external'])),3);
  } finally { store.clearConversationState(sessionId); }
});

test('bounded window keeps clone isolation and never reads denied or another session history', () => {
  const sessionId='a1-private'; store.clearConversationState(sessionId);
  try {
    store.appendConversationTurn({sessionId,turnId:'private',text:'PRIVATE_CANARY',role:'user',speaker:'user',metadata:{nested:{v:1}}});
    const window=store.getConversationWindow(sessionId,{limit:1});
    window[0].metadata.nested.v=99; window[0].text='changed';
    assert.equal(store.getConversationWindow(sessionId,{limit:1})[0].metadata.nested.v,1);
    assert.equal(store.getConversationWindow(sessionId,{limit:1})[0].text,'PRIVATE_CANARY');
    const current=turn('external','Current question',Date.now());
    const denied=getRecentConversationContext({sessionId,currentTurn:current,includePreviousTurns:false});
    assert.deepEqual(denied.recentTranscriptWindow.map(t=>t.id),['external']);
    assert.equal(denied.olderConversationTurnsAvailable,0);
    assert.equal(store.countConversationTurnsOutsideWindow('other-session',new Set()),0);
  } finally { store.clearConversationState(sessionId); }
});

test('pinned request history remains authoritative; stored and pinned windows are not combined', async () => {
  const fixture=input('Explain that again.');
  const sessionId=fixture.request.sessionId;
  store.clearConversationState(sessionId);
  try {
    store.appendConversationTurn({sessionId,turnId:'old',text:'STORE_ONLY_CANARY',role:'user',speaker:'user'});
    const result=await new SneakPeekIntelligenceEngine().handle({ ...fixture.request,
      answerContext:{promptTier:'tiny',referenceSourceIds:[],personalSourceIds:[]},
      recentConversation:[{id:'pinned',role:'assistant',content:'PINNED_HISTORY',createdAt:1}],
    });
    assert.deepEqual(result.conversationContext.recentTranscriptWindow.map(t=>t.id),['pinned','now']);
    assert.doesNotMatch(result.prompt.finalPrompt,/STORE_ONLY_CANARY/);
    assert.match(result.prompt.finalPrompt,/PINNED_HISTORY/);
    assert.equal(result.diagnostics.retrieval?.filter(r=>r.status==='retrieved').length,0);
  } finally { store.clearConversationState(sessionId); }
});

test('derived referent snapshot preserves the resolver result without exposing turn bodies or mutable entities', async () => {
  const { understandTurn } = await import('../../../../dist-electron/electron/context-intelligence/question/question-resolver.js');
  const sessionId='a1-referents';
  store.clearConversationState(sessionId);
  try {
    store.advanceConversationState({sessionId,scope:{userId:'local',sessionId},question:'What is a mutex?',turnId:'initial'});
    const full=store.getConversationState(sessionId);
    const narrow=store.getConversationReferents(sessionId);
    assert.ok(narrow);
    assert.equal('turns' in narrow,false);
    assert.equal('previousSourceIds' in narrow,false);
    for(const q of ['How does it work?','Why not?','What is a semaphore?','Give an example.']){
      assert.deepEqual(understandTurn({manualQuestion:q,conversationState:narrow}),understandTurn({manualQuestion:q,conversationState:full}));
    }
    narrow.activeEntities.push('MUTATED_CANARY');
    assert.deepEqual(store.getConversationReferents(sessionId).activeEntities,full.activeEntities);
    assert.equal(store.getConversationReferents('other-session'),null);
  } finally { store.clearConversationState(sessionId); }
});
