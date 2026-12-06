import test from "node:test";
import assert from "node:assert/strict";
import { evaluateAutonomousSandboxApproval } from "./autonomousSandboxApprovalPolicy";
import type { ProposalSandboxPlanResult } from "./proposalSandboxPlan";

function fixture(overrides: Partial<ProposalSandboxPlanResult> = {}): ProposalSandboxPlanResult {
  return {
    valid: true,
    status: "review-required",
    task: "Fix a verified retry boundary",
    changedPaths: ["src/core/retryPolicy.ts"],
    patchErrors: [],
    plan: {
      valid: true,
      approved: false,
      executionEnabled: false,
      status: "review-required",
      planHash: "a".repeat(64),
      errors: [],
      request: { commands: ["npm run lint", "npm run test:decision"], inputPaths: ["src/core/retryPolicy.ts"], timeoutSeconds: 120, networkPolicy: "deny-all" },
      files: [{ path: "src/core/retryPolicy.ts", content: "export const retry = true;" }],
    },
    ...overrides,
  };
}

test("approves a small source-only plan for sandbox testing and binds exact plan hash", () => {
  const result = evaluateAutonomousSandboxApproval({ task: "Fix a verified retry boundary", plan: fixture() });
  assert.equal(result.approved, true);
  assert.equal(result.requiresHumanReview, false);
  assert.equal(result.approvedPlanHash, "a".repeat(64));
  assert.match(result.reason, /source apply and release remain disabled/i);
});

test("requires human review for deployment, secrets, or privileged tasks", () => {
  for (const task of ["Deploy the app", "Rotate the API key", "Change permissions"]) {
    const result = evaluateAutonomousSandboxApproval({ task, plan: fixture() });
    assert.equal(result.approved, false);
    assert.equal(result.approvedPlanHash, null);
  }
});

test("blocks Android, workflow, package, and out-of-scope file changes", () => {
  for (const path of ["android/app/src/MainActivity.kt", ".github/workflows/ci.yml", "package.json", "src/core/../server.ts"]) {
    const result = evaluateAutonomousSandboxApproval({ task: "Fix a verified retry boundary", plan: fixture({ changedPaths: [path] }) });
    assert.equal(result.approved, false, path);
  }
});

test("blocks network access and long sandbox jobs", () => {
  const network = fixture();
  network.plan.request!.networkPolicy = "allow-all" as "deny-all";
  assert.equal(evaluateAutonomousSandboxApproval({ task: "Fix retry", plan: network }).approved, false);
  const long = fixture();
  long.plan.request!.timeoutSeconds = 181;
  assert.equal(evaluateAutonomousSandboxApproval({ task: "Fix retry", plan: long }).approved, false);
});

test("blocks commands outside the test and lint allowlist", () => {
  const plan = fixture();
  plan.plan.request!.commands = ["curl https://example.com"];
  assert.equal(evaluateAutonomousSandboxApproval({ task: "Fix retry", plan }).approved, false);
});

test("blocks duplicate and oversized change sets", () => {
  assert.equal(evaluateAutonomousSandboxApproval({ task: "Fix retry", plan: fixture({ changedPaths: ["src/core/a.ts", "src/core/a.ts"] }) }).approved, false);
  assert.equal(evaluateAutonomousSandboxApproval({ task: "Fix retry", plan: fixture({ changedPaths: Array.from({ length: 6 }, (_, i) => `src/core/file${i}.ts`) }) }).approved, false);
});
