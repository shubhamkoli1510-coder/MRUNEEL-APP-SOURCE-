import test from "node:test";
import assert from "node:assert/strict";
import { buildSandboxExecutionPlan } from "./sandboxExecutionPlan";
import { buildSandboxLifecyclePolicy } from "./sandboxLifecyclePolicy";
import { runApprovedSandboxPlan, type SandboxLifecycleDriver, type SandboxExecEvent } from "./sandboxLifecycleExecutor";

function approvedPlan() {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "export const ok = true;" }],
    timeoutSeconds: 30,
    networkPolicy: "deny-all" as const,
  };
  const review = buildSandboxExecutionPlan(input);
  const plan = buildSandboxExecutionPlan({ ...input, approvedPlanHash: review.planHash ?? undefined });
  const reviewedPolicy = buildSandboxLifecyclePolicy(plan, { maxOutputBytes: 128 });
  // Tests explicitly simulate a separately enabled execution gate; production readiness remains false.
  return { plan, policy: { ...reviewedPolicy, executionEnabled: true } };
}

function mockDriver(overrides: Partial<SandboxLifecycleDriver> = {}) {
  const calls: string[] = [];
  const driver: SandboxLifecycleDriver = {
    create: async (input) => { calls.push("create:" + input.networkPolicy.type); return { id: "sbx-test-123" }; },
    waitUntilRunning: async () => { calls.push("wait"); },
    upload: async (_id, path) => { calls.push("upload:" + path); },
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
  return { driver, calls };
}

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


test("times out stalled command event streams and still terminates", async () => {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "ok" }],
    timeoutSeconds: 1,
    networkPolicy: "deny-all" as const,
  };
  const review = buildSandboxExecutionPlan(input);
  const plan = buildSandboxExecutionPlan({ ...input, approvedPlanHash: review.planHash ?? undefined });
  const reviewedPolicy = buildSandboxLifecyclePolicy(plan);
  const policy = { ...reviewedPolicy, executionEnabled: true };
  const { driver, calls } = mockDriver({
    exec: async () => (async function* () { await new Promise<void>(() => {}); })(),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /event stream timed out/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});


test("fails closed on duplicate or post-exit sandbox events", async () => {
  const { plan, policy } = approvedPlan();
  const cases: SandboxExecEvent[][] = [
    [{ type: "exit", exit_code: 0 }, { type: "exit", exit_code: 0 }],
    [{ type: "exit", exit_code: 0 }, { type: "output", stream: "stdout", data: "late" }],
  ];
  for (const events of cases) {
    const { driver, calls } = mockDriver({
      exec: async () => (async function* () { yield* events; })(),
    });
    const result = await runApprovedSandboxPlan({ plan, policy, driver });
    assert.equal(result.status, "failed");
    assert.match(result.error ?? "", /event after its exit/i);
    assert.equal(result.cleanup, "terminated");
    assert.ok(calls.includes("terminate"));
  }
});

test("rejects malformed sandbox output and exit events", async () => {
  const { plan, policy } = approvedPlan();
  const cases = [
    [{ type: "output", stream: "bogus", data: "x" }],
    [{ type: "output", stream: "stdout", data: 123 }],
    [{ type: "exit", exit_code: 1.5 }],
  ];
  for (const events of cases) {
    const { driver, calls } = mockDriver({
      exec: async () => (async function* () { yield* events as any; })(),
    });
    const result = await runApprovedSandboxPlan({ plan, policy, driver });
    assert.equal(result.status, "failed");
    assert.match(result.error ?? "", /malformed output|invalid exit code/i);
    assert.equal(result.cleanup, "terminated");
    assert.ok(calls.includes("terminate"));
  }
});


test("rejects unknown sandbox event types", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    exec: async () => (async function* () { yield { type: "heartbeat" } as any; })(),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /unknown event type/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});

test("closes the sandbox event iterator after malformed events", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        return {
          next: async () => ({ done: false, value: { type: "invalid" } as any }),
          return: async () => {
            calls.push("iterator-return");
            return { done: true, value: undefined };
          },
        };
      },
    }),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /unknown event type/i);
  assert.ok(calls.includes("iterator-return"));
  assert.equal(result.cleanup, "terminated");
});


