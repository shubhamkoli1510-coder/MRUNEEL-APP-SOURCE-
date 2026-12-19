import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { buildSandboxExecutionPlan } from "./sandboxExecutionPlan";
import { buildSandboxLifecyclePolicy } from "./sandboxLifecyclePolicy";
import { runApprovedSandboxPlan, type SandboxLifecycleDriver, type SandboxExecEvent } from "./sandboxLifecycleExecutor";
import { createSandboxSnapshotManifest } from "./sandboxSnapshotManifest";
import { runApprovedDependencyBootstrap, type DependencyBootstrapDriver } from "./sandboxDependencyBootstrapExecutor";
import { buildSandboxDependencyBootstrapPlan } from "./sandboxDependencyBootstrapPolicy";

function approvedPlan(
  timeoutSeconds = 30,
  manifest?: ReturnType<typeof snapshotManifest>,
  dependencyPlanHash?: string,
) {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "export const ok = true;" }],
    timeoutSeconds,
    networkPolicy: "deny-all" as const,
    ...(manifest ? { snapshotManifestSha256: manifest.manifestSha256 } : {}),
    ...(dependencyPlanHash ? { dependencyPlanHash } : {}),
  };
  const review = buildSandboxExecutionPlan(input);
  const plan = buildSandboxExecutionPlan({ ...input, approvedPlanHash: review.planHash ?? undefined });
  const reviewedPolicy = buildSandboxLifecyclePolicy(plan, { maxOutputBytes: 128 });
  // Tests explicitly simulate a separately enabled execution gate; production readiness remains false.
  return { plan, policy: { ...reviewedPolicy, executionEnabled: true } };
}


function snapshotManifest() {
  const rawFiles = [
    { path: "package.json", bytes: Buffer.from('{"scripts":{}}') },
    { path: "package-lock.json", bytes: Buffer.from('{"lockfileVersion":3}') },
    { path: "public/icon.png", bytes: new Uint8Array([0, 255, 1, 128]) },
    { path: "src/core/example.ts", bytes: Buffer.from("export const ok = true;") },
  ].map(file => ({
    ...file,
    byteLength: file.bytes.byteLength,
    gitBlobSha: createHash("sha1").update("blob " + file.bytes.byteLength + "\0", "utf8").update(file.bytes).digest("hex"),
    sha256: createHash("sha256").update(file.bytes).digest("hex"),
  }));
  const repository = "owner/repo";
  const commitSha = "a".repeat(40);
  const treeSha = "b".repeat(40);
  const manifestSha256 = createHash("sha256").update(JSON.stringify({
    repository, commitSha, treeSha,
    files: rawFiles.map(({ path, byteLength, sha256, gitBlobSha }) => ({
      path, gitBlobSha, byteLength, sha256,
    })),
  }), "utf8").digest("hex");
  return createSandboxSnapshotManifest({
    repository, commitSha, treeSha, files: rawFiles, manifestSha256,
    totalBytes: rawFiles.reduce((sum, file) => sum + file.byteLength, 0),
  });
}

function mockDriver(overrides: Partial<SandboxLifecycleDriver> = {}) {
  const calls: string[] = [];
  const uploads: Array<{ path: string; bytes: number[] }> = [];
  const driver: SandboxLifecycleDriver = {
    create: async (input) => { calls.push("create:" + input.networkPolicy.type); return { id: "sbx-test-123" }; },
    waitUntilRunning: async () => { calls.push("wait"); },
    upload: async (_id, path, data) => { calls.push("upload:" + path); uploads.push({ path, bytes: [...data] }); },
    exec: async () => {
      calls.push("exec");
      const events: SandboxExecEvent[] = [
        { type: "output", stream: "stdout", data: "ok\n" },
        { type: "exit", exit_code: 0 },
      ];
      return (async function* () { yield* events; })();
    },
    terminate: async () => { calls.push("terminate"); },
    ...overrides,
  };
  return { driver, calls, uploads };
}


test("uses Render's 60-second minimum runtime while preserving the shorter command deadline", async () => {
  const { plan, policy } = approvedPlan(1);
  let sandboxRuntimeTimeout = 0;
  let sandboxIdleTimeout = 0;
  let sandboxPlan = "";
  let command = "";
  const { driver } = mockDriver({
    create: async (input) => {
      sandboxRuntimeTimeout = input.timeoutSeconds;
      sandboxIdleTimeout = input.idleTimeoutSeconds;
      sandboxPlan = input.plan;
      return { id: "sbx-runtime-minimum" };
    },
    exec: async (_id, receivedCommand) => {
      command = receivedCommand;
      return (async function* () {
        yield { type: "exit", exit_code: 0 } as const;
      })();
    },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "completed");
  assert.equal(sandboxRuntimeTimeout, 60);
  assert.equal(sandboxIdleTimeout, 300);
  assert.equal(sandboxPlan, "1c-2g");
  assert.match(command, /^timeout -k 2 1 bash -lc /);
});

test("refuses execution while the lifecycle policy keeps execution disabled", async () => {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "ok" }],
    timeoutSeconds: 30,
    networkPolicy: "deny-all" as const,
  };
  const review = buildSandboxExecutionPlan(input);
  const plan = buildSandboxExecutionPlan({ ...input, approvedPlanHash: review.planHash ?? undefined });
  const policy = buildSandboxLifecyclePolicy(plan);
  const { driver, calls } = mockDriver();
  await assert.rejects(
    runApprovedSandboxPlan({ plan, policy, driver }),
    /execution is not enabled/i,
  );
  assert.deepEqual(calls, []);
});

