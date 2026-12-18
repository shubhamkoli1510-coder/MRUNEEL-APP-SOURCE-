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
  assert.throws(() => configureSelfImprovement({
    diagnostics: { async collect() { return []; } },
    sources: { async read() { return []; } },
    proposer: { async propose() { throw new Error("unused"); } },
    validator: { async validate() { throw new Error("unused"); } },
  }), undefined);
});

test("runs the engine only after all adapters are configured", async () => {
  resetSelfImprovementForTests();
  const dispose = configureSelfImprovement({
    diagnostics: { async collect() { return []; } },
    sources: { async read() { return []; } },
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
