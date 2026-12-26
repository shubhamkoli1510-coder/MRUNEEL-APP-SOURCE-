import test from "node:test";
import assert from "node:assert/strict";
import { jarvisCloudMemory } from "./supabaseCloudMemory";

function installSettingsStorage(value: string | null) {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => key === "mruneel_assistant_settings" ? value : null,
      setItem: () => undefined,
      removeItem: () => undefined,
    },
  });
}

test("cloud memory sync is blocked when its independent opt-in is OFF", async () => {
  installSettingsStorage(JSON.stringify({ cloudMemorySyncConsent: false }));
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("Network must not be called when consent is OFF");
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => jarvisCloudMemory.sync([]),
      /Cloud Memory Sync परवानगी OFF/,
    );
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cloud memory sync fails closed when settings cannot be read", async () => {
  installSettingsStorage(null);
  await assert.rejects(
    () => jarvisCloudMemory.sync([]),
    /Cloud Memory Sync परवानगी OFF/,
  );
});
