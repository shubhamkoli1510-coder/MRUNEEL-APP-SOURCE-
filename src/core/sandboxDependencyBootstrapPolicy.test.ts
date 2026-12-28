import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSandboxDependencyBootstrapPlan,
  JARVIS_DEPENDENCY_BOOTSTRAP,
} from "./sandboxDependencyBootstrapPolicy";

function fixture() {
  const packageJson = {
    name: "jarvis-fixture",
    version: "1.0.0",
    dependencies: { "safe-dep": "1.2.3" },
    devDependencies: { "test-runner": "4.5.6" },
  };
  const lock = {
    name: packageJson.name,
    version: packageJson.version,
    lockfileVersion: 3,
    requires: true,
    packages: {
      "": {
        name: packageJson.name,
        version: packageJson.version,
        dependencies: packageJson.dependencies,
        devDependencies: packageJson.devDependencies,
      },
      "node_modules/safe-dep": {
        version: "1.2.3",
        resolved: "https://registry.npmjs.org/safe-dep/-/safe-dep-1.2.3.tgz",
        integrity: "sha512-QUJDRA==",
      },
      "node_modules/test-runner": {
        version: "4.5.6",
        resolved: "https://registry.npmjs.org/test-runner/-/test-runner-4.5.6.tgz",
        integrity: "sha512-RUZHSA==",
        dev: true,
      },
    },
  };
  return {
    packageJsonContent: JSON.stringify(packageJson),
    packageLockContent: JSON.stringify(lock),
    packageJson,
    lock,
  };
}

test("creates a review-only npm bootstrap plan with registry-only egress", () => {
  const input = fixture();
  const plan = buildSandboxDependencyBootstrapPlan(input);
  assert.equal(plan.valid, true, plan.errors.join("; "));
  assert.equal(plan.approved, false);
  assert.equal(plan.executionEnabled, false);
  assert.equal(plan.status, "review-required");
  assert.equal(plan.command, "npm ci --legacy-peer-deps --no-audit --no-fund");
  assert.deepEqual(plan.networkPolicy, {
    type: "allow-list",
    rules: [{ domain: "registry.npmjs.org" }],
  });
  assert.deepEqual(plan.afterInstallNetworkPolicy, { type: "deny-all" });
  assert.equal(plan.captureFilesystemSnapshot, true);
  assert.match(plan.dependencyFingerprint ?? "", /^[a-f0-9]{64}$/);
  assert.match(plan.planHash ?? "", /^[a-f0-9]{64}$/);
});

test("binds the dependency fingerprint to exact package and lockfile contents", () => {
  const input = fixture();
  const first = buildSandboxDependencyBootstrapPlan(input);
  const changedLock = buildSandboxDependencyBootstrapPlan({
    ...input,
    packageLockContent: input.packageLockContent + " ",
  });
  const changedRoot = {
    ...input.lock.packages[""],
    version: "1.0.1",
  };
  const changedLockObject = {
    ...input.lock,
    version: "1.0.1",
    packages: { ...input.lock.packages, "": changedRoot },
  };
  const changedPackage = buildSandboxDependencyBootstrapPlan({
    packageJsonContent: JSON.stringify({ ...input.packageJson, version: "1.0.1" }),
    packageLockContent: JSON.stringify(changedLockObject),
  });
  assert.notEqual(first.dependencyFingerprint, changedLock.dependencyFingerprint);
  assert.notEqual(first.dependencyFingerprint, changedPackage.dependencyFingerprint);
});

test("rejects lockfile root metadata or dependency drift", () => {
  const input = fixture();
  const lock = {
    ...input.lock,
    packages: {
      ...input.lock.packages,
      "": { ...input.lock.packages[""], dependencies: { "other-dep": "9.9.9" } },
    },
  };
  const plan = buildSandboxDependencyBootstrapPlan({
    ...input,
    packageLockContent: JSON.stringify(lock),
  });
  assert.equal(plan.valid, false);
  assert.match(plan.errors.join(" "), /does not match package.json/);
});

test("rejects non-registry and non-HTTPS package sources", () => {
  const input = fixture();
  for (const resolved of [
    "https://attacker.example/package.tgz",
    "http://registry.npmjs.org/package.tgz",
    "file:../local-package.tgz",
  ]) {
    const lock = {
      ...input.lock,
      packages: {
        ...input.lock.packages,
        "node_modules/safe-dep": {
          ...input.lock.packages["node_modules/safe-dep"],
          resolved,
        },
      },
    };
    const plan = buildSandboxDependencyBootstrapPlan({
      ...input,
      packageLockContent: JSON.stringify(lock),
    });
    assert.equal(plan.valid, false);
    assert.match(plan.errors.join(" "), /outside the npm registry allowlist/);
  }
});

test("rejects packages without integrity digests and unsupported lockfile versions", () => {
  const input = fixture();
  const lock = {
    ...input.lock,
    lockfileVersion: 2,
    packages: {
      ...input.lock.packages,
      "node_modules/safe-dep": {
        ...input.lock.packages["node_modules/safe-dep"],
        integrity: undefined,
      },
    },
  };
  const plan = buildSandboxDependencyBootstrapPlan({
    ...input,
    packageLockContent: JSON.stringify(lock),
  });
  assert.equal(plan.valid, false);
  assert.match(plan.errors.join(" "), /lockfileVersion 3/);
  assert.match(plan.errors.join(" "), /integrity digest/);
});

test("pins the bootstrap runtime to the same Node and npm versions as CI", () => {
  assert.equal(JARVIS_DEPENDENCY_BOOTSTRAP.nodeVersion, "22.24.0");
  assert.equal(JARVIS_DEPENDENCY_BOOTSTRAP.npmVersion, "10.9.9");
});
