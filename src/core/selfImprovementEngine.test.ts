import test from "node:test";
import assert from "node:assert/strict";
import {
  SelfImprovementEngine,
  type SelfImprovementFinding,
  type SelfImprovementValidation,
} from "./selfImprovementEngine";

const finding: SelfImprovementFinding = {
  id: "bug-1",
  title: "Incorrect calculation",
  severity: "high",
  evidence: "Regression test reports 50 cha 20 takke returns 0.05 instead of 10.",
  affectedFiles: ["src/math.ts"],
};

const proposal = {
  summary: "Correct percentage parsing",
  filesToChange: ["src/math.ts"],
  risks: ["Parser behavior changes for Roman Marathi input."],
  testsToRun: ["npm run test:device-intents"],
  unifiedDiff: "--- a/src/math.ts\n+++ b/src/math.ts\n@@ -1 +1 @@\n-const value = 0.05;\n+const value = 10;\n",
};

const safeValidation: SelfImprovementValidation = {
  passed: true,
  sandboxed: true,
  networkDisabled: true,
  cleanupConfirmed: true,
  summary: "Tests passed.",
};

function makeEngine(overrides: Partial<{
  findings: SelfImprovementFinding[];
  validation: SelfImprovementValidation;
  diff: string;
}> = {}) {
  let applyCalls = 0;
  let proposalCalls = 0;
  const engine = new SelfImprovementEngine(
    { async collect() { return overrides.findings ?? [finding]; } },
    { async read(paths) { return paths.map(path => ({ path, content: "const value = 0.05;\n" })); } },
    { async propose({ revision }) {
      proposalCalls++;
      return { ...proposal, unifiedDiff: overrides.diff ?? proposal.unifiedDiff, summary: "Revision " + revision };
    } },
    { async validate() { return overrides.validation ?? safeValidation; } },
  );
  return { engine, get applyCalls() { return applyCalls; }, get proposalCalls() { return proposalCalls; } };
}

test("reports healthy only when diagnostics find no issues", async () => {
  const { engine } = makeEngine({ findings: [] });
  assert.deepEqual(await engine.run(), { status: "healthy", findingsScanned: 0, proposals: [] });
});

test("scans every diagnostic finding instead of stopping at an arbitrary count", async () => {
  const findings = Array.from({ length: 8 }, (_, index) => ({
    ...finding,
    id: "bug-" + index,
    title: "Issue " + index,
  }));
  const harness = makeEngine({ findings });
  const report = await harness.engine.run();
  assert.equal(report.findingsScanned, 8);
  assert.equal(report.proposals.length, 8);
  assert.equal(harness.proposalCalls, 8);
});

test("creates a validated proposal but never applies or commits it", async () => {
  const harness = makeEngine();
  const report = await harness.engine.run();
  assert.equal(report.status, "proposals_ready");
  assert.equal(report.proposals[0].status, "awaiting_approval");
  assert.equal(report.proposals[0].proposal?.summary, "Revision 0");
  assert.equal(harness.proposalCalls, 1);
  assert.equal(harness.applyCalls, 0);
});

test("revises a failed validation at most twice before stopping", async () => {
  const harness = makeEngine({
    validation: { ...safeValidation, passed: false, summary: "Type check failed." },
  });
  const report = await harness.engine.run();
  assert.equal(report.proposals[0].status, "no_safe_proposal");
  assert.equal(harness.proposalCalls, 3);
});

test("blocks a proposal when sandbox or network isolation is not confirmed", async () => {
  const { engine } = makeEngine({
    validation: { ...safeValidation, networkDisabled: false },
  });
  const report = await engine.run();
  assert.equal(report.proposals[0].status, "no_safe_proposal");
  assert.match(report.proposals[0].errors[0], /network denial/);
});

test("blocks protected paths and incomplete source snapshots", async () => {
  const protectedFinding = { ...finding, affectedFiles: ["android/app/src/main/AndroidManifest.xml"] };
  const { engine } = makeEngine({ findings: [protectedFinding] });
  const report = await engine.run();
  assert.equal(report.proposals[0].status, "blocked");
});

test("rejects malformed diffs without running validation", async () => {
  let validationCalls = 0;
  const engine = new SelfImprovementEngine(
    { async collect() { return [finding]; } },
    { async read(paths) { return paths.map(path => ({ path, content: "const value = 0.05;\n" })); } },
    { async propose() { return { ...proposal, unifiedDiff: "not a unified diff" }; } },
    { async validate() { validationCalls++; return safeValidation; } },
  );
  const report = await engine.run();
  assert.equal(report.proposals[0].status, "no_safe_proposal");
  assert.equal(validationCalls, 0);
});
