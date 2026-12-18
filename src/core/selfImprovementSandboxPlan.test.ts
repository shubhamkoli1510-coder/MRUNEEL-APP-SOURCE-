import test from "node:test";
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
  { path: "package.json", content: '{"scripts":{"test:example":"tsx --test src/core/example.test.ts"}}' },
  { path: "package-lock.json", content: '{"lockfileVersion":3}' },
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
  const snapshotManifest = {
    repository: "owner/repo",
    commitSha: "a".repeat(40),
    treeSha: "b".repeat(40),
    files: [],
    totalBytes: 0,
    sourceManifestSha256: "c".repeat(64),
    manifestSha256: "d".repeat(64),
  };
  const result = buildSelfImprovementSandboxPlan({
    proposal, sourceFiles, projectFiles,
    commands: ["npm run test:example"], timeoutSeconds: 120,
    repository: "owner/repo", sourceRef: "a".repeat(40), snapshotManifest,
  });
  assert.equal(result.plan.valid, true, result.plan.errors.join("; "));
  assert.equal(result.plan.snapshotManifestSha256, snapshotManifest.manifestSha256);
  assert.equal(result.plan.executionEnabled, false);

  assert.throws(() => buildSelfImprovementSandboxPlan({
    proposal, sourceFiles, projectFiles,
    commands: ["npm run test:example"], timeoutSeconds: 120,
    repository: "owner/repo", sourceRef: "branch-name", snapshotManifest,
  }), /pinned commit/);
});
