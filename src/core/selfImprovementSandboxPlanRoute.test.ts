import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { createSelfImprovementSandboxPlanHandler } from "./selfImprovementSandboxPlanRoute";

const proposal = { filesToChange: ["src/core/example.ts"], unifiedDiff: "--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1 +1 @@\n-old\n+new\n" };
const snapshotSha = "c".repeat(40);
const alwaysValidProposal = (_value: unknown): _value is { filesToChange: string[]; unifiedDiff: string } => true;
const projectFiles = [
  { path: "package.json", content: '{"name":"jarvis","version":"1.0.0"}' },
  { path: "package-lock.json", content: '{"lockfileVersion":3}' },
];


function fullRepositorySnapshot() {
  const repository = "shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-";
  const commitSha = snapshotSha;
  const treeSha = "b".repeat(40);
  const rawFiles = [
    { path: "src/core/example.ts", bytes: Buffer.from("export const old = true;\n") },
    { path: "package.json", bytes: Buffer.from('{"name":"jarvis","version":"1.0.0"}') },
    { path: "package-lock.json", bytes: Buffer.from('{"lockfileVersion":3}') },
    { path: "public/logo.png", bytes: new Uint8Array([0, 255, 8, 128]) },
  ].map(file => ({
    ...file,
    byteLength: file.bytes.byteLength,
    gitBlobSha: createHash("sha1").update("blob " + file.bytes.byteLength + "\0", "utf8").update(file.bytes).digest("hex"),
    sha256: createHash("sha256").update(file.bytes).digest("hex"),
  }));
  return {
    repository, commitSha, treeSha, files: rawFiles,
    totalBytes: rawFiles.reduce((sum, file) => sum + file.byteLength, 0),
    manifestSha256: createHash("sha256").update(JSON.stringify({
      repository, commitSha, treeSha,
      files: rawFiles.map(({ path, byteLength, sha256, gitBlobSha }) => ({
        path, gitBlobSha, byteLength, sha256,
      })),
    }), "utf8").digest("hex"),
  };
}

function harness(overrides: Record<string, any> = {}) {
  const response: any = {
    statusCode: 200, body: undefined,
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; return this; },
  };
  const calls: any = { snapshot: 0, build: 0, buildArgs: undefined, requestedRef: undefined };
  const handler = createSelfImprovementSandboxPlanHandler({
    fetchSnapshot: async (_repository: string, ref: string) => {
      calls.requestedRef = ref;
      calls.snapshot++;
      if (overrides.fetchError) throw new Error("snapshot unavailable");
      return { ref: snapshotSha, files: [{ path: "src/core/example.ts", content: "export const old = true;\n" }, ...projectFiles] };
    },
    validateProposal: overrides.validateProposal ?? alwaysValidProposal,
    validateProjectSnapshot: overrides.validateProjectSnapshot ?? (() => ({ valid: true, errors: [], digests: [] })),
    buildPlan: (input: any) => {
      calls.build++; calls.buildArgs = input;
      if (overrides.invalidPlan) return { appliedFiles: [], snapshotManifest: input.snapshotManifest ?? null, dependencyBootstrapPlan: {} as any, plan: { valid: false, errors: ["invalid"], planHash: "", request: null } as any };
      return { appliedFiles: [], snapshotManifest: input.snapshotManifest ?? null, dependencyBootstrapPlan: {} as any, plan: { valid: true, errors: [], planHash: "d".repeat(64), request: {
        commands: input.commands, timeoutSeconds: input.timeoutSeconds, networkPolicy: "deny-all",
        inputPaths: ["package.json", "package-lock.json", "src/core/example.ts"],
      } } as any };
    },
  });
  const req = { body: { proposal, sourceRef: snapshotSha } } as unknown as Request;
  return { handler, req, response, calls };
}

test("returns a review-only plan bound to the immutable snapshot SHA", async () => {
  const h = harness();
  await h.handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 200);
  assert.equal(h.response.body.sourceRef, snapshotSha);
  assert.equal(h.response.body.planHash, "d".repeat(64));
  assert.equal(h.response.body.approved, false);
  assert.equal(h.response.body.executionEnabled, false);
  assert.equal(h.response.body.sandboxCreated, false);
  assert.equal(h.response.body.commandsExecuted, false);
  assert.equal(h.response.body.filesModified, false);
  assert.equal(h.calls.snapshot, 1);
  assert.equal(h.calls.requestedRef, snapshotSha);
  assert.equal(h.calls.build, 1);
  assert.equal(h.calls.buildArgs.sourceRef, snapshotSha);
});

test("rejects missing or malformed proposal source SHA before fetching", async () => {
  for (const sourceRef of ["", "../main", "main", "a".repeat(39)]) {
    const h = harness();
    h.req.body.sourceRef = sourceRef;
    await h.handler(h.req, h.response as Response);
    assert.equal(h.response.statusCode, 400);
    assert.equal(h.response.body.executionEnabled, false);
    assert.equal(h.calls.snapshot, 0);
  }
});

test("rejects a snapshot provider that resolves a different commit SHA", async () => {
  const h = harness();
  const handler = createSelfImprovementSandboxPlanHandler({
    fetchSnapshot: async () => ({ ref: "e".repeat(40), files: [
      { path: "src/core/example.ts", content: "export const old = true;\\n" }, ...projectFiles,
    ] }),
    validateProposal: alwaysValidProposal,
    buildPlan: () => { throw new Error("must not build"); },
  });
  await handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 502);
  assert.equal(h.response.body.executionEnabled, false);
});

