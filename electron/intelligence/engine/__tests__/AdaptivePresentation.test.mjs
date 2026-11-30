import test from 'node:test';
import assert from 'node:assert/strict';
import { planResponse } from '../../../../dist-electron/electron/intelligence/engine/ResponsePlanner.js';
import { SneakPeekIntelligenceEngine } from '../../../../dist-electron/electron/intelligence/engine/SneakPeekIntelligenceEngine.js';
import { DEFAULT_SESSION_PREFERENCES, sessionAnswerGuidance } from '../../../../dist-electron/electron/session/SessionPreferences.js';

const preferences = (length='medium',format='script-bullets') => ({...DEFAULT_SESSION_PREFERENCES,length,format});
const request = (q,p=preferences()) => ({requestId:'adaptive-103',sessionId:'adaptive-103',surface:'manual-chat',userMessage:q,manualQuestion:q,currentTurn:{id:'now',role:'user',content:q},recentConversation:[],activeContext:{sessionPreferences:p},contextPermissions:{conversation:true,project:false,profile:false,files:false,memory:false,mode:false,transcript:false,screen:false,generalKnowledge:true}});
const prepare = (q,p) => new SneakPeekIntelligenceEngine().handle(request(q,p));
const policy = result => result.prompt.finalPrompt.match(/<response_policy>[\s\S]*?<\/response_policy>/)?.[0] ?? '';

