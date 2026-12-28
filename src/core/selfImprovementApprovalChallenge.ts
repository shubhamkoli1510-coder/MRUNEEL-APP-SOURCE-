import { createHash, randomBytes } from "node:crypto";

export type SelfImprovementApprovalPhase = "dependency_bootstrap" | "test_execution";

export interface SelfImprovementApprovalRecord {
  id: string;
  userId: string;
  phase: SelfImprovementApprovalPhase;
  sourceCommitSha: string;
  dependencyPlanHash: string;
  executionPlanHash: string;
  tokenHash: string;
  expiresAt: number;
  consumedAt: number | null;
  spendConsentMinorUnits: number;
}

export interface SelfImprovementApprovalStore {
  create(record: SelfImprovementApprovalRecord): Promise<void>;
  /** Must atomically match pending state + owner + token + exact approved plan, then consume once. */
  consumePending(input: {
    id: string;
    userId: string;
    tokenHash: string;
    phase: SelfImprovementApprovalPhase;
    sourceCommitSha: string;
    dependencyPlanHash: string;
    executionPlanHash: string;
    now: number;
  }): Promise<SelfImprovementApprovalRecord | null>;
}

export interface CreateSelfImprovementApprovalInput {
  userId: string;
  phase: SelfImprovementApprovalPhase;
  sourceCommitSha: string;
  dependencyPlanHash: string;
  executionPlanHash: string;
  spendConsentMinorUnits: number;
  ttlSeconds?: number;
}

const HASH = /^[a-f0-9]{64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COMMIT = /^[a-f0-9]{40}$/i;
const MIN_TTL_SECONDS = 30;
const MAX_TTL_SECONDS = 10 * 60;

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Issues a single-phase, short-lived approval challenge. The raw bearer token
 * is returned once; only its SHA-256 digest is persisted by the store.
 * The store's consumePending implementation MUST be a single atomic DB operation.
 */
export async function createSelfImprovementApproval(
  input: CreateSelfImprovementApprovalInput,
  store: SelfImprovementApprovalStore,
  now = Date.now(),
): Promise<{ id: string; token: string; expiresAt: number }> {
  if (!UUID.test(input.userId)) throw new Error("A verified user UUID is required.");
  if (!COMMIT.test(input.sourceCommitSha)) throw new Error("An immutable source commit SHA is required.");
  if (!HASH.test(input.dependencyPlanHash) || !HASH.test(input.executionPlanHash)) {
    throw new Error("Both exact plan hashes are required.");
  }
  if (input.phase !== "dependency_bootstrap" && input.phase !== "test_execution") {
    throw new Error("Unknown approval phase.");
  }
  if (!Number.isSafeInteger(input.spendConsentMinorUnits) || input.spendConsentMinorUnits < 0) {
    throw new Error("An explicit non-negative spend consent amount is required.");
  }
  const ttl = input.ttlSeconds ?? 300;
  if (!Number.isInteger(ttl) || ttl < MIN_TTL_SECONDS || ttl > MAX_TTL_SECONDS) {
    throw new Error("Approval expiry must be between 30 and 600 seconds.");
  }

  const id = randomBytes(16).toString("hex");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = now + ttl * 1000;
  await store.create({
    id,
    userId: input.userId,
    phase: input.phase,
    sourceCommitSha: input.sourceCommitSha.toLowerCase(),
    dependencyPlanHash: input.dependencyPlanHash.toLowerCase(),
    executionPlanHash: input.executionPlanHash.toLowerCase(),
    tokenHash: sha256(token),
    expiresAt,
    consumedAt: null,
    spendConsentMinorUnits: input.spendConsentMinorUnits,
  });
  return { id, token, expiresAt };
}

/** Atomically consumes an approval; invalid, expired, cross-user and replayed tokens fail closed. */
export async function consumeSelfImprovementApproval(
  input: { id: string; userId: string; token: string; phase: SelfImprovementApprovalPhase; sourceCommitSha: string; dependencyPlanHash: string; executionPlanHash: string },
  store: SelfImprovementApprovalStore,
  now = Date.now(),
): Promise<SelfImprovementApprovalRecord> {
  if (!/^[a-f0-9]{32}$/i.test(input.id) || !UUID.test(input.userId) ||
      typeof input.token !== "string" || input.token.length < 40 || input.token.length > 128 ||
      (input.phase !== "dependency_bootstrap" && input.phase !== "test_execution") ||
      !COMMIT.test(input.sourceCommitSha) ||
      !HASH.test(input.dependencyPlanHash) || !HASH.test(input.executionPlanHash)) {
    throw new Error("Invalid approval challenge.");
  }
  const record = await store.consumePending({
    id: input.id,
    userId: input.userId,
    tokenHash: sha256(input.token),
    phase: input.phase,
    sourceCommitSha: input.sourceCommitSha.toLowerCase(),
    dependencyPlanHash: input.dependencyPlanHash.toLowerCase(),
    executionPlanHash: input.executionPlanHash.toLowerCase(),
    now,
  });
  if (!record) throw new Error("Approval is invalid, expired, already used, or belongs to another user.");
  return record;
}
