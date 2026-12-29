import test from "node:test";
import assert from "node:assert/strict";
import {
  configureSelfImprovement,
  resetSelfImprovementForTests,
  runSelfImprovement,
} from "./selfImprovementRuntime";

test("fails closed when trusted adapters are not configured", async () => {
  resetSelfImprovementForTests();
  const result = await runSelfImprovement();
  assert.equal(result.available, false);
  if (!result.available) {
    assert.match(result.reason, /not configured/);
    assert.match(result.reason, /No source files were read/);
  }
});

test("requires all adapters before enabling the engine", () => {
  resetSelfImprovementForTests();
  assert.throws(() => configureSelfImprovement(null as never), /All self-improvement adapters are required/);
});

test("runs the engine only after all adapters are configured", async () => {
  resetSelfImprovementForTests();
  const dispose = configureSelfImprovement({
    diagnostics: { async collect() { return []; } },
    sources: { async read() { return { ref: "c".repeat(40), files: [] }; } },
    proposer: { async propose() { throw new Error("unused"); } },
    validator: { async validate() { throw new Error("unused"); } },
  });
  try {
    const result = await runSelfImprovement();
    assert.equal(result.available, true);
    if (result.available) assert.equal(result.report.status, "healthy");
  } finally {
    dispose();
  }
  const afterDispose = await runSelfImprovement();
  assert.equal(afterDispose.available, false);
});

test("rejects overlapping scans without invoking diagnostics twice", async () => {
  resetSelfImprovementForTests();
  let releaseDiagnostics!: () => void;
  let diagnosticsCalls = 0;
  const diagnosticsGate = new Promise<void>(resolve => { releaseDiagnostics = resolve; });
  const dispose = configureSelfImprovement({
    diagnostics: {
      async collect() {
        diagnosticsCalls++;
        await diagnosticsGate;
        return [];
      },
    },
    sources: { async read() { throw new Error("unused"); } },
    proposer: { async propose() { throw new Error("unused"); } },
    validator: { async validate() { throw new Error("unused"); } },
  });
  try {
    const firstRun = runSelfImprovement();
    const overlappingRun = await runSelfImprovement();
    assert.equal(overlappingRun.available, false);
    if (!overlappingRun.available) assert.match(overlappingRun.reason, /already running/);
    assert.equal(diagnosticsCalls, 1);
    releaseDiagnostics();
    const firstResult = await firstRun;
    assert.equal(firstResult.available, true);
    const nextRun = await runSelfImprovement();
    assert.equal(nextRun.available, true);
    assert.equal(diagnosticsCalls, 2);
  } finally {
    releaseDiagnostics();
    dispose();
    resetSelfImprovementForTests();
  }
});

test("releases the scan lock after an adapter failure", async () => {
  resetSelfImprovementForTests();
  let calls = 0;
  const dispose = configureSelfImprovement({
    diagnostics: {
      async collect() {
        calls++;
        if (calls === 1) throw new Error("diagnostics unavailable");
        return [];
      },
    },
    sources: { async read() { throw new Error("unused"); } },
    proposer: { async propose() { throw new Error("unused"); } },
    validator: { async validate() { throw new Error("unused"); } },
  });
  try {
    await assert.rejects(runSelfImprovement(), /diagnostics unavailable/);
    const retry = await runSelfImprovement();
    assert.equal(retry.available, true);
    assert.equal(calls, 2);
  } finally {
    dispose();
    resetSelfImprovementForTests();
  }
});
