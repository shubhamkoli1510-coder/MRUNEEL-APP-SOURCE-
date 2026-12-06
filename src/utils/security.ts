/**
 * Security Engine for MRUNEEL Assistant.
 * PIN verifiers use PBKDF2-SHA-256 with a fresh random salt.
 * Legacy SHA-256 verifiers are upgraded after a successful PIN entry.
 */

const PIN_STORAGE_KEY = 'mruneel_pin_hash';
const LOCKOUT_KEY = 'mruneel_lockout_until';
const DEFAULT_PIN = '1234';
const PBKDF2_ITERATIONS = 210_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const LEGACY_SALT = '_mruneel_salt_2026';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(value: string): Uint8Array | null {
  if (!/^(?:[a-fA-F0-9]{2})+$/.test(value)) return null;
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) difference |= left[i] ^ right[i];
  return difference === 0;
}

function getCrypto(): Crypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle || !globalThis.crypto.getRandomValues) {
    throw new Error('Secure PIN storage requires Android WebView cryptography. Update Android System WebView and try again.');
  }
  return globalThis.crypto;
}

async function legacyHashPin(pin: string): Promise<string> {
  const cryptoApi = getCrypto();
  const data = new TextEncoder().encode(pin + LEGACY_SALT);
  const digest = await cryptoApi.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

/** Matches the pre-hardening non-cryptographic fallback so existing users can migrate. */
function legacyFallbackHashPin(pin: string): string {
  let hash = 0;
  const salted = pin + '_mruneel_salt';
  for (let i = 0; i < salted.length; i += 1) {
    const char = salted.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}

async function derivePinHash(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const cryptoApi = getCrypto();
  const key = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await cryptoApi.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    HASH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** Returns a versioned PBKDF2 verifier; each PIN gets a new random salt. */
export async function hashPin(pin: string): Promise<string> {
  if (!/^\d{4}$/.test(pin)) throw new Error('PIN must contain exactly four digits.');
  const cryptoApi = getCrypto();
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derivePinHash(pin, salt, PBKDF2_ITERATIONS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(hash)}`;
}

async function verifyVersionedPin(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false;
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000) return false;
  if (!salt || salt.length !== SALT_BYTES || !expected || expected.length !== HASH_BYTES) return false;
  const actual = await derivePinHash(pin, salt, iterations);
  return constantTimeEqual(actual, expected);
}

export async function verifyPin(enteredPin: string): Promise<boolean> {
  if (!/^\d{4}$/.test(enteredPin)) return false;
  try {
    const currentHash = localStorage.getItem(PIN_STORAGE_KEY);
    if (!currentHash) {
      // Preserve first-run compatibility; default PIN is deliberately not treated as custom.
      return (await legacyHashPin(enteredPin)) === (await legacyHashPin(DEFAULT_PIN));
    }

    if (currentHash.startsWith('pbkdf2-sha256$')) {
      return verifyVersionedPin(enteredPin, currentHash);
    }

    // Migrate the old fixed-salt SHA-256 verifier only after a successful match.
    const legacyCandidate = await legacyHashPin(enteredPin);
    const legacyFallbackCandidate = legacyFallbackHashPin(enteredPin);
    const storedLegacy = new TextEncoder().encode(currentHash.toLowerCase());
    const isLegacyMatch = constantTimeEqual(new TextEncoder().encode(legacyCandidate), storedLegacy);
    const isFallbackLegacyMatch = constantTimeEqual(new TextEncoder().encode(legacyFallbackCandidate), storedLegacy);
    if (!isLegacyMatch && !isFallbackLegacyMatch) return false;

    const upgradedHash = await hashPin(enteredPin);
    localStorage.setItem(PIN_STORAGE_KEY, upgradedHash);
    return true;
  } catch {
    // Fail closed: never fall back to a weak hash when Web Crypto or storage fails.
    return false;
  }
}

export function isCustomPinConfigured(): boolean {
  try { return !!localStorage.getItem(PIN_STORAGE_KEY); } catch { return false; }
}

export async function saveNewPin(newPin: string): Promise<void> {
  const encoded = await hashPin(newPin);
  try {
    localStorage.setItem(PIN_STORAGE_KEY, encoded);
  } catch {
    throw new Error('Could not securely save the PIN on this device.');
  }
}

export function isLockedOut(): { locked: boolean; remainingSeconds: number } {
  try {
    const lockoutUntil = localStorage.getItem(LOCKOUT_KEY);
    if (!lockoutUntil) return { locked: false, remainingSeconds: 0 };
    const until = Number.parseInt(lockoutUntil, 10);
    const now = Date.now();
    if (Number.isFinite(until) && now < until) {
      return { locked: true, remainingSeconds: Math.ceil((until - now) / 1000) };
    }
    localStorage.removeItem(LOCKOUT_KEY);
  } catch {
    // Storage failure must not crash the lock screen.
  }
  return { locked: false, remainingSeconds: 0 };
}

export function triggerLockout(seconds: number = 30): void {
  try {
    const safeSeconds = Number.isFinite(seconds) ? Math.min(300, Math.max(1, seconds)) : 30;
    localStorage.setItem(LOCKOUT_KEY, (Date.now() + safeSeconds * 1000).toString());
  } catch {
    // The UI still blocks repeated attempts for the current session.
  }
}

/**
 * Biometric authentication remains unavailable until a real native,
 * challenge-bound BiometricPrompt flow is implemented. Never simulate success.
 */
export async function authenticateBiometric(): Promise<{ success: boolean; message: string }> {
  return {
    success: false,
    message: 'Secure biometric verification is not implemented yet. Please use your PIN.',
  };
}
