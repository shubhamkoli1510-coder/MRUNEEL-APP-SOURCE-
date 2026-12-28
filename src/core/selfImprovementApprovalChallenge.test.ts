import test from "node:test";
import assert from "node:assert/strict";
import {
  consumeSelfImprovementApproval,
  createSelfImprovementApproval,
  type SelfImprovementApprovalRecord,
  type SelfImprovementApprovalStore,
} from "./selfImprovementApprovalChallenge";

const userId = "123e4567-e89b-12d3-a456-426614174000";
const sourceCommitSha = "a".repeat(40);
const dependencyPlanHash = "b".repeat(64);
const executionPlanHash = "c".repeat(64);

class MemoryAtomicStore implements SelfImprovementApprovalStore {
  records = new Map<string, SelfImprovementApprovalRecord>();
  private consumeQueue: Promise<void> = Promise.resolve();
  async create(record: SelfImprovementApprovalRecord) {
    this.records.set(record.id, record);
  }
  async consumePending(input: { id: string; userId: string; tokenHash: string; phase: "dependency_bootstrap" | "test_execution"; sourceCommitSha: string; dependencyPlanHash: string; executionPlanHash: string; now: number }) {
    // Model the database's atomic compare-and-consume operation under concurrent callers.
    const previous = this.consumeQueue;
    let release!: () => void;
    this.consumeQueue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      const record = this.records.get(input.id);
      if (!record || record.userId !== input.userId || record.tokenHash !== input.tokenHash || record.phase !== input.phase ||
          record.sourceCommitSha !== input.sourceCommitSha ||
          record.dependencyPlanHash !== input.dependencyPlanHash ||
          record.executionPlanHash !== input.executionPlanHash || record.expiresAt <= input.now || record.consumedAt !== null) return null;
      const consumed = { ...record, consumedAt: input.now };
      this.records.set(input.id, consumed);
      return consumed;
    } finally {
      release();
    }
  }
}

const valid = {
  userId, phase: "dependency_bootstrap" as const, sourceCommitSha,
  dependencyPlanHash, executionPlanHash, spendConsentMinorUnits: 0,
};

test("issues a short-lived challenge bound to user, phase, source, both plans and spend consent", async () => {
  const store = new MemoryAtomicStore();
  const challenge = await createSelfImprovementApproval(valid, store, 1000);
  const saved = store.records.get(challenge.id)!;
  assert.equal(saved.userId, userId);
  assert.equal(saved.phase, "dependency_bootstrap");
  assert.equal(saved.sourceCommitSha, sourceCommitSha);
  assert.equal(saved.dependencyPlanHash, dependencyPlanHash);
  assert.equal(saved.executionPlanHash, executionPlanHash);
  assert.equal(saved.spendConsentMinorUnits, 0);
  assert.equal(saved.expiresAt, challenge.expiresAt);
  assert.notEqual(saved.tokenHash, challenge.token);
  assert.equal(await consumeSelfImprovementApproval({ ...challenge, userId, ...valid }, store, 2000).then(x => x.consumedAt), 2000);
});

test("rejects invalid inputs and excessive or too-short expiry", async () => {
  const store = new MemoryAtomicStore();
  await assert.rejects(() => createSelfImprovementApproval({ ...valid, userId: "not-user" }, store));
  await assert.rejects(() => createSelfImprovementApproval({ ...valid, dependencyPlanHash: "bad" }, store));
  await assert.rejects(() => createSelfImprovementApproval({ ...valid, spendConsentMinorUnits: -1 }, store));
  await assert.rejects(() => createSelfImprovementApproval({ ...valid, ttlSeconds: 11 }, store));
  await assert.rejects(() => createSelfImprovementApproval({ ...valid, ttlSeconds: 601 }, store));
});

test("rejects cross-user, altered-token, expired and replayed challenges", async () => {
  const store = new MemoryAtomicStore();
  const challenge = await createSelfImprovementApproval(valid, store, 1000);
  await assert.rejects(() => consumeSelfImprovementApproval({ ...challenge, ...valid, userId: "223e4567-e89b-12d3-a456-426614174000" }, store, 2000));
  await assert.rejects(() => consumeSelfImprovementApproval({ ...challenge, ...valid, userId, token: challenge.token + "x" }, store, 2000));
  await assert.rejects(() => consumeSelfImprovementApproval({ ...challenge, ...valid, userId, token: "short" }, store, 2000));
  await assert.rejects(() => consumeSelfImprovementApproval({ ...challenge, ...valid, userId }, store, challenge.expiresAt));
  const next = await createSelfImprovementApproval(valid, store, 1000);
  await consumeSelfImprovementApproval({ ...next, ...valid, userId }, store, 2000);
  await assert.rejects(() => consumeSelfImprovementApproval({ ...next, ...valid, userId }, store, 2001));
});

test("concurrent consumers can spend a challenge only once", async () => {
  const store = new MemoryAtomicStore();
  const challenge = await createSelfImprovementApproval(valid, store, 1000);
  const attempts = await Promise.allSettled([
    consumeSelfImprovementApproval({ ...challenge, ...valid, userId }, store, 2000),
    consumeSelfImprovementApproval({ ...challenge, ...valid, userId }, store, 2000),
  ]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(attempts.filter(result => result.status === "rejected").length, 1);
  assert.equal(store.records.get(challenge.id)?.consumedAt, 2000);
});


test("a mismatched source or plan cannot consume a valid approval token", async () => {
  const store = new MemoryAtomicStore();
  const challenge = await createSelfImprovementApproval(valid, store, 1000);
  await assert.rejects(() => consumeSelfImprovementApproval({
    ...challenge, ...valid, userId, executionPlanHash: "d".repeat(64),
  }, store, 2000));
  assert.equal(store.records.get(challenge.id)?.consumedAt, null);
  const accepted = await consumeSelfImprovementApproval({
    ...challenge, ...valid, userId,
  }, store, 2001);
  assert.equal(accepted.consumedAt, 2001);
});


test("rejects malformed phase, source SHA and plan hashes before store access", async () => {
  const store = new MemoryAtomicStore();
  const challenge = await createSelfImprovementApproval(valid, store, 1000);
  await assert.rejects(() => consumeSelfImprovementApproval({
    ...challenge, ...valid, userId, phase: "unknown" as any,
  }, store, 2000));
  await assert.rejects(() => consumeSelfImprovementApproval({
    ...challenge, ...valid, userId, sourceCommitSha: "main",
  }, store, 2000));
  await assert.rejects(() => consumeSelfImprovementApproval({
    ...challenge, ...valid, userId, dependencyPlanHash: "bad",
  }, store, 2000));
  assert.equal(store.records.get(challenge.id)?.consumedAt, null);
});