test("runs approved plan in safe order and always terminates", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver();
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "completed");
  assert.equal(result.cleanup, "terminated");
  assert.equal(result.stdout, "ok\n");
  assert.deepEqual(calls, [
    "create:deny-all",
    "wait",
    "upload:/workspace/src/core/example.ts",
    "exec",
    "terminate",
  ]);
});

test("refuses a plan without exact approval before calling driver", async () => {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "ok" }],
    timeoutSeconds: 30,
    networkPolicy: "deny-all" as const,
  };
  const plan = buildSandboxExecutionPlan(input);
  const policy = buildSandboxLifecyclePolicy(plan);
  const { driver, calls } = mockDriver();
  await assert.rejects(
    runApprovedSandboxPlan({ plan, policy, driver }),
    /explicit approval/i,
  );
  assert.deepEqual(calls, []);
});

test("terminates after startup failure", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    waitUntilRunning: async () => { calls.push("wait"); throw new Error("startup failed"); },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.cleanup, "terminated");
  assert.deepEqual(calls, ["create:deny-all", "wait", "terminate"]);
});

test("terminates after upload failure", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    upload: async () => { calls.push("upload-failed"); throw new Error("upload failed"); },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
  assert.ok(!calls.includes("exec"));
});

test("terminates and reports nonzero command exit", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    exec: async () => (async function* () {
      yield { type: "exit", exit_code: 2 } as const;
    })(),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /exit code 2/);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});

test("terminates and fails closed when output exceeds cap", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    exec: async () => (async function* () {
      yield { type: "output", stream: "stdout", data: "x".repeat(200) } as const;
    })(),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.outputTruncated, true);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});


test("aborts a stalled upload and terminates the sandbox", async () => {
  const { plan, policy: basePolicy } = approvedPlan();
  const policy = { ...basePolicy, limits: { ...basePolicy.limits, operationTimeoutSeconds: 1 } };
  let observedSignal: AbortSignal | undefined;
  const { driver, calls } = mockDriver({
    upload: async (_id, _path, _data, options) => {
      calls.push("upload-stalled");
      observedSignal = options.signal;
      return new Promise((_, reject) => {
        options.signal.addEventListener("abort", () => reject(new Error("upload aborted")), { once: true });
      });
    },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /timed out/i);
  assert.equal(observedSignal?.aborted, true);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});

test("aborts a stalled command stream and terminates the sandbox", async () => {
  const { plan, policy } = approvedPlan(1);
  let observedSignal: AbortSignal | undefined;
  const { driver, calls } = mockDriver({
    exec: async (_id, _command, signal) => {
      calls.push("exec-stalled");
      observedSignal = signal;
      return (async function* () {
        await new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("stream aborted")), { once: true });
        });
      })();
    },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /timed out/i);
  assert.equal(observedSignal?.aborted, true);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});

test("reports cleanup uncertainty without claiming success", async () => {
  const { plan, policy } = approvedPlan();
  const { driver } = mockDriver({
    terminate: async () => { throw new Error("termination unavailable"); },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.cleanup, "unconfirmed");
  assert.match(result.error ?? "", /termination could not be confirmed/i);
});

test("does not upload or run if sandbox creation fails", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    create: async () => { calls.push("create-failed"); throw new Error("create failed"); },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.sandboxId, null);
  assert.deepEqual(calls, ["create-failed"]);
});

test("rejects a mutated approved plan before calling the sandbox driver", async () => {
  const { plan, policy } = approvedPlan();
  assert.throws(() => { plan.files[0].content = "export const compromised = true;"; }, TypeError);
  const { driver, calls } = mockDriver();
  assert.equal(plan.approved, true);
  assert.deepEqual(calls, []);
});

test("rejects mutated commands in an approved plan before calling the driver", async () => {
  const { plan, policy } = approvedPlan();
  assert.throws(() => { plan.request!.commands[0] = "npm run build"; }, TypeError);
  const { driver, calls } = mockDriver();
  assert.equal(plan.request!.commands[0], "npm run test:sandbox-policy");
  assert.deepEqual(calls, []);
});

