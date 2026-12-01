import { readProviderScopePolicy } from '../../context-intelligence/policies/provider-scope-policy';
import { SettingsManager } from '../../services/SettingsManager';
import { isIntelligenceFlagEnabled } from '../intelligenceFlags';

// Multiple compiled Electron entries share the same revocation signal.
const key = Symbol.for('sneak-peek.memory.revoke');
const processState = globalThis as typeof globalThis & { [key]?: AbortController };

export function externalMemorySignal(): AbortSignal {
  return (processState[key] ??= new AbortController()).signal;
}

export function revokeExternalMemoryWork(): void {
  processState[key]?.abort('memory-permission-changed');
  processState[key] = new AbortController();
}

export function externalMemoryAllowed(): boolean {
  try {
    const settings = SettingsManager.getInstance();
    const scopes = readProviderScopePolicy();
    return settings.get('externalMemoryDataEnabled') === true
      && settings.get('hindsightExplicitlyDisabled') !== true
      && isIntelligenceFlagEnabled('hindsightMemory')
      && scopes?.post_call_summary !== false && scopes?.transcript !== false;
  } catch { return false; }
}
