import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { createSelfImprovementApprovalHandlers } from "./selfImprovementApprovalRoutes";
import type { SelfImprovementApprovalRecord, SelfImprovementApprovalStore } from "./selfImprovementApprovalChallenge";

const userId = "123e4567-e89b-12d3-a456-426614174000";
const sourceCommitSha = "a".repeat(40);
const dependencyPlanHash = "b".repeat(64);
const executionPlanHash = "c".repeat(64);
const token = "x".repeat(48);

function harness(body: unknown, authorization = "Bearer verified-access-token") {
  const output: { status: number; body?: any } = { status: 200 };
  const req = {
    body,
    header: (name: string) => name.toLowerCase() === "authorization" ? authorization : undefined,
  } as unknown as Request;
  const res = {
    locals: { jarvisAuthUserId: userId },
    status(code: number) { output.status = code; return this; },
    json(value: unknown) { output.body = value; return this; },
  } as unknown as Response;
  return { req, res, output };
}

function storeHarness() {
  const records = new Map<string, SelfImprovementApprovalRecord>();
  let created: SelfImprovementApprovalRecord | undefined;
  const store: SelfImprovementApprovalStore = {
    async create(record) { created = record; records.set(record.id, { ...record }); },
    async consumePending(input) {
      const record = records.get(input.id);
      if (!record || record.userId !== input.userId || record.tokenHash !== input.tokenHash ||
          record.phase !== input.phase || record.sourceCommitSha !== input.sourceCommitSha ||
          record.dependencyPlanHash !== input.dependencyPlanHash || record.executionPlanHash !== input.executionPlanHash ||
          record.consumedAt !== null || record.expiresAt <= input.now) return null;
      const consumed = { ...record, consumedAt: input.now };
      records.set(input.id, consumed);
      return consumed;
    },
  };
  return { store, records, get created() { return created; } };
}

const config = { projectUrl: "https://project.supabase.co", publishableKey: "sb_publishable_test", configured: true };

test("creates a short-lived approval challenge using only verified user identity and bearer token", async () => {
  const h = storeHarness();
  let storeInput: any;
  const handlers = createSelfImprovementApprovalHandlers(config, {
    now: () => 1_700_000_000_000,
    createStore(input) { storeInput = input; return h.store; },
  });
  const call = harness({ phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash, spendConsentMinorUnits: 0 });
  await handlers.create(call.req, call.res);
  assert.equal(call.output.status, 201);
  assert.equal(storeInput.accessToken, "verified-access-token");
  assert.equal(h.created?.userId, userId);
  assert.equal(h.created?.spendConsentMinorUnits, 0);
  assert.equal(call.output.body.executionEnabled, false);
  assert.equal(typeof call.output.body.token, "string");
});

test("refuses nonzero sandbox spend because billing approval is not integrated", async () => {
  const h = storeHarness();
  const handlers = createSelfImprovementApprovalHandlers(config, { createStore: () => h.store });
  const call = harness({ phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash, spendConsentMinorUnits: 1 });
  await handlers.create(call.req, call.res);
  assert.equal(call.output.status, 400);
  assert.equal(h.created, undefined);
});

test("consumes only a challenge matching the exact approved source and plan hashes", async () => {
  const h = storeHarness();
  const handlers = createSelfImprovementApprovalHandlers(config, {
    now: () => 1_700_000_000_000,
    createStore: () => h.store,
  });
  const created = harness({ phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash, spendConsentMinorUnits: 0 });
  await handlers.create(created.req, created.res);
  const consumed = harness({
    id: created.output.body.id, token: created.output.body.token,
    phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash,
  });
  await handlers.consume(consumed.req, consumed.res);
  assert.equal(consumed.output.status, 200);
  assert.equal(consumed.output.body.approved, true);
  assert.equal(consumed.output.body.executionEnabled, false);
  assert.equal(consumed.output.body.sandboxCreated, false);
});

