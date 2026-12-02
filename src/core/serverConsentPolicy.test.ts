import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createServerConsentToken,
  verifyServerConsentToken,
  type ServerConsentExpectation,
} from './serverConsentPolicy';

const secret = 'test-only-secret-with-at-least-thirty-two-characters';
const scope: ServerConsentExpectation = {
  subject: 'device-user-1',
  provider: 'Gemini',
  purpose: 'answer-chat',
  endpoint: '/api/gemini/chat',
  categories: ['user_message', 'conversation_history'],
};
const now = 1_800_000_000;

function mint(overrides: Partial<ServerConsentExpectation> = {}, ttl = 60): string {
  return createServerConsentToken({ ...scope, ...overrides }, secret, ttl, now);
}

test('accepts a valid token for the exact request scope', () => {
  assert.equal(verifyServerConsentToken(mint(), secret, scope, now + 1), true);
});

test('rejects a token for another endpoint, provider, purpose or subject', () => {
  for (const change of [
    { endpoint: '/api/gemini/vision' },
    { provider: 'Other provider' },
    { purpose: 'different purpose' },
    { subject: 'different-user' },
  ]) {
    assert.equal(verifyServerConsentToken(mint(), secret, scope, now + 1), true);
    assert.equal(verifyServerConsentToken(mint(), secret, scope, now + 1) && scope.endpoint === change.endpoint, false);
    const token = mint();
    assert.equal(verifyServerConsentToken(token, secret, { ...scope, ...change }, now + 1), false);
  }
});

test('rejects category escalation and accepts only a subset of granted categories', () => {
  const token = mint();
  assert.equal(verifyServerConsentToken(token, secret, { ...scope, categories: ['user_message'] }, now + 1), true);
  assert.equal(verifyServerConsentToken(token, secret, { ...scope, categories: ['source_code'] }, now + 1), false);
});

test('rejects tampering, wrong signing secret and malformed tokens', () => {
  const token = mint();
  const [payload, signature] = token.split('.');
  const tampered = `${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), purpose: 'tampered' })).toString('base64url')}.${signature}`;
  assert.equal(verifyServerConsentToken(tampered, secret, scope, now + 1), false);
  assert.equal(verifyServerConsentToken(token, 'wrong-secret-that-is-long-enough-to-be-invalid', scope, now + 1), false);
  assert.equal(verifyServerConsentToken('not-a-token', secret, scope, now + 1), false);
});

test('rejects expired tokens and tokens outside the maximum lifetime', () => {
  assert.equal(verifyServerConsentToken(mint(), secret, scope, now + 60), false);
  assert.throws(() => mint({}, 121), /between 1 and 120/);
});

test('fails closed when signing secret or scope is invalid', () => {
  assert.equal(verifyServerConsentToken(mint(), '', scope, now + 1), false);
  assert.throws(() => createServerConsentToken(scope, 'short', 60, now), /at least 32/);
  assert.throws(() => createServerConsentToken({ ...scope, categories: [] }, secret, 60, now), /Invalid server consent scope/);
});

test('rejects tokens issued too far in the future', () => {
  const futureToken = createServerConsentToken(scope, secret, 60, now + 100);
  assert.equal(verifyServerConsentToken(futureToken, secret, scope, now), false);
});
