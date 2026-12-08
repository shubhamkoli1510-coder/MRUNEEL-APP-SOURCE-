export interface DeviceIdentityPublicKey {
  keyId: string;
  algorithm: 'ECDSA_P256_SHA256';
  publicKeySpkiBase64: string;
}

export interface DeviceChallengeSignature {
  keyId: string;
  signatureBase64: string;
}

export function isValidServerChallengeBase64(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(value)) return false;
  try {
    const decoded = atob(value);
    return decoded.length === 32 && btoa(decoded) === value;
  } catch {
    return false;
  }
}

export function isValidDeviceIdentity(value: unknown): value is DeviceIdentityPublicKey {
  if (!value || typeof value !== 'object') return false;
  const identity = value as Partial<DeviceIdentityPublicKey>;
  return identity.keyId === 'mruneel.device.identity.v1' &&
    identity.algorithm === 'ECDSA_P256_SHA256' &&
    typeof identity.publicKeySpkiBase64 === 'string' &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(identity.publicKeySpkiBase64) &&
    identity.publicKeySpkiBase64.length >= 80 &&
    identity.publicKeySpkiBase64.length <= 700;
}

export function isValidDeviceSignature(value: unknown): value is DeviceChallengeSignature {
  if (!value || typeof value !== 'object') return false;
  const signature = value as Partial<DeviceChallengeSignature>;
  return signature.keyId === 'mruneel.device.identity.v1' &&
    typeof signature.signatureBase64 === 'string' &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(signature.signatureBase64) &&
    signature.signatureBase64.length >= 8 &&
    signature.signatureBase64.length <= 196;
}
