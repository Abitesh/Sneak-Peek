import type { AppAPIConfig } from './EmbeddingProviderResolver';

/** Both boot-time callers must provide the same ordered pool and policy.
 * Settings edits use their separate explicit-key-management path. */
export function startupEmbeddingConfig(
    stored: { openaiKey?: string; geminiKey?: string },
    providerDataScopes: AppAPIConfig['providerDataScopes'],
    env: Record<string, string | undefined> = process.env,
): AppAPIConfig {
    const geminiKeys: string[] = [];
    const add = (key?: string) => {
        const value = (key || '').trim();
        if (value && !geminiKeys.includes(value)) geminiKeys.push(value);
    };
    add(stored.geminiKey);
    for (const name of ['GEMINI_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3', 'GEMINI_API_KEY_4', 'GEMINI_API_KEY_5', 'GEMINI_API_KEY_6', 'GOOGLE_API_KEY']) {
        add(env[name]);
    }
    return {
        openaiKey: stored.openaiKey || env.OPENAI_API_KEY,
        geminiKey: stored.geminiKey || env.GOOGLE_API_KEY || env.GEMINI_API_KEY,
        geminiKeys,
        ollamaUrl: env.OLLAMA_URL || 'http://localhost:11434',
        providerDataScopes,
    };
}
