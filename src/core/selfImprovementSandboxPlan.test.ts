import test from "node:test";
import { createHash } from "node:crypto";
import { createSandboxSnapshotManifest } from "./sandboxSnapshotManifest";
import assert from "node:assert/strict";
import { buildSelfImprovementSandboxPlan } from "./selfImprovementSandboxPlan";

const proposal = {
  filesToChange: ["src/core/example.ts"],
  unifiedDiff: [
    "--- a/src/core/example.ts",
    "+++ b/src/core/example.ts",
    "@@ -1 +1 @@",
    "-export const value = 1;",
    "+export const value = 2;",
  ].join("\n"),
};
const sourceFiles = [{ path: "src/core/example.ts", content: "export const value = 1;" }];
const projectFiles = [
  { path: "package.json", content: '{"name":"jarvis-fixture","version":"1.0.0","scripts":{"test:example":"tsx --test src/core/example.test.ts"}}' },
  { path: "package-lock.json", content: '{"name":"jarvis-fixture","version":"1.0.0","lockfileVersion":3,"packages":{"":{"name":"jarvis-fixture","version":"1.0.0"}}}' },
];

test("builds a review-required plan from patched source and exact project snapshots", () => {
  const result = buildSelfImprovementSandboxPlan({
    proposal, sourceFiles, projectFiles,
    commands: ["npm run test:example", "npm run lint"],
    timeoutSeconds: 120,
    repository: "owner/repo",
    sourceRef: "abc123",
  });
  assert.equal(result.plan.valid, true, result.plan.errors.join("; "));
  assert.equal(result.plan.approved, false);
  assert.equal(result.plan.executionEnabled, false);
  assert.equal(result.plan.status, "review-required");
  assert.equal(result.plan.files.find(file => file.path === "src/core/example.ts")?.content, "export const value = 2;");
  assert.equal(sourceFiles[0].content, "export const value = 1;");
});

test("rejects missing lockfile and unsafe commands", () => {
  assert.throws(() => buildSelfImprovementSandboxPlan({
    proposal, sourceFiles, projectFiles: [projectFiles[0]],
    commands: ["npm run build"], timeoutSeconds: 60,
    repository: "owner/repo", sourceRef: "abc123",
  }), /package.json and package-lock.json/);
  const unsafe = buildSelfImprovementSandboxPlan({
    proposal, sourceFiles, projectFiles,
    commands: ["npm run test:example && echo unsafe"], timeoutSeconds: 60,
    repository: "owner/repo", sourceRef: "abc123",
  });
  assert.equal(unsafe.plan.valid, false);
});

test("binds the full repository snapshot to the proposal plan and requires its pinned commit", () => {
  const rawFiles = [
    { path: "package.json", bytes: new TextEncoder().encode('{"name":"jarvis-fixture","version":"1.0.0","scripts":{"test:example":"tsx --test src/core/example.test.ts"}}') },
    { path: "package-lock.json", bytes: new TextEncoder().encode('{"name":"jarvis-fixture","version":"1.0.0","lockfileVersion":3,"packages":{"":{"name":"jarvis-fixture","version":"1.0.0"}}}') },
    { path: "src/core/example.ts", bytes: new TextEncoder().encode("export const value = 1;") },
  ].map(file => ({
    ...file,
    byteLength: file.bytes.byteLength,
    gitBlobSha: createHash("sha1").update("blob " + file.bytes.byteLength + "\0", "utf8").update(file.bytes).digest("hex"),
    sha256: createHash("sha256").update(file.bytes).digest("hex"),
  }));
  const snapshotManifest = createSandboxSnapshotManifest({
    repository: "owner/repo",
    commitSha: "a".repeat(40),
    treeSha: "b".repeat(40),
    files: rawFiles,
    totalBytes: rawFiles.reduce((sum, file) => sum + file.byteLength, 0),
    manifestSha256: createHash("sha256").update(JSON.stringify({
      repository: "owner/repo", commitSha: "a".repeat(40), treeSha: "b".repeat(40),
      files: rawFiles.map(({ path, byteLength, sha256, gitBlobSha }) => ({ path, gitBlobSha, byteLength, sha256 })),
    }), "utf8").digest("hex"),
  });
  const result = buildSelfImprovementSandboxPlan({
    proposal, sourceFiles, projectFiles,
    commands: ["npm run test:example"], timeoutSeconds: 120,
    repository: "owner/repo", sourceRef: "a".repeat(40), snapshotManifest,
  });
  assert.equal(result.plan.valid, true, result.plan.errors.join("; "));
  assert.equal(result.plan.snapshotManifestSha256, snapshotManifest.manifestSha256);
  assert.equal(result.snapshotManifest?.manifestSha256, snapshotManifest.manifestSha256);
  assert.equal(result.plan.executionEnabled, false);
  assert.equal(result.dependencyBootstrapPlan.valid, true);
  assert.equal(result.plan.dependencyPlanHash, result.dependencyBootstrapPlan.planHash);
  assert.equal(result.dependencyBootstrapPlan.networkPolicy.rules[0].domain, "registry.npmjs.org");
  assert.throws(() => buildSelfImprovementSandboxPlan({
    proposal,
    sourceFiles: [{ path: "src/core/example.ts", content: "tampered source" }],
    projectFiles, commands: ["npm run test:example"], timeoutSeconds: 120,
    repository: "owner/repo", sourceRef: "a".repeat(40), snapshotManifest,
  }), /does not match the immutable repository snapshot/);

  assert.throws(() => buildSelfImprovementSandboxPlan({
    proposal, sourceFiles, projectFiles,
    commands: ["npm run test:example"], timeoutSeconds: 120,
    repository: "owner/repo", sourceRef: "branch-name", snapshotManifest,
  }), /pinned commit/);
});
