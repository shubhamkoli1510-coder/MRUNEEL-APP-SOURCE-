import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { hashPin, saveNewPin, verifyPin } from "./security";

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, String(value)); }
  removeItem(key: string): void { this.values.delete(key); }
  clear(): void { this.values.clear(); }
}

const storage = new MemoryStorage();
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

function installTestGlobals(cryptoValue: Crypto = webcrypto as unknown as Crypto): void {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: cryptoValue });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
}

test.beforeEach(() => {
  storage.clear();
  installTestGlobals();
});

test.after(() => {
  if (originalCrypto) Object.defineProperty(globalThis, "crypto", originalCrypto);
  else Reflect.deleteProperty(globalThis, "crypto");
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

test("new PIN hashes use versioned PBKDF2 with a fresh random salt", async () => {
  const first = await hashPin("2468");
  const second = await hashPin("2468");
  assert.match(first, /^pbkdf2-sha256\$210000\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
  assert.match(second, /^pbkdf2-sha256\$210000\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
  assert.notEqual(first, second);
});

test("saved PBKDF2 PIN verifies and wrong PIN fails", async () => {
  await saveNewPin("2468");
  assert.equal(await verifyPin("2468"), true);
  assert.equal(await verifyPin("1357"), false);
});

test("legacy fixed-salt SHA-256 PIN is upgraded after successful verification", async () => {
  const digest = await webcrypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("8642_mruneel_salt_2026"),
  );
  const legacyHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  storage.setItem("mruneel_pin_hash", legacyHash);

  assert.equal(await verifyPin("8642"), true);
  const upgraded = storage.getItem("mruneel_pin_hash");
  assert.ok(upgraded?.startsWith("pbkdf2-sha256$"));
  assert.equal(await verifyPin("8642"), true);
});

test("legacy non-cryptographic fallback PIN is upgraded after successful verification", async () => {
  let hash = 0;
  const salted = "9753_mruneel_salt";
  for (let i = 0; i < salted.length; i += 1) {
    hash = (hash << 5) - hash + salted.charCodeAt(i);
    hash |= 0;
  }
  storage.setItem("mruneel_pin_hash", Math.abs(hash).toString(16));

  assert.equal(await verifyPin("9753"), true);
  assert.ok(storage.getItem("mruneel_pin_hash")?.startsWith("pbkdf2-sha256$"));
});

test("first-run default PIN remains compatible and custom PINs require four digits", async () => {
  assert.equal(await verifyPin("1234"), true);
  assert.equal(await verifyPin("9999"), false);
  await assert.rejects(() => saveNewPin("123"), /four digits/i);
  await assert.rejects(() => saveNewPin("12a4"), /four digits/i);
});

test("verification fails closed when Web Crypto is unavailable", async () => {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: {} });
  assert.equal(await verifyPin("1234"), false);
  await assert.rejects(() => hashPin("1234"), /cryptography/i);
});