test("requires the exact verified source manifest before creating a sandbox", async () => {
  const manifest = snapshotManifest();
  const { plan, policy } = approvedPlan(30, manifest);
  const { driver, calls } = mockDriver();
  await assert.rejects(
    runApprovedSandboxPlan({ plan, policy, driver }),
    /exact verified source snapshot bound to the plan/i,
  );
  assert.deepEqual(calls, []);
});

test("uploads the verified full snapshot before overlaying proposal files", async () => {
  const manifest = snapshotManifest();
  const { plan, policy } = approvedPlan(30, manifest);
  const { driver, calls, uploads } = mockDriver();
  const result = await runApprovedSandboxPlan({ plan, policy, driver, snapshotManifest: manifest });
  assert.equal(result.status, "completed");
  assert.deepEqual(calls, [
    "create:deny-all",
    "wait",
    "upload:/workspace/package.json",
    "upload:/workspace/package-lock.json",
    "upload:/workspace/public/icon.png",
    "upload:/workspace/src/core/example.ts",
    "exec",
    "terminate",
  ]);
  assert.deepEqual(uploads.find(file => file.path === "/workspace/public/icon.png")?.bytes, [0, 255, 1, 128]);
});

test("requires an executor-issued dependency snapshot attestation before restore", async () => {
  const { plan, policy } = approvedPlan(30, undefined, "e".repeat(64));
  const { driver, calls } = mockDriver();
  await assert.rejects(
    runApprovedSandboxPlan({
      plan, policy, driver,
      dependencySnapshotAttestation: {
        snapshotId: "snp-forged",
        sandboxGroupId: "grp-forged",
        dependencyPlanHash: "e".repeat(64),
        dependencyFingerprint: "f".repeat(64),
        nodeVersion: "22.24.0",
        npmVersion: "10.9.9",
        bootstrapExitCode: 0,
        networkPolicyDuringInstall: "registry.npmjs.org",
        networkPolicyAfterRestore: "deny-all",
        filesystemSnapshot: true,
        status: "verified",
      },
    }),
    /exact verified dependency filesystem snapshot/i,
  );
  assert.deepEqual(calls, []);
});

test("restores the test sandbox from an executor-issued dependency snapshot with deny-all", async () => {
  const packageJsonContent = JSON.stringify({
    name: "jarvis-lifecycle-test", version: "1.0.0",
    dependencies: { "safe-dep": "1.2.3" },
  });
  const packageLockContent = JSON.stringify({
    name: "jarvis-lifecycle-test", version: "1.0.0", lockfileVersion: 3,
    packages: {
      "": { name: "jarvis-lifecycle-test", version: "1.0.0", dependencies: { "safe-dep": "1.2.3" } },
      "node_modules/safe-dep": {
        version: "1.2.3",
        resolved: "https://registry.npmjs.org/safe-dep/-/safe-dep-1.2.3.tgz",
        integrity: "sha512-QUJDRA==",
      },
    },
  });
  const dependencyPlan = buildSandboxDependencyBootstrapPlan({ packageJsonContent, packageLockContent });
  assert.equal(dependencyPlan.valid, true, dependencyPlan.errors.join("; "));
  const bootstrapDriver: DependencyBootstrapDriver = {
    async create() { return { id: "sbx-bootstrap", sandboxGroupId: "grp-deps" }; },
    async waitUntilRunning() {},
    async upload() {},
    async exec() {
      return (async function* () { yield { type: "exit" as const, exit_code: 0 }; })();
    },
    async captureFilesystemSnapshot() { return { id: "snp-deps", sandboxGroupId: "grp-deps" }; },
    async waitForSnapshot(groupId, snapshotId) {
      return { id: snapshotId, sandboxGroupId: groupId, status: "available" as const };
    },
    async terminate() {},
  };
  const bootstrap = await runApprovedDependencyBootstrap({
    plan: dependencyPlan,
    approvedPlanHash: dependencyPlan.planHash!,
    packageJsonContent,
    packageLockContent,
    driver: bootstrapDriver,
  });
  assert.equal(bootstrap.status, "completed");
  const { plan, policy } = approvedPlan(30, undefined, dependencyPlan.planHash!);
  let createInput: Parameters<SandboxLifecycleDriver["create"]>[0] | undefined;
  const { driver, calls } = mockDriver({
    create: async input => {
      createInput = input;
      calls.push("create:" + input.networkPolicy.type);
      return { id: "sbx-test-restore" };
    },
  });
  const result = await runApprovedSandboxPlan({
    plan, policy, driver,
    dependencySnapshotAttestation: bootstrap.attestation!,
  });
  assert.equal(result.status, "completed");
  assert.equal(createInput?.snapshotId, "snp-deps");
  assert.equal(createInput?.sandboxGroupId, "grp-deps");
  assert.deepEqual(createInput?.networkPolicy, { type: "deny-all" });
});
