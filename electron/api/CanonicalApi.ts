import { LLMHelper } from '../LLMHelper';
import { createAnswerExecution } from '../intelligence/engine/AnswerExecution';
import { DEFAULT_SESSION_PREFERENCES } from '../session/SessionPreferences';
import type { ChatInput } from './LocalIntelligenceApi';
import { LOCAL_AI_ID, managedLocalModelMetadata, type LocalModelService } from './LocalModelService';

/** A private-source-free request boundary. API keys do not inherit desktop source consent. */
export function buildApiRequest(helper: Pick<LLMHelper,'getSneakPeekGenerationRouteOptions'>,input:ChatInput,signal:AbortSignal,id:string) {
  const route=helper.getSneakPeekGenerationRouteOptions([],false,{verifiedFallbacks:false});
  if(!route)throw new Error('Selected local route unavailable');
  route.maxAttempts=1;route.allowedProviders=[route.preferredProvider!];
  const question=input.messages.at(-1)!.content;
  return {requestId:id,sessionId:`api:${id}`,surface:'manual-chat' as const,userMessage:question,
    currentTurn:{id:`${id}:current`,role:'user' as const,content:question},
    recentConversation:input.messages.slice(0,-1).map((m,i)=>({...m,id:`${id}:${i}`})),
    cancellationSignal:signal,providerRoute:route,
    activeContext:{sessionPreferences:structuredClone({...DEFAULT_SESSION_PREFERENCES,format:'script' as const})},
    answerContext:{promptTier:'tiny' as const,callerSuppliedConversation:true as const,referenceSourceIds:[],personalSourceIds:[],providerRoute:route,allowPreparedMemory:false},
    contextPermissions:{conversation:true,transcript:false,screen:false,mode:false,project:false,profile:false,files:false,memory:false,generalKnowledge:true},
    providerPreferences:{preferredProvider:route.preferredProvider,preferredModel:input.model,allowedProviders:[route.preferredProvider!],allowFallback:false,maxAttempts:1}};
}
export function canonicalApiPorts(selected:()=>LLMHelper,local:LocalModelService) {
  const allowed=()=> {
    const helper=selected();const model=helper.getCurrentModelId();
    if(model===LOCAL_AI_ID && local.status().running)return {id:model,name:local.provider().name};
    if(helper.isUsingOllama() && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(helper.getOllamaBaseUrl()))return {id:model,name:model};
    return null;
  };
  const capabilities = ['chat', 'streaming', 'cancellation'] as const;
  return {
    async models(){
      const model=allowed();if(!model)return [];
      if(model.id!==LOCAL_AI_ID){
        try {const response=await fetch(selected().getOllamaBaseUrl().replace(/\/$/,'')+'/api/tags',{signal:AbortSignal.timeout(1500),redirect:'error'});
          if(!response.ok)return [];const body=await response.json() as {models?:{name:string}[]};
          if(!body.models?.some(m=>m.name===model.id))return [];
        }catch{return [];}
      }
      return [{ ...model, capabilities }];
    },
    async *generate(input:ChatInput,signal:AbortSignal,id:string) {
      if(allowed()?.id!==input.model)throw new Error('Exact selected local model unavailable');
      // Freeze route with a request-owned helper containing no cloud credentials.
      const helper=input.model===LOCAL_AI_ID?new LLMHelper():new LLMHelper(undefined,true,input.model,selected().getOllamaBaseUrl());
      if(input.model===LOCAL_AI_ID)helper.setModel(LOCAL_AI_ID,[managedLocalModelMetadata]);
      const request=buildApiRequest(helper,input,signal,id);
      const execution=createAnswerExecution(helper,{},request);let answer='';
      for await(const token of execution.stream){if(signal.aborted)throw new Error('cancelled');answer+=token;if(input.stream)yield token;}
      await execution.result;
      const final=await execution.finalize(answer,()=>!signal.aborted);
      if(final===null||signal.aborted)throw new Error('cancelled');
      if(input.stream && final!==answer)throw new Error('Stream requires revision; retry without streaming');
      if(!input.stream)yield final;
    }
  };
}
