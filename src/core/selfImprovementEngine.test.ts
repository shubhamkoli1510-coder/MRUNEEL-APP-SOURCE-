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
  planHash: "a".repeat(64),
  summary: "Tests passed.",
};

function makeEngine(overrides: Partial<{
  findings: SelfImprovementFinding[];
  validation: SelfImprovementValidation;
  diff: string;
  sourceFiles: Array<{ path: string; content: string }>;
}> = {}) {
  let validationCalls = 0;
  let proposalCalls = 0;
  const engine = new SelfImprovementEngine(
    { async collect() { return overrides.findings ?? [finding]; } },
    { async read(paths) { return { ref: "c".repeat(40), files: overrides.sourceFiles ?? paths.map(path => ({ path, content: "const value = 0.05;\n" })) }; } },
    { async propose({ revision }) {
      proposalCalls++;
      return { ...proposal, unifiedDiff: overrides.diff ?? proposal.unifiedDiff, summary: "Revision " + revision };
    } },
    { async validate({ approvedPlanHash }) {
      validationCalls++;
      return { ...(overrides.validation ?? safeValidation), planHash: overrides.validation?.planHash ?? approvedPlanHash };
    } },
  );
  return {
    engine,
    get validationCalls() { return validationCalls; },
    get proposalCalls() { return proposalCalls; },
  };
}

test("reports healthy only when diagnostics find no issues", async () => {
  const { engine } = makeEngine({ findings: [] });
  assert.deepEqual(await engine.run(), { status: "healthy", findingsScanned: 0, proposals: [] });
});

test("scans every diagnostic finding and prepares proposals without running sandbox tests", async () => {
  const findings = Array.from({ length: 8 }, (_, index) => ({
    ...finding,
    id: "bug-" + index,
    title: "Issue " + index,
  }));
  const harness = makeEngine({ findings });
  const report = await harness.engine.run();
  assert.equal(report.findingsScanned, 8);
  assert.equal(report.proposals.length, 8);
  assert.equal(report.proposals[0].status, "awaiting_sandbox_approval");
  assert.equal(report.proposals[0].sourceRef, "c".repeat(40));
  assert.equal(harness.proposalCalls, 8);
  assert.equal(harness.validationCalls, 0);
});

test("caps findings processed in one run", async () => {
  const findings = Array.from({ length: 30 }, (_, index) => ({
    ...finding,
    id: "bounded-" + index,
  }));
  const harness = makeEngine({ findings });
  const report = await harness.engine.run();
  assert.equal(report.findingsScanned, 25);
  assert.equal(report.proposals.length, 25);
  assert.equal(harness.proposalCalls, 25);
});

test("blocks malformed diagnostic metadata before reading source", async () => {
  const malformed = { ...finding, id: 42 } as unknown as SelfImprovementFinding;
  const harness = makeEngine({ findings: [malformed] });
  const report = await harness.engine.run();
  assert.equal(report.proposals[0].status, "blocked");
  assert.equal(harness.proposalCalls, 0);
});

test("requires explicit approval hash before sandbox validation", async () => {
  const harness = makeEngine();
  const report = await harness.engine.run();
  const prepared = report.proposals[0];
  assert.equal(prepared.status, "awaiting_sandbox_approval");
  const blocked = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "",
  });
  assert.equal(blocked.status, "blocked");
  assert.equal(harness.validationCalls, 0);
});

test("validates only the explicitly approved exact plan and then awaits patch approval", async () => {
  const harness = makeEngine();
  const report = await harness.engine.run();
  const prepared = report.proposals[0];
  const validated = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(validated.status, "awaiting_approval");
  assert.equal(validated.validation?.planHash, "a".repeat(64));
  assert.equal(harness.validationCalls, 1);
});

test("does not allow replaying the same prepared proposal after validation", async () => {
  const harness = makeEngine();
  const prepared = (await harness.engine.run()).proposals[0];
  const first = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(first.status, "awaiting_approval");
  prepared.status = "awaiting_sandbox_approval";
  const replay = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(replay.status, "blocked");
  assert.equal(harness.validationCalls, 1);
});

