import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleSneakPeekPrompt } from '../../../../dist-electron/electron/intelligence/engine/PromptAssembler.js';
import { planResponse } from '../../../../dist-electron/electron/intelligence/engine/ResponsePlanner.js';
import { ollamaContextWindow } from '../../../../dist-electron/electron/llm/ollamaContext.js';

function input(compact, n=8) {
 const question='Summarize these authorized documents, including their technical details.';
 const items=Array.from({length:n},(_,i)=>({evidenceId:`cite_${i}`,canonicalSource:'my_files',sourceKind:'personal_file',sourceId:`file_${i}`,revisionId:`rev_${i}`,scope:{kind:'file',id:`file_${i}`},authority:'evidence',text:`Evidence ${i}: violet dispatch ${'specific implementation detail '.repeat(25)} 中文 données.`,provenance:{pageStart:i+1,pageEnd:i+1,documentName:`Document ${i}.pdf`,sourceLocator:`page:${i+1}`},citation:{documentName:`Document ${i}.pdf`,pageStart:i+1},score:{final:0.92},relevance:0.92,confidence:0.85,reasonIncluded:'Retrieved for the current authorized question using lexical and vector candidate relevance.'}));
 items.push({...items[0],evidenceId:'duplicate'});items.push({...items[0],evidenceId:'referent',authority:'referent',text:'PRIVATE_REFERENT_CANARY'});
 return {request:{requestId:'compact-110',sessionId:'compact-110',surface:'manual-chat',userMessage:question,currentTurn:{id:'now',role:'user',content:question},recentConversation:[],contextPermissions:{conversation:false,transcript:false,mode:false,project:false,profile:false,files:true,memory:false,screen:false,generalKnowledge:true}},question,contextPlan:{requiredSources:['my_files'],optionalSources:[],forbiddenSources:[],retrievalRequired:true},conversationContext:{immediatePreviousTurns:[],recentTranscriptWindow:[],olderConversationTurnsAvailable:0,currentTurnIncluded:false,longTermKnowledgeIncluded:false},evidencePack:{items},responsePlan:{...planResponse({question}),compactLocalText:compact}};
}
const evidence=p=>p.finalPrompt.match(/<evidence>[\s\S]*?<\/evidence>/)?.[0]??'';
test('tiny local evidence omits retrieval diagnostics, not authorized facts, IDs, revisions or citations',()=>{
 const fixture=input(true),compact=assembleSneakPeekPrompt(fixture),full=assembleSneakPeekPrompt({...fixture,responsePlan:{...fixture.responsePlan,compactLocalText:false}});
 assert.deepEqual(compact.includedEvidenceIds,full.includedEvidenceIds);assert.equal(compact.includedEvidenceIds.length,8);
 const block=evidence(compact),normal=evidence(full);assert.doesNotMatch(block,/<(?:relevance|confidence|authority|reason)>/);assert.match(normal,/<relevance>/);
 assert.deepEqual(block.match(/<text>[\s\S]*?<\/text>/g),normal.match(/<text>[\s\S]*?<\/text>/g));
 for(const field of ['source_revision','scope','provenance','citation'])assert.deepEqual(block.match(new RegExp(`<${field}>[\\s\\S]*?<\\/${field}>`,'g')),normal.match(new RegExp(`<${field}>[\\s\\S]*?<\\/${field}>`,'g')));
 assert.doesNotMatch(compact.finalPrompt,/PRIVATE_REFERENT_CANARY/);assert.ok(compact.finalPrompt.includes(fixture.question));assert.ok(Buffer.byteLength(block)<Buffer.byteLength(normal));
 assert.ok(ollamaContextWindow('llama3.2:3b',[{content:compact.finalPrompt}])<=ollamaContextWindow('llama3.2:3b',[{content:full.finalPrompt}]));
 console.log(JSON.stringify({compactEvidenceBytes:Buffer.byteLength(block),fullEvidenceBytes:Buffer.byteLength(normal),compactPromptBytes:Buffer.byteLength(compact.finalPrompt),fullPromptBytes:Buffer.byteLength(full.finalPrompt),compactWindow:ollamaContextWindow('llama3.2:3b',[{content:compact.finalPrompt}]),fullWindow:ollamaContextWindow('llama3.2:3b',[{content:full.finalPrompt}]),included:compact.includedEvidenceIds.length}));
});