test('greeting is minimal even with saved long bullets', async () => {
 const r=await prepare('Hi',preferences('long','bullets'));
 assert.equal(r.responsePlan.maxSentences,1);assert.equal(r.responsePlan.maxTokens,80);assert.equal(r.responsePlan.thinkingBudget,0);
 assert.equal(r.responsePlan.format,'prose');assert.match(policy(r),/one brief sentence/);assert.doesNotMatch(policy(r),/6 short speakable bullets/);
 assert.ok(!r.contextPlan.requiredSources.some(s=>['project_knowledge','profile','my_files'].includes(s)));
});
test('greeting with an actual task is not minimal',()=>{
 const p=planResponse({question:'Hi, explain stacks and queues.'});assert.notEqual(p.presentation?.minimal,true);assert.ok(p.maxTokens>80);
});
test('single definition versus architecture comparison keeps independent reasoning budget',()=>{
 const a=planResponse({question:'What is a stack?'});const b=planResponse({question:'Compare two architectures.'});
 assert.equal(a.thinkingBudget,0);assert.equal(a.detailLevel,'concise');assert.equal(b.thinkingBudget,1024);assert.equal(b.detailLevel,'detailed');assert.ok(b.maxTokens>a.maxTokens);
});
test('ordinary concept comparison does not require architecture reasoning',()=>{
 assert.equal(planResponse({question:'Compare stacks and queues.'}).thinkingBudget,0);
});
test('brief architecture comparison preserves reasoning despite short delivery',async()=>{
 const r=await prepare('Compare two architectures briefly.',preferences('long'));
 assert.equal(r.responsePlan.detailLevel,'concise');assert.equal(r.responsePlan.thinkingBudget,1024);assert.doesNotMatch(policy(r),/40 or more words/);
});
test('explicit detailed bullet request wins over short script preference',async()=>{
 const r=await prepare('Explain stacks in detail as bullets.',preferences('short','script'));
 assert.equal(r.responsePlan.detailLevel,'detailed');assert.equal(r.responsePlan.format,'bullets');assert.doesNotMatch(policy(r),/40 words/);assert.match(policy(r),/Use the requested bullet format/);
});
test('one sentence wins over saved bullets and long length',async()=>{
 const r=await prepare('Explain a stack in one sentence.',preferences('long','bullets'));
 assert.equal(r.responsePlan.maxSentences,1);assert.equal(r.responsePlan.format,'prose');assert.match(policy(r),/exactly one sentence/);assert.doesNotMatch(policy(r),/6 short speakable bullets/);
});
test('two sentences do not get a default word target',async()=>{
 const r=await prepare('Explain queues in two sentences.',preferences('long','script'));
 assert.equal(r.responsePlan.maxSentences,2);assert.doesNotMatch(policy(r),/85 words/);assert.match(policy(r),/exactly two sentences/);
});
test('explicit prose and table formats override saved script and bullets',async()=>{
 const a=await prepare('Explain a stack without bullets.',preferences('long','bullets'));const b=await prepare('Compare stacks and queues in a table.',preferences('medium','script'));
 assert.equal(a.responsePlan.format,'prose');assert.match(policy(a),/Use prose without bullets/);assert.doesNotMatch(policy(a),/6 short speakable bullets/);
 assert.equal(b.responsePlan.format,'structured');assert.match(policy(b),/Use a table/);assert.doesNotMatch(policy(b),/natural spoken script/);
});
test('technical duration is not a spoken answer target',()=>{
 for(const question of ['What is a TTL of 30 seconds?','Why does the request time out in 30 seconds?','Implement a timeout of 30 seconds.']) assert.equal(planResponse({question}).requestedDurationSeconds,undefined);
 assert.equal(planResponse({question:'Explain Redis in 15 seconds.'}).requestedDurationSeconds,15);
});
test('explicit duration suppresses saved word count',async()=>{
 const r=await prepare('Explain semaphores in 15 seconds.',preferences('long','script'));
 assert.equal(r.responsePlan.requestedDurationSeconds,15);assert.equal(r.responsePlan.maxTokens,160);assert.doesNotMatch(policy(r),/85 words/);
});
test('exact word request has no contradictory inferred token or sentence limit',async()=>{
 const r=await prepare('Explain queues in 100 words.',preferences('short','script'));
 assert.equal(r.responsePlan.maxTokens,undefined);assert.equal(r.responsePlan.maxSentences,undefined);assert.doesNotMatch(policy(r),/40 words/);
});
test('code only preserves full code budget, language and no conflicting explanation',async()=>{
 const r=await prepare('Write a Python function to reverse a list. Only code.',preferences('short','bullets'));
 assert.equal(r.responsePlan.kind,'coding');assert.equal(r.responsePlan.maxTokens,1400);assert.equal(r.responsePlan.maxSentences,undefined);
 assert.match(policy(r),/Return only the complete requested code/);assert.doesNotMatch(policy(r),/provide the approach|2 short speakable bullets/);
 assert.match(policy(r),/unless the question explicitly requests another language/);
});
test('inferred coding request is not code-only',async()=>{
 const r=await prepare('Write a function to reverse a linked list.',preferences('short'));
 assert.equal(r.responsePlan.kind,'coding');assert.notEqual(r.responsePlan.presentation?.codeOnly,true);assert.match(policy(r),/complete executable code/);assert.equal(r.responsePlan.maxSentences,undefined);
});
test('no code overrides inferred coding shape',async()=>{
 const r=await prepare('Explain the implementation of a stack without code.');
 assert.notEqual(r.responsePlan.kind,'coding');assert.match(policy(r),/Do not include code/);assert.doesNotMatch(policy(r),/Selected .* coding language/);
});
test('original turn controls style even when resolved question contains an older duration',()=>{
 const p=planResponse({question:'Explain Redis in 15 seconds.',originalQuestion:'Explain that in detail.'});
 assert.equal(p.requestedDurationSeconds,undefined);assert.equal(p.detailLevel,'detailed');
});
test('default preview guidance remains unchanged without overrides',()=>{
 assert.match(sessionAnswerGuidance(preferences('long','script'),'Explain my project.'),/85 words/);
 assert.match(sessionAnswerGuidance(preferences('short','bullets'),'Explain my project.'),/2 short speakable bullets/);
});
test('balanced medium preference does not force a definition to medium script length',async()=>{
 const r=await prepare('What is a stack?',preferences('medium','script'));
 assert.equal(r.responsePlan.detailLevel,'concise');assert.doesNotMatch(policy(r),/at least 60 words/);
});
test('controlled generation uses one stream and keeps requested provider and reasoning',async()=>{
 const req=request('Compare two architectures briefly.',preferences('long'));
 req.providerPreferences={preferredProvider:'ollama',preferredModel:'fixture-model',allowFallback:false};
 let observed,calls=0;const engine=new SneakPeekIntelligenceEngine({generationPort:{stream:async function*(input){observed=input;calls++;yield 'Architecture A favors simplicity. ';yield 'Architecture B favors independent scaling.';}}});
 const run=engine.prepareAndStream(req);let answer='';for await(const chunk of run.stream)answer+=chunk;await run.result;
 assert.equal(calls,1);assert.equal(observed.request.providerPreferences.preferredModel,'fixture-model');assert.equal(observed.responsePlan.thinkingBudget,1024);assert.match(answer,/independent scaling/);
});