test("bounds a stalled upload and still terminates sandbox", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = { ...originalPolicy, limits: { ...originalPolicy.limits, startupTimeoutSeconds: 1 } };
  const { driver, calls } = mockDriver({
    upload: async () => new Promise<unknown>(() => {}),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /file upload timed out/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
  assert.ok(!calls.includes("exec"));
});

test("bounds stalled sandbox command setup and still terminates", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = { ...originalPolicy, limits: { ...originalPolicy.limits, startupTimeoutSeconds: 1 } };
  const { driver, calls } = mockDriver({
    exec: async () => new Promise<AsyncIterable<SandboxExecEvent>>(() => {}),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /command setup timed out/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});


test("bounds stalled startup readiness and terminates", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = { ...originalPolicy, limits: { ...originalPolicy.limits, startupTimeoutSeconds: 1 } };
  const { driver, calls } = mockDriver({
    waitUntilRunning: async () => new Promise<unknown>(() => {}),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /startup timed out/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
  assert.ok(!calls.some((call) => call.startsWith("upload:")));
});

test("bounds stalled sandbox creation before an ID is available", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = { ...originalPolicy, limits: { ...originalPolicy.limits, startupTimeoutSeconds: 1 } };
  const { driver, calls } = mockDriver({
    create: async () => new Promise<{ id: string }>(() => {}),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /sandbox creation timed out/i);
  assert.equal(result.sandboxId, null);
  assert.equal(result.cleanup, "not-needed");
  assert.ok(!calls.includes("waitUntilRunning"));
  assert.ok(!calls.includes("terminate"));
});


test("enforces cumulative command event-stream deadline despite periodic events", async () => {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "ok" }],
    timeoutSeconds: 1,
    networkPolicy: "deny-all" as const,
  };
  const review = buildSandboxExecutionPlan(input);
  const plan = buildSandboxExecutionPlan({ ...input, approvedPlanHash: review.planHash ?? undefined });
  const reviewedPolicy = buildSandboxLifecyclePolicy(plan);
  const policy = { ...reviewedPolicy, executionEnabled: true };
  const { driver, calls } = mockDriver({
    exec: async () => (async function* () {
      await new Promise((resolve) => setTimeout(resolve, 900));
      yield { type: "output", stream: "stdout", data: "tick" } as const;
      await new Promise((resolve) => setTimeout(resolve, 900));
      yield { type: "output", stream: "stdout", data: "tock" } as const;
      await new Promise((resolve) => setTimeout(resolve, 900));
      yield { type: "output", stream: "stdout", data: "tick again" } as const;
      await new Promise((resolve) => setTimeout(resolve, 900));
      yield { type: "output", stream: "stdout", data: "never on time" } as const;
    })(),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /event stream timed out/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});


test("bounds a stalled iterator cleanup and still terminates sandbox", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = {
    ...originalPolicy,
    limits: { ...originalPolicy.limits, cleanupTimeoutSeconds: 1 },
  };
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        return {
          next: async () => ({ done: false, value: { type: "invalid" } as any }),
          return: async () => new Promise<IteratorResult<SandboxExecEvent>>(() => {}),
        };
      },
    }),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /unknown event type/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});


test("closes iterator after stalled next() deadline and terminates sandbox", async () => {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "ok" }],
    timeoutSeconds: 1,
    networkPolicy: "deny-all" as const,
  };
  const review = buildSandboxExecutionPlan(input);
  const plan = buildSandboxExecutionPlan({ ...input, approvedPlanHash: review.planHash ?? undefined });
  const reviewedPolicy = buildSandboxLifecyclePolicy(plan);
  const policy = { ...reviewedPolicy, executionEnabled: true };
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        return {
          next: async () => new Promise<IteratorResult<SandboxExecEvent>>(() => {}),
          return: async () => {
            calls.push("iterator-return-after-timeout");
            return { done: true, value: undefined };
          },
        };
      },
    }),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /event stream timed out/i);
  assert.ok(calls.includes("iterator-return-after-timeout"));
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});


test("bounds stalled iterator cleanup after event-stream timeout and terminates sandbox", async () => {
  const input = {
    commands: ["npm run test:sandbox-policy"],
    files: [{ path: "src/core/example.ts", content: "ok" }],
    timeoutSeconds: 1,
    networkPolicy: "deny-all" as const,
  };
  const review = buildSandboxExecutionPlan(input);
  const plan = buildSandboxExecutionPlan({ ...input, approvedPlanHash: review.planHash ?? undefined });
  const reviewedPolicy = buildSandboxLifecyclePolicy(plan);
  const policy = { ...reviewedPolicy, executionEnabled: true };
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        return {
          next: async () => new Promise<IteratorResult<SandboxExecEvent>>(() => {}),
          return: async () => new Promise<IteratorResult<SandboxExecEvent>>(() => {}),
        };
      },
    }),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /event stream timed out/i);
  assert.match(result.error ?? "", /iterator cleanup could not be confirmed/i);
  assert.equal(result.cleanup, "terminated");
  assert.ok(calls.includes("terminate"));
});


test("reports termination as unconfirmed when terminate call stalls beyond cleanup deadline", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = {
    ...originalPolicy,
    limits: { ...originalPolicy.limits, cleanupTimeoutSeconds: 1 },
  };
  const { driver, calls } = mockDriver({
    terminate: async () => { calls.push("terminate"); return new Promise<unknown>(() => {}); },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.cleanup, "unconfirmed");
  assert.match(result.error ?? "", /termination could not be confirmed/i);
  assert.ok(calls.includes("terminate"));
});


test("preserves the primary failure and unconfirmed cleanup recovery warning", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = {
    ...originalPolicy,
    limits: { ...originalPolicy.limits, cleanupTimeoutSeconds: 1 },
  };
  const { driver, calls } = mockDriver({
    exec: async () => (async function* () { yield { type: "invalid" } as any; })(),
    terminate: async () => { calls.push("terminate"); return new Promise<unknown>(() => {}); },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.cleanup, "unconfirmed");
  assert.match(result.error ?? "", /unknown event type/i);
  assert.match(result.error ?? "", /termination could not be confirmed/i);
  assert.match(result.error ?? "", /retain the Sandbox ID for recovery/i);
  assert.ok(calls.includes("terminate"));
});


