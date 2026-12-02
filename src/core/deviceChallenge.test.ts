import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  clearPendingDeviceChallengesForTests,
  issueDeviceChallenge,
  verifyAndConsumeDeviceChallenge,
} from './deviceChallenge.js';

const subject = 'test-account-1';
const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicKeySpkiBase64 = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');

afterEach(() => clearPendingDeviceChallengesForTests());

function proofFor(challengeId: string, challengeBase64: string, owner = subject) {
  const signatureBase64 = sign('sha256', Buffer.from(challengeBase64, 'base64'), keys.privateKey).toString('base64');
  return { challengeId, subject: owner, publicKeySpkiBase64, signatureBase64 };
}

test('accepts valid P-256 proof and consumes challenge exactly once', () => {
  const issued = issueDeviceChallenge(subject, 1_000);
  const proof = proofFor(issued.challengeId, issued.challengeBase64);
  assert.equal(verifyAndConsumeDeviceChallenge(proof, 1_001), true);
  assert.equal(verifyAndConsumeDeviceChallenge(proof, 1_002), false);
});

test('rejects expired challenge', () => {
  const issued = issueDeviceChallenge(subject, 1_000);
  assert.equal(verifyAndConsumeDeviceChallenge(proofFor(issued.challengeId, issued.challengeBase64), 91_001), false);
});

test('rejects subject mismatch and consumes challenge', () => {
  const issued = issueDeviceChallenge(subject, 1_000);
  const proof = proofFor(issued.challengeId, issued.challengeBase64, 'other-account');
  assert.equal(verifyAndConsumeDeviceChallenge(proof, 1_001), false);
  assert.equal(verifyAndConsumeDeviceChallenge(proofFor(issued.challengeId, issued.challengeBase64), 1_002), false);
});

test('rejects signature tampering', () => {
  const issued = issueDeviceChallenge(subject, 1_000);
  const proof = proofFor(issued.challengeId, issued.challengeBase64);
  proof.signatureBase64 = Buffer.alloc(64, 7).toString('base64');
  assert.equal(verifyAndConsumeDeviceChallenge(proof, 1_001), false);
});

test('rejects malformed key and signature encodings', () => {
  const issued = issueDeviceChallenge(subject, 1_000);
  assert.equal(verifyAndConsumeDeviceChallenge({
    challengeId: issued.challengeId,
    subject,
    publicKeySpkiBase64: 'not-base64!',
    signatureBase64: 'not-base64!',
  }, 1_001), false);
});

test('challenge has 32 random bytes and bounded expiry', () => {
  const issued = issueDeviceChallenge(subject, 1_000);
  assert.equal(Buffer.from(issued.challengeBase64, 'base64').length, 32);
  assert.equal(issued.expiresAt, 91_000);
});
