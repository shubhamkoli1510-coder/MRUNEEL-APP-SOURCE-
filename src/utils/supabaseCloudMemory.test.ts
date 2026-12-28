import test from "node:test";
import assert from "node:assert/strict";
import { jarvisCloudMemory } from "./supabaseCloudMemory";

function installStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    },
  });
}

const activeSession = {
  access_token: "test-access-token",
  refresh_token: "test-refresh-token",
  expires_at: Date.now() + 60 * 60 * 1000,
  user: { id: "user-test-123", email: "jarvis-test@example.invalid" },
};

test("cloud memory sync is blocked when its independent opt-in is OFF", async () => {
  installStorage({ mruneel_assistant_settings: JSON.stringify({ cloudMemorySyncConsent: false }) });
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
  installStorage();
  await assert.rejects(
    () => jarvisCloudMemory.sync([]),
    /Cloud Memory Sync परवानगी OFF/,
  );
});

test("cloud sync uploads only opted-in safe preference/routine memories and deduplicates", async () => {
  installStorage({
    mruneel_assistant_settings: JSON.stringify({ cloudMemorySyncConsent: true }),
    jarvis_supabase_session_v1: JSON.stringify(activeSession),
  });
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init });
    if (init?.method === "POST") return new Response(null, { status: 201 });
    return new Response(JSON.stringify([
      { memory_text: "language: Marathi", category: "preference" },
    ]), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    const result = await jarvisCloudMemory.sync([
      { id: "1", key: "language", value: "Marathi", category: "preference", lastUpdated: 1 },
      { id: "2", key: "daily routine", value: "Morning walk", category: "routine", lastUpdated: 2 },
      { id: "3", key: "health routine", value: "medicine reminder", category: "routine", lastUpdated: 3 },
      { id: "4", key: "family detail", value: "private", category: "personal", lastUpdated: 4 },
    ]);
    assert.deepEqual(result, { uploaded: 1, skipped: 3 });
    assert.equal(requests.length, 2);
    assert.match(requests[0].url, /select=memory_text,category/);
    assert.equal(requests[1].init?.method, "POST");
    const uploaded = JSON.parse(String(requests[1].init?.body));
    assert.deepEqual(uploaded, [
      { memory_text: "daily routine: Morning walk", category: "routine", user_id: "user-test-123" },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cloud sync does not silently upload when no authenticated session exists", async () => {
  installStorage({ mruneel_assistant_settings: JSON.stringify({ cloudMemorySyncConsent: true }) });
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("No request should be sent without a session");
  }) as typeof fetch;
  try {
    await assert.rejects(() => jarvisCloudMemory.sync([]), /Sign in to JARVIS Cloud Memory first/);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
