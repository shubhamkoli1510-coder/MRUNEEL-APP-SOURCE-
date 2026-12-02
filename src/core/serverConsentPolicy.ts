import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const SERVER_CONSENT_CATEGORIES = [
  'user_message',
  'conversation_history',
  'profile',
  'personal_memory',
  'device_telemetry',
  'source_code',
  'camera_image',
] as const;

export type ServerConsentCategory = (typeof SERVER_CONSENT_CATEGORIES)[number];

export interface ServerConsentScope {
  subject: string;
  provider: string;
  purpose: string;
  endpoint: string;
  categories: ServerConsentCategory[];
}

interface SignedConsentPayload extends ServerConsentScope {
  version: 1;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
}

export interface ServerConsentExpectation {
  subject: string;
  provider: string;
  purpose: string;
  endpoint: string;
  categories: ServerConsentCategory[];
}

const MAX_TTL_SECONDS = 120;
const CLOCK_SKEW_SECONDS = 30;

function validText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
}

function validCategories(value: unknown): value is ServerConsentCategory[] {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => SERVER_CONSENT_CATEGORIES.includes(item)) &&
    new Set(value).size === value.length;
}

function validateScope(scope: ServerConsentScope): void {
  if (!validText(scope.subject) || !validText(scope.provider) ||
      !validText(scope.purpose) || !validText(scope.endpoint) ||
      !validCategories(scope.categories)) {
    throw new Error('Invalid server consent scope.');
  }
}

function sign(encodedPayload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(encodedPayload).digest();
}

/**
 * Mint only inside a trusted, authenticated server-side consent issuer.
 * Never expose the signing secret or this minting operation to an unauthenticated
 * public endpoint or bundle the secret in the Android application.
 */
export function createServerConsentToken(
  scope: ServerConsentScope,
  secret: string,
  ttlSeconds = 60,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  validateScope(scope);
  if (!validText(secret) || secret.length < 32) throw new Error('Consent signing secret must be at least 32 characters.');
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > MAX_TTL_SECONDS) {
    throw new Error('Consent token lifetime must be between 1 and 120 seconds.');
  }
  if (!Number.isInteger(nowSeconds) || nowSeconds < 0) throw new Error('Invalid consent issue time.');

  const payload: SignedConsentPayload = {
    ...scope,
    categories: [...scope.categories],
    version: 1,
    issuedAt: nowSeconds,
    expiresAt: nowSeconds + ttlSeconds,
    nonce: randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${encoded}.${sign(encoded, secret).toString('base64url')}`;
}

/** Verify exact request scope, signature, lifetime and expiry. Fail closed. */
export function verifyServerConsentToken(
  token: string,
  secret: string,
  expected: ServerConsentExpectation,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  try {
    if (!validText(token) || !validText(secret) || secret.length < 32 ||
        !Number.isInteger(nowSeconds) || nowSeconds < 0) return false;
    validateScope(expected);
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;

    const suppliedSignature = Buffer.from(parts[1], 'base64url');
    const expectedSignature = sign(parts[0], secret);
    if (suppliedSignature.length !== expectedSignature.length ||
        !timingSafeEqual(suppliedSignature, expectedSignature)) return false;

    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as SignedConsentPayload;
    if (payload.version !== 1 || !validText(payload.nonce) ||
        !Number.isInteger(payload.issuedAt) || !Number.isInteger(payload.expiresAt) ||
        payload.issuedAt > nowSeconds + CLOCK_SKEW_SECONDS ||
        payload.expiresAt <= nowSeconds ||
        payload.expiresAt <= payload.issuedAt ||
        payload.expiresAt - payload.issuedAt > MAX_TTL_SECONDS) return false;

    if (payload.subject !== expected.subject ||
        payload.provider !== expected.provider ||
        payload.purpose !== expected.purpose ||
        payload.endpoint !== expected.endpoint) return false;

    if (!validCategories(payload.categories)) return false;
    return expected.categories.every((category) => payload.categories.includes(category));
  } catch {
    return false;
  }
}
