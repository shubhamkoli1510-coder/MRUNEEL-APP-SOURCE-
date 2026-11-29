import test from "node:test";
import assert from "node:assert/strict";
import { buildProposalRepairReview } from "./proposalSandboxRepairReview";

const sourceFiles = [{ path: "src/core/example.ts", content: "const value = 1;\n" }];
const validProposal = { filesToChange: ["src/core/example.ts"], unifiedDiff: "--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1 +1 @@\n-const value = 1;\n+const value = 2;" };
const commands = ["npm run test:decision"];

test("stops repair loop when validation passed", () => {
  const result = buildProposalRepairReview({ task: "fix", currentProposal: validProposal, sourceFiles, commands, outcome: "passed" });
  assert.equal(result.status, "stop-success");
  assert.equal(result.plan, null);
  assert.equal(result.executionEnabled, false);
});

test("failure without a candidate requests a repair proposal but does not execute", () => {
  const result = buildProposalRepairReview({ task: "fix", currentProposal: validProposal, sourceFiles, commands, outcome: "failed", failureOutput: "test failed" });
  assert.equal(result.status, "repair-review-required");
  assert.equal(result.nextProposalAvailable, false);
  assert.equal(result.plan, null);
  assert.equal(result.liveApplyEnabled, false);
});

test("creates a review-only plan for a structurally valid candidate", () => {
  const candidate = { ...validProposal, unifiedDiff: validProposal.unifiedDiff.replace("value = 2", "value = 3") };
  const result = buildProposalRepairReview({ task: "fix", currentProposal: validProposal, repairProposal: candidate, sourceFiles, commands, outcome: "failed", failureOutput: "assertion failed", repairRound: 0 });
  assert.equal(result.status, "repair-review-required");
  assert.equal(result.nextProposalAvailable, true);
  assert.equal(result.plan?.valid, true);
  assert.equal(result.plan?.plan.executionEnabled, false);
  assert.equal(result.plan?.plan.approved, false);
  assert.equal(sourceFiles[0].content, "const value = 1;\n");
});

test("rejects a repeated repair proposal", () => {
  const result = buildProposalRepairReview({ task: "fix", currentProposal: validProposal, repairProposal: validProposal, sourceFiles, commands, outcome: "failed", failureOutput: "failure" });
  assert.equal(result.status, "invalid");
  assert.match(result.errors[0], /must differ/);
});

test("rejects malformed repair patch", () => {
  const candidate = { ...validProposal, unifiedDiff: "not a diff" };
  const result = buildProposalRepairReview({ task: "fix", currentProposal: validProposal, repairProposal: candidate, sourceFiles, commands, outcome: "failed", failureOutput: "failure" });
  assert.equal(result.status, "invalid");
  assert.equal(result.plan?.valid, false);
});

test("hard-caps repair rounds to three and stops at configured limit", () => {
  const result = buildProposalRepairReview({ task: "fix", currentProposal: validProposal, sourceFiles, commands, outcome: "failed", failureOutput: "failure", repairRound: 3, maxRepairRounds: 99 });
  assert.equal(result.maxRepairRounds, 3);
  assert.equal(result.status, "attempt-limit");
  assert.equal(result.nextProposalAvailable, false);
});

test("redacts common credential patterns and bounds failure evidence", () => {
  const result = buildProposalRepairReview({ task: "fix", currentProposal: validProposal, sourceFiles, commands, outcome: "failed", failureOutput: "api_key=abc123 sk-abcdefghijklmnop" });
  assert.doesNotMatch(result.failureContext, /abc123|sk-abcdefghijklmnop/);
  assert.match(result.failureContext, /REDACTED/);
});

test("rejects unknown outcome and failed outcome without evidence", () => {
  assert.equal(buildProposalRepairReview({ task: "fix", currentProposal: validProposal, sourceFiles, commands, outcome: "unknown" }).status, "invalid");
  assert.equal(buildProposalRepairReview({ task: "fix", currentProposal: validProposal, sourceFiles, commands, outcome: "failed" }).status, "invalid");
});