test("mismatched plan does not burn the one-time token; exact plan can consume it once", async () => {
  const h = storeHarness();
  const handlers = createSelfImprovementApprovalHandlers(config, {
    now: () => 1_700_000_000_000,
    createStore: () => h.store,
  });
  const created = harness({ phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash, spendConsentMinorUnits: 0 });
  await handlers.create(created.req, created.res);
  const mismatch = harness({
    id: created.output.body.id, token: created.output.body.token,
    phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash: "d".repeat(64),
  });
  await handlers.consume(mismatch.req, mismatch.res);
  assert.equal(mismatch.output.status, 401);
  const replay = harness({
    id: created.output.body.id, token: created.output.body.token,
    phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash,
  });
  await handlers.consume(replay.req, replay.res);
  assert.equal(replay.output.status, 200);
  assert.equal(replay.output.body.approved, true);
});

test("fails closed without verified user context or valid bearer token", async () => {
  const h = storeHarness();
  const handlers = createSelfImprovementApprovalHandlers(config, { createStore: () => h.store });
  const missingBearer = harness({ spendConsentMinorUnits: 0 }, "");
  await handlers.create(missingBearer.req, missingBearer.res);
  assert.equal(missingBearer.output.status, 503);
  const noUser = harness({ spendConsentMinorUnits: 0 });
  (noUser.res as any).locals.jarvisAuthUserId = undefined;
  await handlers.create(noUser.req, noUser.res);
  assert.equal(noUser.output.status, 503);
});

test("rejects malformed approval data before persistence", async () => {
  const h = storeHarness();
  const handlers = createSelfImprovementApprovalHandlers(config, { createStore: () => h.store });
  const call = harness({ phase: "unknown", sourceCommitSha: "main", dependencyPlanHash: "bad", executionPlanHash: "bad", spendConsentMinorUnits: 0 });
  await handlers.create(call.req, call.res);
  assert.equal(call.output.status, 400);
  assert.equal(h.created, undefined);
});


test("ignores caller-supplied user identifiers and binds the challenge to verified auth context", async () => {
  const h = storeHarness();
  const handlers = createSelfImprovementApprovalHandlers(config, {
    now: () => 1_700_000_000_000,
    createStore: () => h.store,
  });
  const call = harness({
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    phase: "dependency_bootstrap",
    sourceCommitSha,
    dependencyPlanHash,
    executionPlanHash,
    spendConsentMinorUnits: 0,
  });
  await handlers.create(call.req, call.res);
  assert.equal(call.output.status, 201);
  assert.equal(h.created?.userId, userId);
  assert.notEqual(h.created?.userId, call.req.body.userId);
});

test("does not create a Supabase store when approval persistence is unconfigured", async () => {
  let storeCreated = false;
  const handlers = createSelfImprovementApprovalHandlers(
    { ...config, configured: false },
    { createStore: () => { storeCreated = true; return storeHarness().store; } },
  );
  const call = harness({
    phase: "test_execution",
    sourceCommitSha,
    dependencyPlanHash,
    executionPlanHash,
    spendConsentMinorUnits: 0,
  });
  await handlers.create(call.req, call.res);
  assert.equal(call.output.status, 503);
  assert.equal(call.output.body.executionEnabled, false);
  assert.equal(storeCreated, false);
});


test("rejects expired approval challenges and does not authorize execution", async () => {
  const h = storeHarness();
  let now = 1_700_000_000_000;
  const handlers = createSelfImprovementApprovalHandlers(config, {
    now: () => now,
    createStore: () => h.store,
  });
  const created = harness({
    phase: "test_execution", sourceCommitSha, dependencyPlanHash,
    executionPlanHash, spendConsentMinorUnits: 0, ttlSeconds: 30,
  });
  await handlers.create(created.req, created.res);
  assert.equal(created.output.status, 201);
  now += 30_001;
  const expired = harness({
    id: created.output.body.id, token: created.output.body.token,
    phase: "test_execution", sourceCommitSha, dependencyPlanHash, executionPlanHash,
  });
  await handlers.consume(expired.req, expired.res);
  assert.equal(expired.output.status, 401);
  assert.equal(expired.output.body.executionEnabled, false);
});

test("rejects approval challenges with expiry outside the bounded window", async () => {
  const h = storeHarness();
  const handlers = createSelfImprovementApprovalHandlers(config, {
    createStore: () => h.store,
  });
  const call = harness({
    phase: "test_execution", sourceCommitSha, dependencyPlanHash,
    executionPlanHash, spendConsentMinorUnits: 0, ttlSeconds: 86_400,
  });
  await handlers.create(call.req, call.res);
  assert.equal(call.output.status, 400);
  assert.equal(h.created, undefined);
});
