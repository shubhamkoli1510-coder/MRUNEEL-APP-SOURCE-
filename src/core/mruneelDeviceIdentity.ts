import { registerPlugin } from '@capacitor/core';

export interface MruneelDeviceIdentity {
  keyId: string;
  algorithm: 'ECDSA_P256_SHA256';
  publicKeySpkiBase64: string;
}

export interface MruneelChallengeSignature {
  keyId: string;
  signatureBase64: string;
}

interface MruneelDeviceIdentityPlugin {
  createOrGetIdentity(): Promise<MruneelDeviceIdentity>;
  signChallenge(options: { challengeBase64: string }): Promise<MruneelChallengeSignature>;
}

const nativeIdentity = registerPlugin<MruneelDeviceIdentityPlugin>('MruneelDeviceIdentity');

/** Creates or retrieves a non-exportable P-256 key held by Android Keystore. */
export async function createOrGetMruneelDeviceIdentity(): Promise<MruneelDeviceIdentity> {
  const identity = await nativeIdentity.createOrGetIdentity();
  if (!identity.publicKeySpkiBase64 || identity.algorithm !== 'ECDSA_P256_SHA256') {
    throw new Error('Android Keystore returned an invalid device identity.');
  }
  return identity;
}

/** Signs a fresh server-issued challenge. The private key never leaves Android Keystore. */
export async function signMruneelServerChallenge(challengeBase64: string): Promise<MruneelChallengeSignature> {
  if (typeof challengeBase64 !== 'string' || !challengeBase64.trim()) {
    throw new Error('A server-issued challenge is required.');
  }
  const signed = await nativeIdentity.signChallenge({ challengeBase64 });
  if (!signed.signatureBase64) throw new Error('Android Keystore did not return a signature.');
  return signed;
}
