import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { createSelfImprovementScanHandler } from "./selfImprovementScanRoute";
import type { SelfImprovementAdapters } from "./selfImprovementRuntime";

const sha = "a".repeat(40);

function responseHarness() {
  const output: { status: number; body?: any } = { status: 200 };
  const res = {
    locals: { jarvisAuthUserId: "123e4567-e89b-12d3-a456-426614174000" },
    status(code: number) { output.status = code; return this; },
    json(body: unknown) { output.body = body; return this; },
  } as unknown as Response;
  return { res, output };
}
const request = { header: (name: string) => name.toLowerCase() === "authorization" ? "Bearer verified-user-token" : undefined } as unknown as Request;

function adapters(): SelfImprovementAdapters {
  return {
    diagnostics: { async collect() { return []; } },
    sources: { async read(paths) { return { ref: sha, files: paths.map(path => ({ path, content: "source" })) }; } },
    proposer: { async propose() { return { summary: "", filesToChange: [], risks: [], testsToRun: [], unifiedDiff: "" }; } },
    validator: { async validate() { throw new Error("Sandbox validation intentionally disabled."); } },
  };
}

test("runs a pinned read-only scan and reports that no code or sandbox was changed", async () => {
  let resolved = "";
  const handler = createSelfImprovementScanHandler(
    { githubToken: "github-token", generateText: async () => '{"findings":[]}' },
    {
      resolveRef: async (repository, ref) => { resolved = repository + "@" + ref; return sha; },
      createAdapters: () => adapters(),
    },
  );
  const h = responseHarness();
  await handler(request, h.res);
  assert.equal(resolved, "shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-@feature/jarvis-self-improvement-autonomous-v1");
  assert.equal(h.output.status, 200);
  assert.equal(h.output.body.available, true);
  assert.equal(h.output.body.source.commitSha, sha);
  assert.equal(h.output.body.report.status, "healthy");
  assert.equal(h.output.body.readOnly, true);
  assert.equal(h.output.body.executionEnabled, false);
  assert.equal(h.output.body.filesModified, false);
  assert.equal(h.output.body.sandboxCreated, false);
});

test("rejects missing or malformed bearer tokens before resolving source", async () => {
  for (const authorization of [undefined, "Bearer ", "Basic token", "Bearer token with-spaces"]) {
    const h = responseHarness();
    let resolved = false;
    const invalidRequest = {
      header(name: string) { return name.toLowerCase() === "authorization" ? authorization : undefined; },
    } as unknown as Request;
    const handler = createSelfImprovementScanHandler(
      { githubToken: "github-token", generateText: async () => '{"findings":[]}' },
      {
        resolveRef: async () => { resolved = true; return sha; },
        createAdapters: () => adapters(),
      },
    );
    await handler(invalidRequest, h.res);
    assert.equal(h.output.status, 401);
    assert.equal(resolved, false);
  }
});

test("rejects an absent verified account identity before resolving source", async () => {
  const h = responseHarness();
  (h.res as any).locals = {};
  let resolved = false;
  const handler = createSelfImprovementScanHandler(
    { githubToken: "github-token", generateText: async () => '{"findings":[]}' },
    {
      resolveRef: async () => { resolved = true; return sha; },
      createAdapters: () => adapters(),
    },
  );
  await handler(request, h.res);
  assert.equal(h.output.status, 401);
  assert.equal(resolved, false);
});

test("fails closed when GitHub source access is not configured", async () => {
  const handler = createSelfImprovementScanHandler(
    { githubToken: "", generateText: async () => '{"findings":[]}' },
    { resolveRef: async () => sha, createAdapters: () => adapters() },
  );
  const h = responseHarness();
  await handler(request, h.res);
  assert.equal(h.output.status, 503);
  assert.equal(h.output.body.executionEnabled, false);
});

test("returns an unavailable response if source resolution or diagnostics fails", async () => {
  const handler = createSelfImprovementScanHandler(
    { githubToken: "github-token", generateText: async () => '{"findings":[]}' },
    { resolveRef: async () => { throw new Error("GitHub unavailable."); }, createAdapters: () => adapters() },
  );
  const h = responseHarness();
  await handler(request, h.res);
  assert.equal(h.output.status, 502);
  assert.equal(h.output.body.available, false);
  assert.equal(h.output.body.sandboxCreated, false);
  assert.equal(JSON.stringify(h.output.body).includes("GitHub unavailable"), false);
});


