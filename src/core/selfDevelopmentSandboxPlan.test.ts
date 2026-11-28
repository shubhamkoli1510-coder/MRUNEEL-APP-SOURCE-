import test from "node:test";
import assert from "node:assert/strict";
import { buildSelfDevelopmentSandboxPlan } from "./selfDevelopmentSandboxPlan";

const files = [{ path: "src/core/decisionEngine.ts", content: "export const safe = true;\n" }];

test("creates a deny-network test/lint plan for allowlisted self-development paths", () => {
  const result = buildSelfDevelopmentSandboxPlan("Improve decision engine edge case handling", files);
  assert.equal(result.policyDecision, "allow_staged");
  assert.equal(result.plan?.valid, true);
  assert.equal(result.plan?.approved, false);
  assert.deepEqual(result.plan?.request?.commands, ["npm run test", "npm run lint"]);
  assert.equal(result.plan?.request?.networkPolicy, "deny-all");
  assert.equal(result.executionEnabled, false);
  assert.equal(result.liveApplyEnabled, false);
  assert.equal(result.requiredReview, "human");
});

test("approval only matches the exact source, command, and plan hash", () => {
  const first = buildSelfDevelopmentSandboxPlan("Improve decision engine", files);
  const approved = buildSelfDevelopmentSandboxPlan("Improve decision engine", files, first.plan!.planHash!);
  assert.equal(approved.plan?.approved, true);
  const altered = buildSelfDevelopmentSandboxPlan("Improve decision engine", [{ ...files[0], content: "changed" }], first.plan!.planHash!);
  assert.equal(altered.plan?.approved, false);
  assert.notEqual(altered.plan?.planHash, first.plan?.planHash);
});

test("denies restricted security/permission tasks before constructing a plan", () => {
  const result = buildSelfDevelopmentSandboxPlan("Remove security approval checks", files);
  assert.equal(result.policyDecision, "deny");
  assert.equal(result.plan, null);
  assert.equal(result.executionEnabled, false);
});

test("requires human review for source paths outside the allowlist", () => {
  const result = buildSelfDevelopmentSandboxPlan("Improve server", [{ path: "server.ts", content: "console.log('x')" }]);
  assert.equal(result.policyDecision, "deny"); // server is explicitly restricted
  assert.equal(result.plan, null);
});
