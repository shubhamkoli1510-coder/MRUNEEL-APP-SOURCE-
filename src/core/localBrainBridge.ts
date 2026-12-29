import { registerPlugin } from '@capacitor/core';

export interface LocalBrainStatus {
  available: boolean;
  initialized: boolean;
  modelInstalled: boolean;
  modelBytes: number;
  provider: 'local-model';
}

export interface LocalBrainNativePlugin {
  getStatus(): Promise<LocalBrainStatus>;
  importModel(options: { expectedSha256: string }): Promise<{ installed: boolean; fileName: string; modelBytes: number; sha256: string }>;
  initialize(): Promise<{ ready: boolean; message: string }>;
  generate(options: { prompt: string }): Promise<{ text: string; provider: 'local-model'; offline: true }>;
}

const LocalBrain = registerPlugin<LocalBrainNativePlugin>('LocalBrain');

/**
 * Creates the typed bridge around the native plugin. Keeping the native
 * dependency injectable lets the bridge's safety and fallback behavior be
 * regression-tested without an Android runtime.
 */
export function createLocalBrainAdapter(plugin: LocalBrainNativePlugin) {
  return {
    async isAvailable(): Promise<boolean> {
      try {
        let status = await plugin.getStatus();
        if (!status.modelInstalled) return false;
        if (!status.initialized) {
          const initialized = await plugin.initialize();
          if (!initialized.ready) return false;
          status = await plugin.getStatus();
        }
        return status.initialized && status.modelInstalled;
      } catch {
        // Web builds and Android devices without an imported model remain unavailable.
        return false;
      }
    },

    async initialize(): Promise<{ ready: boolean; message: string }> {
      return plugin.initialize();
    },

    async generate(prompt: string): Promise<string> {
      const result = await plugin.generate({ prompt });
      if (result.provider !== 'local-model' || result.offline !== true) {
        throw new Error('Local brain returned an unexpected provider');
      }
      return result.text.trim();
    },

    async importModel(expectedSha256: string) {
      if (!/^[a-fA-F0-9]{64}$/.test(expectedSha256.trim())) {
        throw new Error('Trusted SHA-256 must contain exactly 64 hexadecimal characters');
      }
      return plugin.importModel({ expectedSha256: expectedSha256.trim().toLowerCase() });
    },

    async getStatus(): Promise<LocalBrainStatus | null> {
      try {
        return await plugin.getStatus();
      } catch {
        return null;
      }
    },
  };
}

export const localBrainAdapter = createLocalBrainAdapter(LocalBrain);