test("rejects a copied or caller-forged prepared proposal object", async () => {
  const harness = makeEngine();
  const prepared = (await harness.engine.run()).proposals[0];
  const forged = { ...prepared };
  const validated = await harness.engine.validateApprovedProposal({
    prepared: forged,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(validated.status, "blocked");
  assert.match(validated.errors[0], /complete, unchanged proposal/);
  assert.equal(harness.validationCalls, 0);
});

test("blocks mutation of a prepared proposal before sandbox validation", async () => {
  const harness = makeEngine();
  const prepared = (await harness.engine.run()).proposals[0];
  assert.throws(() => {
    prepared.finding.title = "caller changed the diagnostic";
  }, TypeError);
  const validated = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(validated.status, "awaiting_approval");
  assert.equal(harness.validationCalls, 1);
});

test("blocks a sandbox result whose plan hash differs from the approved hash", async () => {
  const harness = makeEngine({
    validation: { ...safeValidation, planHash: "b".repeat(64) },
  });
  const prepared = (await harness.engine.run()).proposals[0];
  const validated = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(validated.status, "blocked");
  assert.match(validated.errors[0], /did not match/);
});

test("blocks a proposal when sandbox or network isolation is not confirmed", async () => {
  const harness = makeEngine({
    validation: { ...safeValidation, networkDisabled: false },
  });
  const prepared = (await harness.engine.run()).proposals[0];
  const validated = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(validated.status, "blocked");
  assert.match(validated.errors[0], /network denial/);
});

test("blocks malformed validator booleans instead of trusting truthy values", async () => {
  const malformed = {
    ...safeValidation,
    sandboxed: "yes",
    networkDisabled: "yes",
    cleanupConfirmed: "yes",
  } as unknown as SelfImprovementValidation;
  const harness = makeEngine({ validation: malformed });
  const prepared = (await harness.engine.run()).proposals[0];
  const validated = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(validated.status, "blocked");
  assert.match(validated.errors[0], /malformed validation result/);
});

test("does not treat a truthy non-boolean pass value as successful tests", async () => {
  const malformed = {
    ...safeValidation,
    passed: "true",
  } as unknown as SelfImprovementValidation;
  const harness = makeEngine({ validation: malformed });
  const prepared = (await harness.engine.run()).proposals[0];
  const validated = await harness.engine.validateApprovedProposal({
    prepared,
    approvedPlanHash: "a".repeat(64),
  });
  assert.equal(validated.status, "blocked");
});

test("blocks protected paths and incomplete source snapshots", async () => {
  const protectedFinding = { ...finding, affectedFiles: ["android/app/src/main/AndroidManifest.xml"] };
  const { engine } = makeEngine({ findings: [protectedFinding] });
  const report = await engine.run();
  assert.equal(report.proposals[0].status, "blocked");
});

test("blocks sensitive source paths before reading them or sending them to the proposer", async () => {
  let sourceReads = 0;
  let proposalCalls = 0;
  const sensitiveFinding = { ...finding, affectedFiles: ["src/core/credentials.ts"] };
  const engine = new SelfImprovementEngine(
    { async collect() { return [sensitiveFinding]; } },
    { async read() {
      sourceReads++;
      return { ref: "c".repeat(40), files: [{ path: "src/core/credentials.ts", content: "const credential = 'private';" }] };
    } },
    { async propose() { proposalCalls++; return proposal; } },
    { async validate({ approvedPlanHash }) {
      return { ...safeValidation, planHash: approvedPlanHash };
    } },
  );
  const report = await engine.run();
  assert.equal(report.proposals[0].status, "blocked");
  assert.equal(sourceReads, 0);
  assert.equal(proposalCalls, 0);
});

test("blocks duplicate or out-of-order source snapshots returned by the reader", async () => {
  const harness = makeEngine({
    findings: [{ ...finding, affectedFiles: ["src/math.ts", "src/format.ts"] }],
    sourceFiles: [
      { path: "src/math.ts", content: "const value = 0.05;\n" },
      { path: "src/math.ts", content: "const format = true;\n" },
    ],
  });
  const report = await harness.engine.run();
  assert.equal(report.proposals[0].status, "blocked");
  assert.match(report.proposals[0].errors[0], /incomplete, unexpected, empty/);
  assert.equal(harness.proposalCalls, 0);
});

test("rejects malformed diffs without running validation", async () => {
  const harness = makeEngine({ diff: "not a unified diff" });
  const report = await harness.engine.run();
  assert.equal(report.proposals[0].status, "no_safe_proposal");
  assert.equal(harness.validationCalls, 0);
});


test("prevents proposer adapters from mutating diagnostic and source snapshots", async () => {
  const originalFinding = { ...finding, affectedFiles: [...finding.affectedFiles] };
  const originalSource = "const value = 0.05;\\n";
  const engine = new SelfImprovementEngine(
    { async collect() { return [originalFinding]; } },
    { async read(paths) { return { ref: "c".repeat(40), files: paths.map(path => ({ path, content: originalSource })) }; } },
    { async propose({ finding: inputFinding, sourceFiles }) {
      (inputFinding as any).title = "tampered";
      (sourceFiles[0] as any).content = "tampered";
      return proposal;
    } },
    { async validate({ approvedPlanHash }) {
      return { ...safeValidation, planHash: approvedPlanHash };
    } },
  );
  const report = await engine.run();
  assert.equal(report.proposals[0].status, "no_safe_proposal");
  assert.equal(originalFinding.title, finding.title);
  assert.deepEqual(originalFinding.affectedFiles, finding.affectedFiles);
});


test("prioritizes critical and high severity findings before the per-run cap", async () => {
  const lowFindings = Array.from({ length: 30 }, (_, index) => ({
    ...finding,
    id: "low-" + index,
    title: "Low issue " + index,
    severity: "low" as const,
  }));
  const critical = { ...finding, id: "critical-regression", title: "Critical regression", severity: "critical" as const };
  const high = { ...finding, id: "high-regression", title: "High regression", severity: "high" as const };
  const harness = makeEngine({ findings: [...lowFindings, critical, high] });
  const report = await harness.engine.run();
  assert.equal(report.findingsScanned, 25);
  assert.equal(report.proposals[0].finding.id, "critical-regression");
  assert.equal(report.proposals[1].finding.id, "high-regression");
});
