import { createDefaultConfig } from '@core/defaults';
import type { AppPersistedConfig } from '@core/types';
import { parseAndMigrateConfig } from '@webview/core/config-migration';
import { hostRpc } from '@webview/core/rpc-client';

let persistenceQueue = Promise.resolve();

export async function loadPersistedConfig(): Promise<AppPersistedConfig> {
  try {
    const raw = await hostRpc.loadConfig();
    if (raw) {
      const parsed = parseAndMigrateConfig(raw);
      if (parsed.ok) return parsed.config;
    }
  } catch {
    // Use neutral defaults when host storage is unavailable.
  }
  return createDefaultConfig();
}

export function savePersistedConfig(config: AppPersistedConfig): Promise<void> {
  const json = JSON.stringify(config);
  persistenceQueue = persistenceQueue.catch(() => undefined).then(() => hostRpc.saveConfig(json));
  return persistenceQueue;
}
