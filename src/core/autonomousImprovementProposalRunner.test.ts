import test from "node:test";
import assert from "node:assert/strict";
import { runAutonomousImprovementProposal } from "./autonomousImprovementProposalRunner";
import type { CodingLabProposalReview } from "./codingLabApproval";
import type { ImprovementEvidence } from "./selfImprovementEngine";

const evidence: ImprovementEvidence[] = [{
  kind: "test_failure",
  area: "reliability",
  summary: "Retry handling fails after a timeout",
  frequency: 3,
  impact: 5,
  confidence: 5,
}];
const files = [{ path: "src/core/decisionEngine.ts", content: "export const before = 1;\n" }];
const validProposal: CodingLabProposalReview = {
  summary: "Correct the timeout retry boundary.",
  filesToChange: ["src/core/decisionEngine.ts"],
  risks: ["Changes retry behavior for this boundary."],
  testsToRun: ["npm run test:decision"],
  unifiedDiff: [
    "--- a/src/core/decisionEngine.ts",
    "+++ b/src/core/decisionEngine.ts",
    "@@ -1,1 +1,1 @@",
    "-export const before = 1;",
    "+export const after = 1;",
  ].join("\n"),
};

test("no evidence means no provider call and no autonomous task", async () => {
  let calls = 0;
  const result = await runAutonomousImprovementProposal({
    evidence: [], files, provider: async () => { calls++; return validProposal; },
  });
  assert.equal(result.status, "no-candidate");
  assert.equal(result.attempts, 0);
  assert.equal(calls, 0);
  assert.equal(result.loopState.stage, "idle");
});

test("one safe evidence-backed task produces a structurally validated proposal", async () => {
  const result = await runAutonomousImprovementProposal({
    evidence, files, provider: async () => validProposal,
    generatedAt: "2026-11-29T00:00:00.000Z",
  });
  assert.equal(result.status, "proposal-ready");
  assert.equal(result.loopState.stage, "approved");
  assert.equal(result.loopState.autonomousMode, true);
  assert.equal(result.validation?.ok, true);
  assert.ok(result.reviewSnapshot);
  assert.equal(result.codeExecuted, false);
  assert.equal(result.testsExecuted, false);
  assert.equal(result.repositoryMutated, false);
  assert.equal(result.deploymentPerformed, false);
});

test("invalid proposal is revised with validator feedback before acceptance", async () => {
  const feedback: string[][] = [];
  const result = await runAutonomousImprovementProposal({
    evidence, files,
    provider: async ({ attempt, previousErrors }) => {
      feedback.push(previousErrors);
      return attempt === 1 ? { ...validProposal, unifiedDiff: "" } : validProposal;
    },
  });
  assert.equal(result.status, "proposal-ready");
  assert.equal(result.attempts, 2);
  assert.equal(result.loopState.revisions, 1);
  assert.match(feedback[1].join(" "), /Diff is empty/);
});

test("proposal generation stops after three failed validations and two revisions", async () => {
  let calls = 0;
  const result = await runAutonomousImprovementProposal({
    evidence, files,
    provider: async () => { calls++; return { ...validProposal, unifiedDiff: "" }; },
  });
  assert.equal(result.status, "failed");
  assert.equal(result.attempts, 3);
  assert.equal(calls, 3);
  assert.equal(result.loopState.stage, "failed");
  assert.equal(result.loopState.revisions, 2);
  assert.equal(result.loopState.approved, false);
  assert.equal(result.reviewSnapshot, null);
});

test("unsafe privacy candidate cannot reach the proposal provider", async () => {
  let calls = 0;
  const result = await runAutonomousImprovementProposal({
    evidence: [{ kind: "observed_gap", area: "privacy", summary: "Review data retention controls", impact: 5, confidence: 5 }],
    files, provider: async () => { calls++; return validProposal; },
  });
  assert.equal(result.status, "no-candidate");
  assert.equal(calls, 0);
});

test("invalid or duplicate source files are blocked before provider call", async () => {
  let calls = 0;
  const result = await runAutonomousImprovementProposal({
    evidence, files: [files[0], files[0]],
    provider: async () => { calls++; return validProposal; },
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.loopState.stage, "blocked");
  assert.equal(calls, 0);
});
