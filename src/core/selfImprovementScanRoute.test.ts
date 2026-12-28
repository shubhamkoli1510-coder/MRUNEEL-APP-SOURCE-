import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { createSelfImprovementScanHandler } from "./selfImprovementScanRoute";
import type { SelfImprovementAdapters } from "./selfImprovementRuntime";

const sha = "a".repeat(40);

function responseHarness() {
  const output: { status: number; body?: any } = { status: 200 };
  const res = {
    status(code: number) { output.status = code; return this; },
    json(body: unknown) { output.body = body; return this; },
  } as unknown as Response;
  return { res, output };
}
const request = {} as Request;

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
});