test("rejects malformed proposals before fetching source", async () => {
  const h = harness({ validateProposal: ((_value: unknown): _value is { filesToChange: string[]; unifiedDiff: string } => false) });
  await h.handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 400);
  assert.equal(h.calls.snapshot, 0);
});

test("rejects oversized source snapshots before building a plan", async () => {
  const h = harness();
  const handler = createSelfImprovementSandboxPlanHandler({
validateProposal: ((_value: unknown): _value is { filesToChange: string[]; unifiedDiff: string } => true),
    fetchSnapshot: async () => ({ ref: snapshotSha, files: [
      { path: "src/core/example.ts", content: "x".repeat(50001) }, ...projectFiles,
    ] }),
    validateProjectSnapshot: () => ({ valid: true, errors: [], digests: [] }),
    buildPlan: () => { throw new Error("must not build"); },
  });
  await handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 413);
  assert.equal(h.response.body.executionEnabled, false);
});

test("rejects invalid project snapshots before building a plan", async () => {
  const h = harness({ validateProjectSnapshot: () => ({ valid: false, errors: ["bad lockfile"], digests: [] }) });
  await h.handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 413);
  assert.match(h.response.body.error, /bad lockfile/);
  assert.equal(h.calls.build, 0);
});

test("fails closed without leaking provider errors when the pinned snapshot fetch fails", async () => {
  const h = harness({ fetchError: true });
  await h.handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 502);
  assert.equal(h.response.body.executionEnabled, false);
  assert.equal(h.response.body.sandboxCreated, false);
  assert.equal(h.response.body.commandsExecuted, false);
  assert.equal(h.response.body.filesModified, false);
  assert.doesNotMatch(h.response.body.error, /snapshot unavailable/);
  assert.equal(h.calls.build, 0);
});

test("does not expose an invalid plan as reviewable", async () => {
  const h = harness({ invalidPlan: true });
  await h.handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 400);
  assert.equal(h.response.body.executionEnabled, false);
});

test("rejects a snapshot that is not pinned to a full immutable commit SHA", async () => {
  const h = harness();
  const handler = createSelfImprovementSandboxPlanHandler({
    fetchSnapshot: async () => ({ ref: "main", files: [
      { path: "src/core/example.ts", content: "export const old = true;\\n" }, ...projectFiles,
    ] }),
    validateProposal: alwaysValidProposal,
    buildPlan: () => { throw new Error("must not build"); },
  });
  await handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 502);
  assert.equal(h.response.body.executionEnabled, false);
});

test("rejects unexpected source paths returned by the snapshot provider", async () => {
  const h = harness();
  const handler = createSelfImprovementSandboxPlanHandler({
    fetchSnapshot: async () => ({ ref: snapshotSha, files: [
      { path: "src/core/other.ts", content: "export const old = true;\\n" }, ...projectFiles,
    ] }),
    validateProposal: alwaysValidProposal,
    buildPlan: () => { throw new Error("must not build"); },
  });
  await handler(h.req, h.response as Response);
  assert.equal(h.response.statusCode, 502);
  assert.equal(h.response.body.executionEnabled, false);
});

test("uses the complete immutable repository snapshot and binds its manifest into the plan", async () => {
  const source = fullRepositorySnapshot();
  let receivedBuildInput: any;
  const response: any = {
    statusCode: 200, body: undefined,
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; return this; },
  };
  const handler = createSelfImprovementSandboxPlanHandler({
    fetchRepositorySnapshot: async () => source as any,
    validateProposal: alwaysValidProposal,
    validateProjectSnapshot: () => ({ valid: true, errors: [], digests: [] }),
    buildPlan: (input: any) => {
      receivedBuildInput = input;
      return { appliedFiles: [], snapshotManifest: input.snapshotManifest, dependencyBootstrapPlan: { dependencyFingerprint: "e".repeat(64), command: "npm ci", networkPolicy: { type: "allow-list", rules: [{ domain: "registry.npmjs.org" }] } } as any, plan: {
        valid: true, approved: false, executionEnabled: false, status: "review-required",
        planHash: "d".repeat(64), snapshotManifestSha256: input.snapshotManifest?.manifestSha256,
        dependencyPlanHash: "f".repeat(64),
        errors: [], request: { commands: input.commands, timeoutSeconds: input.timeoutSeconds,
          networkPolicy: "deny-all", inputPaths: ["package.json", "package-lock.json", "src/core/example.ts"] },
      } as any };
    },
  });
  const req = { body: { proposal, sourceRef: snapshotSha } } as unknown as Request;
  await handler(req, response as Response);
  assert.equal(response.statusCode, 200);
  assert.equal(receivedBuildInput.snapshotManifest.files.length, 4);
  assert.equal(receivedBuildInput.snapshotManifest.commitSha, snapshotSha);
  assert.equal(receivedBuildInput.sourceFiles[0].content, "export const old = true;\n");
  assert.equal(response.body.snapshotManifestSha256, receivedBuildInput.snapshotManifest.manifestSha256);
  assert.equal(response.body.snapshotFileCount, 4);
  assert.equal(response.body.dependencyPlanHash, "f".repeat(64));
  assert.equal(response.body.dependencyFingerprint, "e".repeat(64));
  assert.equal(response.body.dependencyBootstrapNetworkPolicy.rules[0].domain, "registry.npmjs.org");
  assert.equal(response.body.executionEnabled, false);
});
