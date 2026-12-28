import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { createSelfImprovementScanHistoryHandler } from "./selfImprovementScanHistoryRoute";

function harness(userId: string | undefined, authorization: string | undefined, query: Record<string, unknown> = {}) {
  const output: any = { statusCode: 200, body: undefined };
  const res: any = {
    locals: userId ? { jarvisAuthUserId: userId } : {},
    status(code: number) { output.statusCode = code; return this; },
    json(body: unknown) { output.body = body; return this; },
  };
  const req: any = {
    query,
    header(name: string) { return name.toLowerCase() === "authorization" ? authorization : undefined; },
  };
  return { req: req as Request, res: res as Response, output };
}

const row = {
  id: "run-1",
  userId: "123e4567-e89b-12d3-a456-426614174000",
  sourceCommitSha: "a".repeat(40),
  status: "proposals_ready" as const,
  findingsScanned: 4,
  proposalCount: 2,
  startedAt: 1_700_000_000_000,
  completedAt: 1_700_000_001_000,
};

test("returns only the verified user's scan history", async () => {
  const h = harness(row.userId, "Bearer user-token");
  const handler = createSelfImprovementScanHistoryHandler(
    { projectUrl: "https://project.supabase.co", publishableKey: "publishable" },
    input => {
      assert.equal(input.accessToken, "user-token");
      return { async create() {}, async list(limit) { assert.equal(limit, 20); return [row, { ...row, id: "other", userId: "other-user" }]; } };
    },
  );
  await handler(h.req, h.res);
  assert.equal(h.output.statusCode, 200);
  assert.equal(h.output.body.history.length, 1);
  assert.equal(h.output.body.history[0].id, "run-1");
});

test("rejects missing verified identity or bearer token before store access", async () => {
  for (const h of [harness(undefined, "Bearer token"), harness(row.userId, undefined)]) {
    let called = false;
    const handler = createSelfImprovementScanHistoryHandler(
      { projectUrl: "https://project.supabase.co", publishableKey: "publishable" },
      () => { called = true; return { async create() {}, async list() { return []; } }; },
    );
    await handler(h.req, h.res);
    assert.equal(h.output.statusCode, 401);
    assert.equal(called, false);
  }
});

test("bounds history page size before querying Supabase", async () => {
  const h = harness(row.userId, "Bearer token", { limit: "500" });
  let called = false;
  const handler = createSelfImprovementScanHistoryHandler(
    { projectUrl: "https://project.supabase.co", publishableKey: "publishable" },
    () => { called = true; return { async create() {}, async list() { return []; } }; },
  );
  await handler(h.req, h.res);
  assert.equal(h.output.statusCode, 400);
  assert.equal(called, false);
});

test("fails closed without leaking database errors", async () => {
  const h = harness(row.userId, "Bearer token");
  const handler = createSelfImprovementScanHistoryHandler(
    { projectUrl: "https://project.supabase.co", publishableKey: "publishable" },
    () => ({ async create() {}, async list() { throw new Error("secret backend response"); } }),
  );
  await handler(h.req, h.res);
  assert.equal(h.output.statusCode, 503);
  assert.equal(JSON.stringify(h.output.body).includes("secret backend response"), false);
});
