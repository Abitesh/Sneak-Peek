import type { LLMHelper } from '../LLMHelper';
import { DEFAULT_SESSION_PREFERENCES } from '../session/SessionPreferences';

interface ChatInput {
  model: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  stream?: boolean;
}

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