test('scoped project evidence remains intact under explicit short presentation',async()=>{
 const {RetrievalCoordinator,createRetrievalCapability}=await import('../../../../dist-electron/electron/intelligence/engine/RetrievalCoordinator.js');
 const q='Explain my Juniper project in one sentence.'; const req=request(q,preferences('long','bullets'));
 req.contextPermissions.project=true;req.activeContext={...req.activeContext,projectName:'Juniper',projectSourceIds:['chosen']};
 const engine=new SneakPeekIntelligenceEngine({retrievalCoordinator:new RetrievalCoordinator({capabilities:[createRetrievalCapability('project_knowledge',async()=>({items:[{id:'chosen',source:'project_knowledge',content:'JUNIPER_AUTHORIZED_DATABASE',metadata:{sourceId:'chosen'}},{id:'other',source:'project_knowledge',content:'OTHER_PROJECT_CANARY',metadata:{sourceId:'other'}}]}))]})});
 const r=await engine.handle(req);assert.equal(r.responsePlan.maxSentences,1);assert.equal(r.responsePlan.format,'prose');
 assert.ok(r.contextPlan.requiredSources.includes('project_knowledge'));assert.match(r.prompt.finalPrompt,/JUNIPER_AUTHORIZED_DATABASE/);assert.doesNotMatch(r.prompt.finalPrompt,/OTHER_PROJECT_CANARY/);
});
test('explicit detail in bullets survives the tiny local persona',async()=>{
 const req=request('Explain queues in detail as bullets.',preferences('short','script'));
 req.answerContext={promptTier:'tiny',referenceSourceIds:[],personalSourceIds:[]};
 const flag=process.env.NATIVELY_PROMPT_SYSTEM_V2;let result;
 try {process.env.NATIVELY_PROMPT_SYSTEM_V2='1';result=await new SneakPeekIntelligenceEngine().handle(req);} finally {if(flag===undefined)delete process.env.NATIVELY_PROMPT_SYSTEM_V2;else process.env.NATIVELY_PROMPT_SYSTEM_V2=flag;}
 assert.equal(result.responsePlan.compactLocalText,true);
 assert.equal(result.responsePlan.detailLevel,'detailed');assert.equal(result.responsePlan.format,'bullets');
 assert.match(policy(result),/Use the requested bullet format/);assert.doesNotMatch(policy(result),/40 words/);
});
test('dedicated conversation action retains its own format under conflicting saved mode preferences',()=>{
 const p=planResponse({question:'What should I ask?',action:{kind:'follow-up-questions',promptTier:'full'},sessionPreferences:preferences('long','script')});
 assert.equal(p.format,'bullets');assert.equal(p.presentation?.omitSavedFormat,true);assert.equal(p.presentation?.omitSavedLength,true);
});
test('frozen short preference does not restrict full code or change the model route',async()=>{
 const req=request('Solve this coding problem: reverse a linked list.',preferences('short','script'));
 req.providerPreferences={preferredProvider:'ollama',preferredModel:'fixture-model'};
 const r=await new SneakPeekIntelligenceEngine().handle(req);
 assert.equal(r.responsePlan.kind,'coding');assert.equal(r.responsePlan.maxTokens,1400);assert.equal(r.responsePlan.maxSentences,undefined);
 assert.match(policy(r),/complete executable code/);assert.doesNotMatch(policy(r),/40 words/);
});
test('explicit code-only DSA answer is not rejected for missing default six headings',async()=>{
 const {validateCanonicalAnswer}=await import('../../../../dist-electron/electron/intelligence/engine/AnswerValidation.js');
 const q='Reverse a list. Only code.';const req={...request(q),answerContext:{answerPlan:{answerType:'dsa_question_answer',question:q}}};
 const result={resolvedQuestion:q,prompt:{includedEvidenceIds:[]},contextPlan:{requiredSources:[]},responsePlan:{detailLevel:'concise'},evidencePack:{items:[]}};
 assert.equal(validateCanonicalAnswer(req,result,'```python\ndef reverse(a):\n    return a[::-1]\n```'),null);
 assert.equal(validateCanonicalAnswer(req,result,'Here is the answer.' )?.reason,'coding');
});
test('one word is not treated as an entire sentence',async()=>{
 const r=await prepare('Is a stack LIFO? Answer in one word.',preferences('long','bullets'));
 assert.equal(r.responsePlan.maxSentences,undefined);assert.match(policy(r),/exactly one word/);assert.doesNotMatch(policy(r),/exactly one sentence|6 short speakable bullets/);
});
