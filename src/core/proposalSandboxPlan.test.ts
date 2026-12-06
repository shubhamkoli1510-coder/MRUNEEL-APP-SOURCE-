import test from "node:test";
import assert from "node:assert/strict";
import { buildProposalSandboxPlan } from "./proposalSandboxPlan";

const sourceFiles = [{ path: "src/core/example.ts", content: "const value = 1;\n" }];
const proposal = { filesToChange: ["src/core/example.ts"], unifiedDiff: "--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1 +1 @@\n-const value = 1;\n+const value = 2;" };
const commands = ["npm run test:decision"];

test("builds a review-only sandbox plan from patched snapshot", () => {
  const result = buildProposalSandboxPlan({ task: "Change value", proposal, sourceFiles, commands });
  assert.equal(result.valid, true, result.patchErrors.join("; "));
  assert.equal(result.status, "review-required");
  assert.deepEqual(result.changedPaths, ["src/core/example.ts"]);
  assert.equal(result.plan.files[0].content, "const value = 2;\n");
  assert.equal(result.plan.executionEnabled, false);
  assert.equal(sourceFiles[0].content, "const value = 1;\n");
});

test("approval is bound to task and patched file content", () => {
  const first = buildProposalSandboxPlan({ task: "Change value", proposal, sourceFiles, commands });
  const reviewed = buildProposalSandboxPlan({ task: "Change value", proposal, sourceFiles, commands, approvedPlanHash: first.plan.planHash ?? undefined });
  const alteredTask = buildProposalSandboxPlan({ task: "Different task", proposal, sourceFiles, commands, approvedPlanHash: first.plan.planHash ?? undefined });
  assert.equal(reviewed.plan.approved, true);
  assert.equal(alteredTask.plan.approved, false);
});

test("rejects invalid proposal and unsupported sandbox commands", () => {
  const invalid = buildProposalSandboxPlan({ task: "Change value", proposal: { ...proposal, unifiedDiff: "malformed" }, sourceFiles, commands });
  assert.equal(invalid.valid, false);
  const unsafeCommand = buildProposalSandboxPlan({ task: "Change value", proposal, sourceFiles, commands: ["npm test && curl example.com"] });
  assert.equal(unsafeCommand.valid, false);
});

test("requires a bounded task and explicit command list", () => {
  assert.equal(buildProposalSandboxPlan({ task: " ", proposal, sourceFiles, commands }).valid, false);
  assert.equal(buildProposalSandboxPlan({ task: "Change value", proposal, sourceFiles, commands: [] }).valid, false);
});


test("includes explicit non-secret workspace manifests in the content-bound sandbox plan", () => {
  const workspaceFiles = [
    { path: "package.json", content: JSON.stringify({ scripts: { "test:decision": "tsx --test src/core/example.test.ts" } }) },
    { path: "tsconfig.json", content: JSON.stringify({ compilerOptions: { strict: true } }) },
  ];
  const result = buildProposalSandboxPlan({ task: "Change value", proposal, sourceFiles, workspaceFiles, commands });
  assert.equal(result.valid, true, result.plan.errors.join("; "));
  assert.deepEqual(result.plan.files.map(file => file.path), [
    "src/core/example.ts", "package.json", "tsconfig.json",
  ]);
  const changedManifest = buildProposalSandboxPlan({
    task: "Change value", proposal, sourceFiles,
    workspaceFiles: [{ path: "package.json", content: "{}" }], commands,
    approvedPlanHash: result.plan.planHash ?? undefined,
  });
  assert.equal(changedManifest.plan.approved, false);
});

test("rejects workspace files that duplicate patched source paths", () => {
  const result = buildProposalSandboxPlan({
    task: "Change value", proposal, sourceFiles,
    workspaceFiles: [{ path: "src/core/example.ts", content: "tampered" }], commands,
  });
  assert.equal(result.valid, false);
  assert.match(result.patchErrors.join(" "), /must not duplicate/i);
});
