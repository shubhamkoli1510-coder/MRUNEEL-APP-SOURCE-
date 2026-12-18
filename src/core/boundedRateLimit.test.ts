import test from "node:test";
import assert from "node:assert/strict";
import { consumeRateLimitWindow } from "./boundedRateLimit";

test("allows requests up to the configured sliding-window limit", () => {
  const store = new Map<string, number[]>();
  assert.equal(consumeRateLimitWindow(store, "client", 1000, 60_000, 2).allowed, true);
  assert.equal(consumeRateLimitWindow(store, "client", 2000, 60_000, 2).allowed, true);
  assert.equal(consumeRateLimitWindow(store, "client", 3000, 60_000, 2).allowed, false);
  assert.deepEqual(store.get("client"), [1000, 2000]);
});

test("expires old timestamps before counting a request", () => {
  const store = new Map<string, number[]>([["client", [1_000, 2_000]]]);
  const result = consumeRateLimitWindow(store, "client", 62_001, 60_000, 2);
  assert.equal(result.allowed, true);
  assert.deepEqual(store.get("client"), [2_000, 62_001]);
});

test("prunes expired keys when capacity is reached", () => {
  const store = new Map<string, number[]>([
    ["expired-a", [1]],
    ["expired-b", [2]],
  ]);
  const result = consumeRateLimitWindow(store, "new-client", 100_000, 1000, 2, 2);
  assert.equal(result.allowed, true);
  assert.equal(store.has("expired-a"), false);
  assert.equal(store.has("expired-b"), false);
  assert.deepEqual(store.get("new-client"), [100_000]);
  assert.equal(store.size, 1);
});

test("fails closed for new keys when the bounded store is full of active keys", () => {
  const store = new Map<string, number[]>([
    ["active-a", [99_500]],
    ["active-b", [99_600]],
  ]);
  const result = consumeRateLimitWindow(store, "new-client", 100_000, 1000, 2, 2);
  assert.equal(result.allowed, false);
  assert.equal(store.size, 2);
  assert.equal(store.has("new-client"), false);
});

test("rejects invalid limits and timestamps without mutating the store", () => {
  const store = new Map<string, number[]>();
  assert.equal(consumeRateLimitWindow(store, "client", 1000, 0, 2).allowed, false);
  assert.equal(consumeRateLimitWindow(store, "client", 1000, 1000, 0).allowed, false);
  assert.equal(consumeRateLimitWindow(store, "", 1000, 1000, 2).allowed, false);
  assert.equal(store.size, 0);
});
