import test from "node:test";
import assert from "node:assert/strict";
import { buildSandboxExecutionPlan } from "./sandboxExecutionPlan";
import { buildSandboxDependencyBootstrapPlan } from "./sandboxDependencyBootstrapPolicy";
import { runApprovedSelfImprovementSandbox } from "./approvedSelfImprovementSandbox";
import type { DependencyBootstrapDriver } from "./sandboxDependencyBootstrapExecutor";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";

function fixture() {
  const packageJsonContent = JSON.stringify({
    name: "jarvis-orchestrator-test", version: "1.0.0",
    dependencies: { "safe-dep": "1.2.3" },
  });
  const packageLockContent = JSON.stringify({
    name: "jarvis-orchestrator-test", version: "1.0.0", lockfileVersion: 3,
    packages: {
      "": { name: "jarvis-orchestrator-test", version: "1.0.0", dependencies: { "safe-dep": "1.2.3" } },
      "node_modules/safe-dep": {
        version: "1.2.3",
        resolved: "https://registry.npmjs.org/safe-dep/-/safe-dep-1.2.3.tgz",
        integrity: "sha512-QUJDRA==",
      },
    },
  });
  const dependencyPlan = buildSandboxDependencyBootstrapPlan({ packageJsonContent, packageLockContent });
  const files = [
    { path: "package.json", content: packageJsonContent },
    { path: "package-lock.json", content: packageLockContent },
    { path: "src/example.ts", content: "export const value = 1;" },
  ];
  const planInput = {
    commands: ["npm run test"],
    files,
    timeoutSeconds: 60,
    networkPolicy: "deny-all" as const,
    sourceIdentity: { repository: "owner/repo", ref: "a".repeat(40) },
    dependencyPlanHash: dependencyPlan.planHash!,
  };
  const reviewedPlan = buildSandboxExecutionPlan(planInput);
  assert.equal(reviewedPlan.valid, true, reviewedPlan.errors.join("; "));
  return { packageJsonContent, packageLockContent, dependencyPlan, planInput, reviewedPlan };
}

function dependencyDriver(calls: string[]): DependencyBootstrapDriver {
  return {
    async create(input) {
      calls.push("bootstrap-create:" + input.networkPolicy.rules[0].domain);
      return { id: "sbx-bootstrap", sandboxGroupId: "grp-deps" };
    },
    async waitUntilRunning() { calls.push("bootstrap-running"); },
    async upload(_id, path) { calls.push("bootstrap-upload:" + path); },
    async exec() {
      calls.push("bootstrap-exec");
      return (async function* () {
        yield { type: "exit" as const, exit_code: 0 };
      })();
    },
    async captureFilesystemSnapshot() {
      calls.push("snapshot-capture");
      return { id: "snp-deps", sandboxGroupId: "grp-deps" };
    },
    async waitForSnapshot(groupId, snapshotId) {
      calls.push("snapshot-ready");
      return { id: snapshotId, sandboxGroupId: groupId, status: "available" as const };
    },
    async terminate() { calls.push("bootstrap-terminate"); },
  };
}

function lifecycleDriver(calls: string[]): SandboxLifecycleDriver {
  return {
    async create(input) {
      calls.push("test-create:" + input.networkPolicy.type + ":" + (input.snapshotId ?? "none"));
      return { id: "sbx-tests" };
    },
    async waitUntilRunning() { calls.push("test-running"); },
    async upload(_id, path) { calls.push("test-upload:" + path); },
    async exec(_id, command) {
      calls.push("test-exec:" + command);
      return (async function* () {
        yield { type: "exit" as const, exit_code: 0 };
      })();
    },
    async terminate() { calls.push("test-terminate"); },
  };
}

test("requires both exact approval hashes before any Render call", async () => {
  const f = fixture();
  const calls: string[] = [];
  await assert.rejects(() => runApprovedSelfImprovementSandbox({
    planInput: f.planInput,
    approvedPlanHash: "b".repeat(64),
    packageJsonContent: f.packageJsonContent,
    packageLockContent: f.packageLockContent,
    approvedDependencyPlanHash: f.dependencyPlan.planHash!,
    dependencyDriver: dependencyDriver(calls),
    lifecycleDriver: lifecycleDriver(calls),
  }), /Exact test execution approval/);
  assert.deepEqual(calls, []);
});

test("runs dependency bootstrap before deny-all test sandbox and always terminates both", async () => {
  const f = fixture();
  const calls: string[] = [];
  const result = await runApprovedSelfImprovementSandbox({
    planInput: f.planInput,
    approvedPlanHash: f.reviewedPlan.planHash!,
    packageJsonContent: f.packageJsonContent,
    packageLockContent: f.packageLockContent,
    approvedDependencyPlanHash: f.dependencyPlan.planHash!,
    dependencyDriver: dependencyDriver(calls),
    lifecycleDriver: lifecycleDriver(calls),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.dependencyBootstrap, "completed");
  assert.equal(result.testRun?.cleanup, "terminated");
  assert.ok(calls.indexOf("bootstrap-terminate") < calls.findIndex(call => call.startsWith("test-create:")));
  assert.ok(calls.includes("bootstrap-create:registry.npmjs.org"));
  assert.ok(calls.includes("test-create:deny-all:snp-deps"));
  assert.equal(calls.at(-1), "test-terminate");
});

test("rejects a dependency approval that does not match the reviewed test plan binding", async () => {
  const f = fixture();
  const calls: string[] = [];
  await assert.rejects(() => runApprovedSelfImprovementSandbox({
    planInput: { ...f.planInput, dependencyPlanHash: "c".repeat(64) },
    approvedPlanHash: f.reviewedPlan.planHash!,
    packageJsonContent: f.packageJsonContent,
    packageLockContent: f.packageLockContent,
    approvedDependencyPlanHash: f.dependencyPlan.planHash!,
    dependencyDriver: dependencyDriver(calls),
    lifecycleDriver: lifecycleDriver(calls),
  }), /not bound to this exact dependency/);
  assert.deepEqual(calls, []);
});