test("preserves primary failure and both cleanup recovery warnings", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = {
    ...originalPolicy,
    limits: { ...originalPolicy.limits, cleanupTimeoutSeconds: 1 },
  };
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        return {
          next: async () => ({ done: false, value: { type: "invalid" } as any }),
          return: async () => {
            calls.push("iterator-return-throws");
            throw new Error("iterator cleanup broke");
          },
        };
      },
    }),
    terminate: async () => {
      calls.push("terminate-stalls");
      return new Promise<unknown>(() => {});
    },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.equal(result.cleanup, "unconfirmed");
  assert.match(result.error ?? "", /unknown event type/i);
  assert.match(result.error ?? "", /iterator cleanup could not be confirmed/i);
  assert.match(result.error ?? "", /termination could not be confirmed/i);
  assert.match(result.error ?? "", /retain the Sandbox ID for recovery/i);
  assert.ok(calls.includes("iterator-return-throws"));
  assert.ok(calls.includes("terminate-stalls"));
});


test("reports iterator cleanup warning after verified command success and confirmed sandbox termination", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        let emitted = false;
        return {
          next: async () => {
            if (emitted) return { done: true, value: undefined };
            emitted = true;
            return { done: false, value: { type: "exit", exit_code: 0 } as const };
          },
          return: async () => {
            calls.push("iterator-return-throws-after-exit");
            throw new Error("iterator cleanup failed after exit");
          },
        };
      },
    }),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.exitCodes, [0]);
  assert.equal(result.cleanup, "terminated");
  assert.match(result.error ?? "", /iterator cleanup could not be confirmed/i);
  assert.ok(calls.includes("iterator-return-throws-after-exit"));
  assert.ok(calls.includes("terminate"));
});


test("fails status when successful command has iterator and sandbox cleanup unconfirmed warnings", async () => {
  const { plan, policy: originalPolicy } = approvedPlan();
  const policy = {
    ...originalPolicy,
    limits: { ...originalPolicy.limits, cleanupTimeoutSeconds: 1 },
  };
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        let emitted = false;
        return {
          next: async () => {
            if (emitted) return { done: true, value: undefined };
            emitted = true;
            return { done: false, value: { type: "exit", exit_code: 0 } as const };
          },
          return: async () => {
            calls.push("iterator-return-throws-after-success");
            throw new Error("iterator cleanup failed");
          },
        };
      },
    }),
    terminate: async () => {
      calls.push("terminate-stalls-after-success");
      return new Promise<unknown>(() => {});
    },
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "failed");
  assert.deepEqual(result.exitCodes, [0]);
  assert.equal(result.cleanup, "unconfirmed");
  assert.match(result.error ?? "", /iterator cleanup could not be confirmed/i);
  assert.match(result.error ?? "", /termination could not be confirmed/i);
  assert.match(result.error ?? "", /retain the Sandbox ID for recovery/i);
  assert.ok(calls.includes("iterator-return-throws-after-success"));
  assert.ok(calls.includes("terminate-stalls-after-success"));
});


test("flags iterator return that resolves without confirming completion", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        let emitted = false;
        return {
          next: async () => {
            if (emitted) return { done: true, value: undefined };
            emitted = true;
            return { done: false, value: { type: "exit", exit_code: 0 } as const };
          },
          return: async () => {
            calls.push("iterator-return-incomplete");
            return { done: false, value: undefined };
          },
        };
      },
    }),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.exitCodes, [0]);
  assert.equal(result.cleanup, "terminated");
  assert.match(result.error ?? "", /iterator cleanup could not be confirmed/i);
  assert.ok(calls.includes("iterator-return-incomplete"));
  assert.ok(calls.includes("terminate"));
});


test("reports iterator cleanup warning when reading the return method throws", async () => {
  const { plan, policy } = approvedPlan();
  const { driver, calls } = mockDriver({
    exec: async () => ({
      [Symbol.asyncIterator]() {
        let emitted = false;
        const iterator = {
          next: async () => {
            if (emitted) return { done: true, value: undefined };
            emitted = true;
            return { done: false, value: { type: "exit", exit_code: 0 } as const };
          },
          get return(): (value?: any) => Promise<IteratorResult<{ readonly type: "exit"; readonly exit_code: 0 }, any>> {
            calls.push("iterator-return-getter-throws");
            throw new Error("iterator return getter failed");
          },
        };
        return iterator;
      },
    }),
  });
  const result = await runApprovedSandboxPlan({ plan, policy, driver });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.exitCodes, [0]);
  assert.equal(result.cleanup, "terminated");
  assert.match(result.error ?? "", /iterator cleanup could not be confirmed/i);
  assert.ok(calls.includes("iterator-return-getter-throws"));
  assert.ok(calls.includes("terminate"));
});
