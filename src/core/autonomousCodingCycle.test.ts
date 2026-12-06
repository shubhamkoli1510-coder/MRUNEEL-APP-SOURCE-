import test from "node:test";
import assert from "node:assert/strict";
import { runAutonomousCodingCycle } from "./autonomousCodingCycle";

test("does not invoke a generator or sandbox when there is no improvement evidence", async () => {
  let generatorCalls = 0;
  let driverCalls = 0;
  const result = await runAutonomousCodingCycle({
    evidence: [],
    sourceFiles: [{ path: "src/core/example.ts", content: "export const value = 1;\n" }],
    generateText: async () => { generatorCalls++; return "{}"; },
    driver: {
      create: async () => { driverCalls++; return { id: "sandbox" }; },
      waitUntilRunning: async () => { driverCalls++; },
      upload: async () => { driverCalls++; },
      exec: async () => { driverCalls++; return (async function* () {})(); },
      terminate: async () => { driverCalls++; },
    },
  });
  assert.equal(result.status, "no-candidate");
  assert.equal(result.proposalStatus, "no-candidate");
  assert.equal(result.sourceFilesChanged, false);
  assert.equal(result.liveApplyEnabled, false);
  assert.equal(result.repositoryMutated, false);
  assert.equal(generatorCalls, 0);
  assert.equal(driverCalls, 0);
});

test("reports proposal generation failure without creating a sandbox", async () => {
  let driverCalls = 0;
  const result = await runAutonomousCodingCycle({
    evidence: [{
      kind: "test_failure",
      area: "reliability",
      summary: "Retry handling fails after a timeout",
      frequency: 3,
      impact: 5,
      confidence: 5,
    }],
    sourceFiles: [{ path: "src/core/example.ts", content: "export const value = 1;\n" }],
    generateText: async () => "not valid JSON",
    driver: {
      create: async () => { driverCalls++; return { id: "sandbox" }; },
      waitUntilRunning: async () => { driverCalls++; },
      upload: async () => { driverCalls++; },
      exec: async () => { driverCalls++; return (async function* () {})(); },
      terminate: async () => { driverCalls++; },
    },
  });
  assert.equal(result.status, "proposal-failed");
  assert.equal(result.proposalStatus, "failed");
  assert.equal(result.sourceFilesChanged, false);
  assert.equal(driverCalls, 0);
});


test("generates a validated proposal and runs the bounded sandbox without live apply", async () => {
  const calls: string[] = [];
  const source = "export const retry = 1;\n";
  const response = {
    summary: "Correct the retry boundary.",
    risks: ["Retry behavior changes for this case."],
    filesToChange: ["src/core/retry.ts"],
    testsToRun: ["npm run test:decision"],
    unifiedDiff: [
      "--- a/src/core/retry.ts",
      "+++ b/src/core/retry.ts",
      "@@ -1,1 +1,1 @@",
      "-export const retry = 1;",
      "+export const retry = 2;",
    ].join("\n"),
  };
  const result = await runAutonomousCodingCycle({
    evidence: [{
      kind: "test_failure",
      area: "reliability",
      summary: "Retry handling fails after a timeout",
      frequency: 3,
      impact: 5,
      confidence: 5,
    }],
    sourceFiles: [{ path: "src/core/retry.ts", content: source }],
    workspaceFiles: [{ path: "package.json", content: JSON.stringify({ scripts: { "test:decision": "tsx --test" } }) }],
    generateText: async () => JSON.stringify(response),
    driver: {
      create: async () => { calls.push("create"); return { id: "cycle-sandbox" }; },
      waitUntilRunning: async () => { calls.push("wait"); },
      upload: async (_id, path) => { calls.push("upload:" + path); },
      exec: async () => {
        calls.push("exec");
        return (async function* () {
          yield { type: "output", stream: "stdout", data: "tests passed" } as const;
          yield { type: "exit", exit_code: 0 } as const;
        })();
      },
      terminate: async () => { calls.push("terminate"); },
    },
  });
  assert.equal(result.status, "passed", result.proposalReason + " | " + result.proposalValidationErrors.join(" ; "));
  assert.equal(result.proposalStatus, "proposal-ready");
  assert.equal(result.sandbox?.attempts.length, 1);
  assert.equal(result.sourceFilesChanged, false);
  assert.equal(result.liveApplyEnabled, false);
  assert.equal(result.repositoryMutated, false);
  assert.equal(result.deploymentPerformed, false);
  assert.deepEqual(calls, [
    "create",
    "wait",
    "upload:/workspace/src/core/retry.ts",
    "upload:/workspace/package.json",
    "exec",
    "terminate",
  ]);
});


test("refuses to start a sandbox without a matching package workspace manifest", async () => {
  let driverCalls = 0;
  const response = {
    summary: "Correct the retry boundary.",
    risks: ["Retry behavior changes for this case."],
    filesToChange: ["src/core/retry.ts"],
    testsToRun: ["npm run test:decision"],
    unifiedDiff: [
      "--- a/src/core/retry.ts",
      "+++ b/src/core/retry.ts",
      "@@ -1,1 +1,1 @@",
      "-export const retry = 1;",
      "+export const retry = 2;",
    ].join("\n"),
  };
  const result = await runAutonomousCodingCycle({
    evidence: [{
      kind: "test_failure",
      area: "reliability",
      summary: "Retry handling fails after a timeout",
      frequency: 3,
      impact: 5,
      confidence: 5,
    }],
    sourceFiles: [{ path: "src/core/retry.ts", content: "export const retry = 1;\n" }],
    generateText: async () => JSON.stringify(response),
    driver: {
      create: async () => { driverCalls++; return { id: "sandbox" }; },
      waitUntilRunning: async () => { driverCalls++; },
      upload: async () => { driverCalls++; },
      exec: async () => { driverCalls++; return (async function* () {})(); },
      terminate: async () => { driverCalls++; },
    },
  });
  assert.equal(result.status, "sandbox-not-run");
  assert.match(result.proposalReason, /package\.json/i);
  assert.equal(driverCalls, 0);
});
