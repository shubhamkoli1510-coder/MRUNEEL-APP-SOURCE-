import { registerPlugin } from '@capacitor/core';

export interface LocalBrainStatus {
  available: boolean;
  initialized: boolean;
  modelInstalled: boolean;
  modelBytes: number;
  provider: 'local-model';
}

interface LocalBrainNativePlugin {
  getStatus(): Promise<LocalBrainStatus>;
  importModel(options: { expectedSha256: string }): Promise<{ installed: boolean; fileName: string; modelBytes: number; sha256: string }>;
  initialize(): Promise<{ ready: boolean; message: string }>;
  generate(options: { prompt: string }): Promise<{ text: string; provider: 'local-model'; offline: true }>;
}

const LocalBrain = registerPlugin<LocalBrainNativePlugin>('LocalBrain');

/**
 * Thin typed bridge to the Android-only LiteRT-LM plugin.
 * It never downloads a model and never contacts a remote provider.
 */
export const localBrainAdapter = {
  async isAvailable(): Promise<boolean> {
    try {
      let status = await LocalBrain.getStatus();
      if (!status.modelInstalled) return false;
      if (!status.initialized) {
        const initialized = await LocalBrain.initialize();
        if (!initialized.ready) return false;
        status = await LocalBrain.getStatus();
      }
      return status.initialized && status.modelInstalled;
    } catch {
      // Web builds and Android devices without an imported model remain unavailable.
      return false;
    }
  },

  async initialize(): Promise<{ ready: boolean; message: string }> {
    return LocalBrain.initialize();
  },

  async generate(prompt: string): Promise<string> {
    const result = await LocalBrain.generate({ prompt });
    if (result.provider !== 'local-model' || result.offline !== true) {
      throw new Error('Local brain returned an unexpected provider');
    }
    return result.text.trim();
  },

  async importModel(expectedSha256: string) {
    if (!/^[a-fA-F0-9]{64}$/.test(expectedSha256.trim())) {
      throw new Error('Trusted SHA-256 must contain exactly 64 hexadecimal characters');
    }
    return LocalBrain.importModel({ expectedSha256: expectedSha256.trim().toLowerCase() });
  },

  async getStatus(): Promise<LocalBrainStatus | null> {
    try {
      return await LocalBrain.getStatus();
    } catch {
      return null;
    }
  },
};
