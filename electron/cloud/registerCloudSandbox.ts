import { app, BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { CLOUD_REQUEST_ID, CloudSandboxSession } from './CloudSandboxSession';
import { isTrustedAppUrl } from '../utils/windowTrust';

export function registerCloudSandbox(
  safeHandle: (channel: string, handler: (event: IpcMainInvokeEvent, action: unknown, data?: unknown) => unknown) => void,
) {
  const sessions = new Map<WebContents, CloudSandboxSession>();
  const shutdown = () => {
    for (const session of sessions.values()) session.disconnect();
    sessions.clear();
  };
  app.once('will-quit', shutdown);
  safeHandle('cloud-sandbox:control', async (event, action, raw) => {
    const frame = event.senderFrame;
    if (frame !== event.sender.mainFrame ||
        !isTrustedAppUrl(frame?.url ?? '', app.getAppPath(), !app.isPackaged && process.env.NODE_ENV === 'development') ||
        !BrowserWindow.fromWebContents(event.sender)?.isVisible()) throw new Error('Cloud controls require the visible application.');
    const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    let session = sessions.get(event.sender);
    if (action === 'connect' || action === 'login' || action === 'google-start') {
      if (!session) {
        session = new CloudSandboxSession();
        sessions.set(event.sender, session);
        event.sender.once('destroyed', () => {
          sessions.get(event.sender)?.disconnect();
          sessions.delete(event.sender);
        });
        event.sender.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
          if (isMainFrame && !isInPlace) sessions.get(event.sender)?.disconnect();
        });
      }
      if (action === 'google-start') return session.startGoogle(data.endpoint, data.profile);
      return action === 'login'
        ? session.login(data.endpoint, data.email, data.password, data.profile)
        : session.connect(data.endpoint, data.secret, data.profile);
    }
    if (action === 'disconnect') { session?.disconnect(); return; }
    if (action === 'stop') return session?.stop();
    if (!session) throw new Error('Connect to the Cloud sandbox first.');
    if (action === 'google-complete') return session.completeGoogle(data.state, data.code);
    if (action === 'allowances') return session.allowances();
    if (action === 'details') return session.details(data.billing === true);
    if (action === 'sources') return session.sources();
    if (action === 'research-catalog') return session.researchCatalog();
    if (action === 'evidence-upload' || action === 'evidence-research') return session.evidence(action, data);
    if (action === 'logout') return session.logout();
    if (action === 'embeddings' || action === 'transcription') {
      return session.capability(action, data.model, data.input, data.consent);
    }
    if (action === 'answer' && typeof data.id === 'string' && CLOUD_REQUEST_ID.test(data.id) && typeof data.stream === 'boolean') {
      const id = data.id;
      return session.answer(data.model, data.question, data.sourceIds, data.replace === true, data.stream ? text => {
        if (!event.sender.isDestroyed() && event.senderFrame === event.sender.mainFrame) {
          event.sender.send('cloud-sandbox:token', id, text);
        }
      } : undefined, data.includePrevious === true);
    }
    throw new Error('Unsupported Cloud sandbox operation.');
  });
}
