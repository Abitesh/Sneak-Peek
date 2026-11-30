// Synthetic, provider-free A1 comparison. Run against compiled source trees;
// these timings are preparation CPU time, NOT model latency or renderer paint.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
const require = createRequire(import.meta.url);
const defaultRoot=fileURLToPath(new URL('../../',import.meta.url));
const roots=process.argv.slice(2);
if(roots.length>2) throw new Error('Usage: node scripts/audit/benchmark-a1-preparation.mjs [baseline-root] [candidate-root]');
const runtimes=(roots.length?roots:[defaultRoot]).map((root,index)=>{
  const load=part=>require(resolve(root,'dist-electron/electron',part+'.js'));
  return {label:roots.length===2?(index===0?'baseline':'candidate'):'current',
    store:load('context-intelligence/question/conversation-state-store'),
    recent:load('intelligence/engine/TranscriptContext').getRecentConversationContext,
    assemble:load('intelligence/engine/PromptAssembler').assembleSneakPeekPrompt,
    engine:new (load('intelligence/engine/SneakPeekIntelligenceEngine').SneakPeekIntelligenceEngine)()};
});
const perms={conversation:true,transcript:false,screen:false,mode:false,project:false,profile:false,files:false,memory:false,generalKnowledge:true};
const question='Explain that again, including an example of the main operation and its limitations.';
const sessionId='a1-synthetic-comparison';
const current={id:'request-current',role:'user',speaker:'user',text:question,timestamp:501000,finalized:true,source:'manual'};
const summary=values=>{const v=[...values].sort((a,b)=>a-b);return {n:v.length,p50Ms:v[Math.ceil(v.length*.5)-1],p95Ms:v[Math.ceil(v.length*.95)-1],maxMs:v.at(-1)};};
const seed=(store,size)=>{
  store.clearConversationState(sessionId);
  for(let i=1;i<=size;i++)store.appendConversationTurn({sessionId,turnId:`t${i}`,role:i%2?'user':'assistant',speaker:i%2?'user':'assistant',
    text:`Synthetic turn ${i}: `+'The earlier technical concept. '.repeat(10),timestamp: i*1000,
    finalized:true,source:'manual',metadata:{modeTemplateType:'general',fixture:{labels:['synthetic','test'],index:i}}});
};
const reports=[];
try {
  for(const size of [20,500]){
    seed(runtimes[0].store,size);
    // All bundle copies use the existing process-wide conversation store.
    // No asynchronous mutations occur during the matched runs.
    const recentRequest={sessionId,currentTurn:{...current,timestamp:(size+1)*1000},recentWindowSeconds:180};
    const history=runtimes[0].store.getRecentConversationTurns(sessionId,12).map(t=>({id:t.id,role:t.role,content:t.text,createdAt:t.timestamp,metadata:t.metadata}));
    const request={requestId:'request-current',sessionId,surface:'manual-chat',userMessage:question,manualQuestion:question,
      currentTurn:{id:current.id,role:'user',content:question,createdAt:(size+1)*1000},recentConversation:history,contextPermissions:perms,
      answerContext:{promptTier:'tiny',referenceSourceIds:[],personalSourceIds:[]}};
    const rows=runtimes.map(runtime=>({runtime,window:[],engine:[],stages:{},promptBytes:0,promptChars:0,windowResult:null,contract:null}));
    for(let i=0;i<240;i++){
      // Alternate order to reduce JIT/GC/order bias. First 40 are warmup.
      const order=i%2?[...rows].reverse():rows;
      for(const row of order){
        const t=performance.now();const window=row.runtime.recent(recentRequest);const windowMs=performance.now()-t;
        const p=performance.now();const result=await row.runtime.engine.handle(request);const engineMs=performance.now()-p;
        assert.equal(result.providerAttempt.status,'not-started');
        assert.equal(result.evidence.items.length,0);
        assert.ok(result.prompt.finalPrompt.includes('<current_question>'));
        if(i<40)continue;
        row.window.push(windowMs);row.engine.push(engineMs);
        for(const [key,ms] of Object.entries(result.diagnostics.stageMs??{}))(row.stages[key]??=[]).push(ms);
        row.promptBytes=Buffer.byteLength(result.prompt.finalPrompt,'utf8');row.promptChars=result.prompt.finalPrompt.length;
        row.windowResult=window;
        row.contract={resolvedQuestion:result.resolvedQuestion,contextPlan:result.contextPlan,responsePlan:result.responsePlan,
          conversationContext:result.conversationContext,evidenceIds:result.prompt.includedEvidenceIds};
      }
    }
    if(rows.length===2){assert.deepEqual(rows[0].windowResult,rows[1].windowResult);assert.deepEqual(rows[0].contract,rows[1].contract);}
    reports.push({storedTurns:size,results:rows.map(row=>({label:row.runtime.label,window:summary(row.window),enginePreparation:summary(row.engine),
      stages:Object.fromEntries(Object.entries(row.stages).map(([key,values])=>[key,summary(values)])),promptBytes:row.promptBytes,promptChars:row.promptChars}))});
  }
  // The rendered history example is deliberately eligible for exact-current-turn
  // suppression. Actual provider tokens require the selected model's tokenizer.
  const older={...current,id:'prior',text:'Earlier question',timestamp:1000};
  const previous={...current,id:'answer',role:'assistant',speaker:'assistant',text:'Earlier response',timestamp:2000};
  const promptInput={request:{requestId:'request-current',sessionId,surface:'manual-chat',userMessage:question,currentTurn:{id:current.id,role:'user',content:question},recentConversation:[],contextPermissions:perms},question,
    contextPlan:{requiredSources:['recent_conversation','longer_conversation'],optionalSources:[],forbiddenSources:[],retrievalRequired:false},
    conversationContext:{currentTurn:current,immediatePreviousTurns:[previous,older],recentTranscriptWindow:[older,previous,current],olderConversationTurnsAvailable:0,currentTurnIncluded:true,longTermKnowledgeIncluded:false},evidencePack:{items:[]}};
  const promptReports=runtimes.map(runtime=>{const prompt=runtime.assemble(promptInput).finalPrompt;return {label:runtime.label,bytes:Buffer.byteLength(prompt,'utf8'),questionOccurrences:prompt.split(question).length-1};});
  console.log(JSON.stringify({environment:{node:process.version,platform:process.platform,arch:process.arch},
    classification:'synthetic CPU preparation; no model, provider, retrieval, renderer, or physical audio timing',warmupIterations:40,measuredIterations:200,reports,promptReports},null,2));
} finally {runtimes[0].store.clearConversationState(sessionId);}
