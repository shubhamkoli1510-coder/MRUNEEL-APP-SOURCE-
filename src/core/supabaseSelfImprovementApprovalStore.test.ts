import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseSelfImprovementApprovalStore } from "./supabaseSelfImprovementApprovalStore";

const userId = "123e4567-e89b-12d3-a456-426614174000";
const baseRecord = {
  id: "a".repeat(32),
  userId,
  phase: "dependency_bootstrap" as const,
  sourceCommitSha: "b".repeat(40),
  dependencyPlanHash: "c".repeat(64),
  executionPlanHash: "d".repeat(64),
  tokenHash: "e".repeat(64),
  expiresAt: 1_800_000_000_000,
  consumedAt: null,
  spendConsentMinorUnits: 0,
};
const config = {
  projectUrl: "https://jbixemsmpconpahgyuzb.supabase.co",
  publishableKey: "sb_publishable_example",
  accessToken: "verified-user-access-token",
};
function row(consumedAt: string | null = null) {
  return {
    id: baseRecord.id,
    user_id: userId,
    phase: baseRecord.phase,
    source_commit_sha: baseRecord.sourceCommitSha,
    dependency_plan_hash: baseRecord.dependencyPlanHash,
    execution_plan_hash: baseRecord.executionPlanHash,
    token_hash: baseRecord.tokenHash,
    expires_at: new Date(baseRecord.expiresAt).toISOString(),
    consumed_at: consumedAt,
    spend_consent_minor_units: 0,
  };
}

test("persists approval records through the verified user's RLS-scoped token", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const store = createSupabaseSelfImprovementApprovalStore(config, async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify([row()]), { status: 201 });
  });
  await store.create(baseRecord);
  assert.equal(capturedUrl, config.projectUrl + "/rest/v1/jarvis_self_improvement_approval_challenges");
  assert.equal(capturedInit?.method, "POST");
  const headers = capturedInit?.headers as Record<string, string>;
  assert.equal(headers.apikey, config.publishableKey);
  assert.equal(headers.Authorization, "Bearer " + config.accessToken);
  assert.equal(headers.Prefer, "return=representation");
  assert.equal(headers.Authorization.includes("service_role"), false);
  const payload = JSON.parse(String(capturedInit?.body));
  assert.equal(payload.user_id, userId);
  assert.equal(payload.token_hash, baseRecord.tokenHash);
  assert.equal(payload.consumed_at, null);
});

test("atomically consumes only the matching owner, hash and unexpired pending challenge", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const now = 1_700_000_000_000;
  const store = createSupabaseSelfImprovementApprovalStore(config, async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify([row(new Date(now).toISOString())]), { status: 200 });
  });
  const result = await store.consumePending({
    id: baseRecord.id, userId, tokenHash: baseRecord.tokenHash, phase: baseRecord.phase,
    sourceCommitSha: baseRecord.sourceCommitSha, dependencyPlanHash: baseRecord.dependencyPlanHash,
    executionPlanHash: baseRecord.executionPlanHash, now,
  });
  assert.equal(result?.id, baseRecord.id);
  assert.equal(result?.userId, userId);
  assert.equal(result?.consumedAt, now);
  const url = new URL(capturedUrl);
  assert.equal(url.searchParams.get("id"), "eq." + baseRecord.id);
  assert.equal(url.searchParams.get("user_id"), "eq." + userId);
  assert.equal(url.searchParams.get("token_hash"), "eq." + baseRecord.tokenHash);
  assert.equal(url.searchParams.get("phase"), "eq." + baseRecord.phase);
  assert.equal(url.searchParams.get("source_commit_sha"), "eq." + baseRecord.sourceCommitSha);
  assert.equal(url.searchParams.get("dependency_plan_hash"), "eq." + baseRecord.dependencyPlanHash);
  assert.equal(url.searchParams.get("execution_plan_hash"), "eq." + baseRecord.executionPlanHash);
  assert.equal(url.searchParams.get("consumed_at"), "is.null");
  assert.equal(url.searchParams.get("expires_at"), "gt." + new Date(now).toISOString());
  assert.equal(capturedInit?.method, "PATCH");
  assert.equal(JSON.parse(String(capturedInit?.body)).consumed_at, new Date(now).toISOString());
});

test("returns null when no pending challenge matches the atomic consume filter", async () => {
  const store = createSupabaseSelfImprovementApprovalStore(config, async () =>
    new Response("[]", { status: 200 }));
  const result = await store.consumePending({
    id: baseRecord.id, userId, tokenHash: baseRecord.tokenHash, phase: baseRecord.phase,
    sourceCommitSha: baseRecord.sourceCommitSha, dependencyPlanHash: baseRecord.dependencyPlanHash,
    executionPlanHash: baseRecord.executionPlanHash, now: 1_700_000_000_000,
  });
  assert.equal(result, null);
});

test("rejects invalid config and non-successful persistence requests", async () => {
  assert.throws(() => createSupabaseSelfImprovementApprovalStore({
    ...config, projectUrl: "http://not-secure.example",
  }), /Valid Supabase/);
  assert.throws(() => createSupabaseSelfImprovementApprovalStore({
    ...config, accessToken: "",
  }), /Valid Supabase/);
  const store = createSupabaseSelfImprovementApprovalStore(config, async () =>
    new Response("{}", { status: 401 }));
  await assert.rejects(() => store.create(baseRecord), /HTTP 401/);
});
