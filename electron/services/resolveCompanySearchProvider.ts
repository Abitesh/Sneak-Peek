import { TavilyPublicResearchProvider } from './PublicResearch';

// User-key only; never install hosted fallback or make a connection probe.
// Resolve lazily from explicit research actions, not on ordinary answers.
export function createCompanySearchProviderResolver(readKey: () => string | undefined) {
  let current: { key: string; provider: TavilyPublicResearchProvider } | undefined;
  const invalidate = () => { current?.provider.dispose(); current = undefined; };
  const resolve = (): TavilyPublicResearchProvider | null => {
    const key = readKey()?.trim();
    if (!key || !/^tvly-[^\s]{8,}$/.test(key)) { invalidate(); return null; }
    if (current?.key !== key) {
      invalidate();
      current = { key, provider: new TavilyPublicResearchProvider(key, { current: () => readKey()?.trim() === key }) };
    }
    return current.provider;
  };
  return { resolve, invalidate };
}
const singleton = createCompanySearchProviderResolver(() => {
  try { return require('./CredentialsManager').CredentialsManager.getInstance().getTavilyApiKey(); }
  catch { return undefined; }
});
export const resolveCompanySearchProvider = singleton.resolve;
export const invalidateCompanySearchProvider = singleton.invalidate;
