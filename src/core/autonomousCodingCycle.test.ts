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
