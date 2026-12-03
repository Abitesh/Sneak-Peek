import { app, BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { LocalIntelligenceApi } from './LocalIntelligenceApi';
import { LocalModelService, LOCAL_AI_ID, managedLocalModelMetadata } from './LocalModelService';
import { canonicalApiPorts } from './CanonicalApi';
import { SettingsManager } from '../services/SettingsManager';
import { CredentialsManager } from '../services/CredentialsManager';
import { isTrustedAppUrl } from '../utils/windowTrust';
export function registerLocalAi(safeHandle:(name:string,fn:(event:IpcMainInvokeEvent,...args:any[])=>any)=>void,appState:any) {
  const local=new LocalModelService(app.getAppPath(), app.isPackaged
    ? { profile: app.getPath('userData'), resources: process.resourcesPath } : undefined);const settings=SettingsManager.getInstance();
  const selected=()=>appState.processingHelper.getLLMHelper();
  const api=new LocalIntelligenceApi({...canonicalApiPorts(selected,local),readKeys:()=>settings.get('localApiKeys')??[],saveKeys:keys=>{if(!settings.set('localApiKeys',keys))throw new Error('Could not save API keys');}});
  const trusted=(event:IpcMainInvokeEvent)=>{
    if(event.senderFrame!==event.sender.mainFrame || !isTrustedAppUrl(event.senderFrame?.url??'',app.getAppPath(),!app.isPackaged&&process.env.NODE_ENV==='development') || !BrowserWindow.fromWebContents(event.sender)?.isVisible())throw new Error('Local AI controls require the visible application');
  };
  safeHandle('local-ai:control',async(event,action:unknown,value:unknown)=>{
    trusted(event);
    switch(action){
      case 'status':return {model:local.status(),api:api.status(),models:await canonicalApiPorts(selected,local).models()};
      case 'model-start':{
        if(value!==undefined&&typeof value!=='boolean')throw new Error('Invalid adapter selection');
        await local.start(value===true);
        try{const provider=managedLocalModelMetadata;const credentials=CredentialsManager.getInstance();credentials.saveCustomProvider(provider);
          if(!credentials.getCustomProviders().some(p=>p.id===provider.id&&p.curlCommand===provider.curlCommand))throw new Error('Could not save local provider');
          if(selected().getCurrentModelId()===LOCAL_AI_ID)selected().setModel(LOCAL_AI_ID,[provider]);
        }catch(error){await local.stop();throw error;}
        return local.status();
      }
      case 'model-stop':await api.stop();await local.stop();return local.status();
      case 'api-start':return api.start(value===undefined?43127:value as number);
      case 'api-stop':await api.stop();return api.status();
      case 'key-create':return api.issue(value as import('./LocalIntelligenceApi').ApiScope[]);
      case 'key-rotate':if(typeof value!=='string')throw new Error('Invalid key');return api.rotate(value);
      case 'key-revoke':if(typeof value!=='string')throw new Error('Invalid key');api.revoke(value);return api.status();
      default:throw new Error('Unsupported Local AI action');
    }
  });
  // Never auto-start either service. Explicit owner action is required each launch.
  app.once('before-quit',()=>{void api.stop();void local.stop();});
}
