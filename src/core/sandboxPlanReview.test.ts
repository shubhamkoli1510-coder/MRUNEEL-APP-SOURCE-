import test from "node:test";
import assert from "node:assert/strict";
import {
  createSandboxPlanReview,
  createSandboxReviewRateLimiter,
  verifySandboxReviewBearer,
} from "./sandboxPlanReview";

const validPayload = {
  task: "Run the approved tests",
  commands: ["npm run test:sandbox-policy"],
  files: [{ path: "src/core/example.ts", content: "export const ok = true;" }],
  timeoutSeconds: 60,
  networkPolicy: "deny-all",
};

test("review returns a hash and summary without file contents or execution", () => {
  const result = createSandboxPlanReview(validPayload);
  assert.equal(result.valid, true);
  assert.equal(result.approved, false);
  assert.match(result.planHash ?? "", /^[a-f0-9]{64}$/);
  assert.deepEqual(result.files, [{ path: "src/core/example.ts", characters: 23 }]);
  assert.equal("content" in (result.files?.[0] ?? {}), false);
  assert.equal(result.executionEnabled, false);
  assert.equal(result.sandboxCreated, false);
  assert.equal(result.commandsExecuted, false);
});

test("approval is accepted only for the exact reviewed content hash", () => {
  const first = createSandboxPlanReview(validPayload);
  const approved = createSandboxPlanReview({ ...validPayload, approvedPlanHash: first.planHash });
  const changed = createSandboxPlanReview({
    ...validPayload,
    files: [{ path: "src/core/example.ts", content: "export const ok = false;" }],
    approvedPlanHash: first.planHash,
  });
  assert.equal(approved.approved, true);
  assert.equal(approved.executionEnabled, false);
  assert.equal(changed.approved, false);
});

test("rejects oversized file lists and aggregate content", () => {
  assert.throws(() => createSandboxPlanReview({ ...validPayload, files: Array(41).fill(validPayload.files[0]) }));
  assert.throws(() => createSandboxPlanReview({
    ...validPayload,
    files: [
      { path: "src/core/a.ts", content: "a".repeat(20_000) },
      { path: "src/core/b.ts", content: "b".repeat(20_000) },
      { path: "src/core/c.ts", content: "c".repeat(10_001) },
    ],
  }));
});

test("rejects missing or malformed bearer tokens and compares valid token", () => {
  assert.equal(verifySandboxReviewBearer("Bearer secret", "secret"), true);
  assert.equal(verifySandboxReviewBearer("Bearer wrong", "secret"), false);
  assert.equal(verifySandboxReviewBearer("secret", "secret"), false);
  assert.equal(verifySandboxReviewBearer("Bearer secret", undefined), false);
});

test("rate limiter counts rejected attempts and permits again after the window", () => {
  const limiter = createSandboxReviewRateLimiter({ maxRequests: 2, windowMs: 1000, maxBuckets: 2 });
  assert.equal(limiter.allow("device", 1000), true);
  assert.equal(limiter.allow("device", 1100), true);
  assert.equal(limiter.allow("device", 1200), false);
  assert.equal(limiter.allow("device", 2100), true);
});


test('rate limiter enforces a hard cap on active attacker-controlled buckets', () => {
  const limiter = createSandboxReviewRateLimiter({ maxRequests: 2, windowMs: 1_000, maxBuckets: 2 });
  assert.equal(limiter.allow('ip-a', 100), true);
  assert.equal(limiter.allow('ip-b', 100), true);
  assert.equal(limiter.allow('ip-c', 100), false);
  assert.equal(limiter.allow('ip-a', 200), true);
  assert.equal(limiter.allow('ip-c', 1_200), true);
});