test("rejects an overlapping scan without resolving source or starting a second adapter set", async () => {
  let signalStarted!: () => void;
  let releaseSource!: (value: string) => void;
  const started = new Promise<void>(resolve => { signalStarted = resolve; });
  const delayedSource = new Promise<string>(resolve => { releaseSource = resolve; });
  let sourceResolutions = 0;
  let adapterCreations = 0;
  const handler = createSelfImprovementScanHandler(
    { githubToken: "github-token", generateText: async () => '{"findings":[]}' },
    {
      resolveRef: async () => {
        sourceResolutions += 1;
        signalStarted();
        return delayedSource;
      },
      createAdapters: () => {
        adapterCreations += 1;
        return adapters();
      },
    },
  );

  const first = responseHarness();
  const firstRun = handler(request, first.res);
  await started;

  const second = responseHarness();
  await handler(request, second.res);
  assert.equal(second.output.status, 409);
  assert.equal(second.output.body.executionEnabled, false);
  assert.equal(sourceResolutions, 1);
  assert.equal(adapterCreations, 0);

  releaseSource(sha);
  await firstRun;
  assert.equal(first.output.status, 200);
  assert.equal(sourceResolutions, 1);
  assert.equal(adapterCreations, 1);
});


test("releases the scan lock after a source-resolution failure", async () => {
  let attempts = 0;
  const handler = createSelfImprovementScanHandler(
    { githubToken: "github-token", generateText: async () => '{"findings":[]}' },
    {
      resolveRef: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("Temporary GitHub failure.");
        return sha;
      },
      createAdapters: () => adapters(),
    },
  );

  const failed = responseHarness();
  await handler(request, failed.res);
  assert.equal(failed.output.status, 502);

  const recovered = responseHarness();
  await handler(request, recovered.res);
  assert.equal(recovered.output.status, 200);
  assert.equal(recovered.output.body.available, true);
  assert.equal(attempts, 2);
});


test("persists a completed scan against the verified account and user bearer token", async () => {
  const saved: any[] = [];
  const h = responseHarness();
  (h.res as any).locals = { jarvisAuthUserId: "123e4567-e89b-12d3-a456-426614174000" };
  const authenticatedRequest = {
    header(name: string) { return name.toLowerCase() === "authorization" ? "Bearer verified-user-token" : undefined; },
  } as unknown as Request;
  const handler = createSelfImprovementScanHandler(
    {
      githubToken: "github-token",
      projectUrl: "https://project.supabase.co",
      publishableKey: "sb_publishable_test",
      generateText: async () => '{"findings":[]}',
    },
    {
      resolveRef: async () => sha,
      createAdapters: () => adapters(),
      now: (() => { let value = 1_700_000_000_000; return () => value += 1000; })(),
      createHistoryStore: (input) => {
        assert.equal(input.projectUrl, "https://project.supabase.co");
        assert.equal(input.publishableKey, "sb_publishable_test");
        assert.equal(input.accessToken, "verified-user-token");
        return { async create(record) { saved.push(record); } };
      },
    },
  );
  await handler(authenticatedRequest, h.res);
  assert.equal(h.output.status, 200);
  assert.equal(h.output.body.historyPersisted, true);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].userId, "123e4567-e89b-12d3-a456-426614174000");
  assert.equal(saved[0].sourceCommitSha, sha);
  assert.equal(saved[0].status, "healthy");
  assert.equal(saved[0].proposalCount, 0);
});

test("refuses durable scan when verified user context or bearer token is missing", async () => {
  const h = responseHarness();
  (h.res as any).locals = {};
  let resolved = false;
  const handler = createSelfImprovementScanHandler(
    {
      githubToken: "github-token",
      projectUrl: "https://project.supabase.co",
      publishableKey: "sb_publishable_test",
      generateText: async () => '{"findings":[]}',
    },
    {
      resolveRef: async () => { resolved = true; return sha; },
      createAdapters: () => adapters(),
      createHistoryStore: () => ({ async create() {} }),
    },
  );
  await handler(request, h.res);
  assert.equal(h.output.status, 401);
  assert.equal(resolved, false);
});
