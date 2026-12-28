import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseSelfImprovementScanHistoryStore } from "./supabaseSelfImprovementScanHistoryStore";

const record = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  userId: "123e4567-e89b-42d3-a456-426614174000",
  sourceCommitSha: "a".repeat(40),
  status: "proposals_ready" as const,
  findingsScanned: 3,
  proposalCount: 2,
  startedAt: 1_700_000_000_000,
  completedAt: 1_700_000_005_000,
};
const config = {
  projectUrl: "https://jbixemsmpconpahgyuzb.supabase.co",
  publishableKey: "sb_publishable_test",
  accessToken: "verified-user-access-token",
};

test("writes scan history with verified user JWT and no service-role credential", async () => {
  let url = "";
  let init: RequestInit | undefined;
  const store = createSupabaseSelfImprovementScanHistoryStore(config, async (input, options) => {
    url = String(input);
    init = options;
    return new Response(null, { status: 201 });
  });
  await store.create(record);
  assert.equal(url, config.projectUrl + "/rest/v1/jarvis_self_improvement_scan_runs");
  assert.equal(init?.method, "POST");
  const headers = init?.headers as Record<string, string>;
  assert.equal(headers.apikey, config.publishableKey);
  assert.equal(headers.Authorization, "Bearer " + config.accessToken);
  assert.equal(headers.Prefer, "return=minimal");
  assert.equal(headers.Authorization.includes("service_role"), false);
  const body = JSON.parse(String(init?.body));
  assert.equal(body.user_id, record.userId);
  assert.equal(body.source_commit_sha, record.sourceCommitSha);
  assert.equal(body.status, "proposals_ready");
  assert.equal(body.findings_scanned, 3);
  assert.equal(body.proposal_count, 2);
});

test("rejects malformed history records before sending a request", async () => {
  let called = false;
  const store = createSupabaseSelfImprovementScanHistoryStore(config, async () => {
    called = true;
    return new Response(null, { status: 201 });
  });
  await assert.rejects(() => store.create({ ...record, id: "bad-id" }));
  await assert.rejects(() => store.create({ ...record, sourceCommitSha: "main" }));
  await assert.rejects(() => store.create({ ...record, status: "unknown" as any }));
  await assert.rejects(() => store.create({ ...record, startedAt: Number.MAX_VALUE }));
  await assert.rejects(() => store.create({ ...record, completedAt: record.startedAt - 1 }));
  assert.equal(called, false);
});

test("surfaces persistence failure without leaking provider response bodies", async () => {
  const store = createSupabaseSelfImprovementScanHistoryStore(config, async () =>
    new Response("sensitive provider detail", { status: 500 }));
  await assert.rejects(() => store.create(record), /HTTP 500/);
});


test("lists bounded scan history using the verified user token", async () => {
  let url = "";
  let init: RequestInit | undefined;
  const store = createSupabaseSelfImprovementScanHistoryStore(config, async (input, options) => {
    url = String(input);
    init = options;
    return Response.json([{
      id: record.id,
      user_id: record.userId,
      source_commit_sha: record.sourceCommitSha,
      status: record.status,
      findings_scanned: record.findingsScanned,
      proposal_count: record.proposalCount,
      started_at: new Date(record.startedAt).toISOString(),
      completed_at: new Date(record.completedAt).toISOString(),
    }]);
  });
  const rows = await store.list?.(15);
  assert.equal(new URL(url).searchParams.get("limit"), "15");
  assert.equal(new URL(url).searchParams.get("order"), "created_at.desc");
  assert.equal(init?.method, "GET");
  assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer " + config.accessToken);
  assert.equal(rows?.[0].userId, record.userId);
  assert.equal(rows?.[0].proposalCount, 2);
});

test("rejects invalid history page limits and malformed rows", async () => {
  let called = false;
  const store = createSupabaseSelfImprovementScanHistoryStore(config, async () => {
    called = true;
    return Response.json([{ id: "bad" }]);
  });
  await assert.rejects(() => store.list?.(0));
  await assert.rejects(() => store.list?.(51));
  assert.equal(called, false);
  await assert.rejects(() => store.list?.(20));
});
