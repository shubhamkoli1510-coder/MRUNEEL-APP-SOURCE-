import test from "node:test";
import assert from "node:assert/strict";
import { authenticateBiometric, saveNewPin, verifyPin } from "./security";

function installMemoryStorage() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
    },
  });
  return values;
}

test("biometric fallback never reports simulated success", async () => {
  const result = await authenticateBiometric();
  assert.equal(result.success, false);
  assert.match(result.message, /not implemented|use your PIN/i);
});

test("PIN verification rejects the old shared default PIN when no custom PIN exists", async () => {
  installMemoryStorage();
  assert.equal(await verifyPin("1234"), false);
});

test("PIN verification accepts only the explicitly configured personal PIN", async () => {
  installMemoryStorage();
  await saveNewPin("8264");
  assert.equal(await verifyPin("8264"), true);
  assert.equal(await verifyPin("1234"), false);
  assert.equal(await verifyPin("0000"), false);
});
