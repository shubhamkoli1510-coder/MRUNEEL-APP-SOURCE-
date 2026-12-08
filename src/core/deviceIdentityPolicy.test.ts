import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidDeviceIdentity,
  isValidDeviceSignature,
  isValidServerChallengeBase64,
} from './deviceIdentityPolicy';

const validChallenge = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)));

test('accepts exactly 32 bytes of canonical Base64 server challenge', () => {
  assert.equal(isValidServerChallengeBase64(validChallenge), true);
  assert.equal(isValidServerChallengeBase64(btoa('too short')), false);
  assert.equal(isValidServerChallengeBase64(validChallenge + '\n'), false);
  assert.equal(isValidServerChallengeBase64('not-base64!'), false);
});

test('accepts only the expected P-256 Android Keystore identity envelope', () => {
  assert.equal(isValidDeviceIdentity({
    keyId: 'mruneel.device.identity.v1',
    algorithm: 'ECDSA_P256_SHA256',
    publicKeySpkiBase64: 'A'.repeat(120),
  }), true);
  assert.equal(isValidDeviceIdentity({
    keyId: 'unexpected-key',
    algorithm: 'ECDSA_P256_SHA256',
    publicKeySpkiBase64: 'A'.repeat(120),
  }), false);
});

test('accepts only bounded signature envelope for the expected key', () => {
  assert.equal(isValidDeviceSignature({
    keyId: 'mruneel.device.identity.v1',
    signatureBase64: 'A'.repeat(96),
  }), true);
  assert.equal(isValidDeviceSignature({
    keyId: 'other-key',
    signatureBase64: 'A'.repeat(96),
  }), false);
});
