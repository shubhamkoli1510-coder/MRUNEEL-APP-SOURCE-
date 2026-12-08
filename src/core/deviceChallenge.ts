import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual, verify as verifySignature } from 'node:crypto';

interface PendingChallenge {
  subject: string;
  challenge: Buffer;
  publicKeyFingerprint: Buffer;
  expiresAt: number;
}

export interface IssuedDeviceChallenge {
  challengeId: string;
  challengeBase64: string;
  expiresAt: number;
}

export interface DeviceChallengeProof {
  challengeId: string;
  subject: string;
  publicKeySpkiBase64: string;
  signatureBase64: string;
}

const CHALLENGE_TTL_MS = 90_000;
const MAX_PENDING_CHALLENGES = 10_000;
const pending = new Map<string, PendingChallenge>();

function decodeBase64(value: string, minBytes: number, maxBytes: number): Buffer | null {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  try {
    const decoded = Buffer.from(value, 'base64');
    if (decoded.length < minBytes || decoded.length > maxBytes ||
        decoded.toString('base64') !== value) return null;
    return decoded;
  } catch {
    return null;
  }
}

function decodeP256PublicKey(value: string): { der: Buffer; fingerprint: Buffer } | null {
  const der = decodeBase64(value, 64, 512);
  if (!der) return null;
  try {
    const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ec' ||
        key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return null;
    return { der, fingerprint: createHash('sha256').update(der).digest() };
  } catch {
    return null;
  }
}

/**
 * Issues a short-lived, subject-bound, one-time challenge for one exact P-256
 * public key. The caller must authenticate the subject and ensure this key is
 * the account's enrolled device key before issuing the challenge.
 */
export function issueDeviceChallenge(
  subject: string,
  publicKeySpkiBase64: string,
  nowMs = Date.now(),
): IssuedDeviceChallenge {
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 512 ||
      !Number.isSafeInteger(nowMs) || nowMs < 0) {
    throw new Error('Invalid device challenge subject or issue time.');
  }
  const key = decodeP256PublicKey(publicKeySpkiBase64);
  if (!key) throw new Error('A valid P-256 device public key is required.');

  if (pending.size >= MAX_PENDING_CHALLENGES) {
    for (const [id, item] of pending) if (item.expiresAt <= nowMs) pending.delete(id);
    if (pending.size >= MAX_PENDING_CHALLENGES) throw new Error('Device challenge capacity reached.');
  }
  const challenge = randomBytes(32);
  const challengeId = randomUUID();
  const expiresAt = nowMs + CHALLENGE_TTL_MS;
  pending.set(challengeId, {
    subject,
    challenge,
    publicKeyFingerprint: key.fingerprint,
    expiresAt,
  });
  return { challengeId, challengeBase64: challenge.toString('base64'), expiresAt };
}

/**
 * Consumes the challenge before verifying the proof, preventing replay and
 * repeated signature attempts. The supplied key must match the key bound when
 * the challenge was issued. This helper does not authenticate the subject or
 * enroll a key; callers must do both in a trusted server-side flow.
 */
export function verifyAndConsumeDeviceChallenge(
  proof: DeviceChallengeProof,
  nowMs = Date.now(),
): boolean {
  if (!proof || typeof proof.challengeId !== 'string' ||
      typeof proof.subject !== 'string' || !Number.isSafeInteger(nowMs) || nowMs < 0) return false;

  const stored = pending.get(proof.challengeId);
  if (!stored) return false;
  pending.delete(proof.challengeId);

  if (stored.expiresAt <= nowMs || stored.subject !== proof.subject) return false;
  const key = decodeP256PublicKey(proof.publicKeySpkiBase64);
  const signature = decodeBase64(proof.signatureBase64, 8, 144);
  if (!key || !signature ||
      !timingSafeEqual(stored.publicKeyFingerprint, key.fingerprint)) return false;

  try {
    const publicKey = createPublicKey({ key: key.der, format: 'der', type: 'spki' });
    return verifySignature('sha256', stored.challenge, publicKey, signature);
  } catch {
    return false;
  }
}

/** Test-only isolation helper; never expose through an HTTP endpoint. */
export function clearPendingDeviceChallengesForTests(): void {
  pending.clear();
}
