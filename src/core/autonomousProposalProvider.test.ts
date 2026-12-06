import test from "node:test";
import assert from "node:assert/strict";
import { createAutonomousProposalProvider } from "./autonomousProposalProvider";

const input = {
  task: "Fix retry boundary",
  files: [{ path: "src/core/retry.ts", content: "export const value = 1;\n" }],
  attempt: 1,
  previousErrors: [] as string[],
};
const response = {
  summary: "Fix the retry boundary.",
  risks: ["Retry timing changes."],
  filesToChange: ["src/core/retry.ts"],
  testsToRun: ["npm run test:decision"],
  unifiedDiff: "--- a/src/core/retry.ts\n+++ b/src/core/retry.ts\n@@ -1 +1 @@\n-export const value = 1;\n+export const value = 2;",
};

test("adapts injected generator output into a bounded coding proposal", async () => {
  let seen = "";
  const provider = createAutonomousProposalProvider(async request => {
    assert.match(request.systemPrompt, /valid JSON/);
    seen = request.userPrompt;
    return JSON.stringify(response);
  });
  const result = await provider(input);
  assert.equal(result.summary, response.summary);
  assert.deepEqual(result.filesToChange, response.filesToChange);
  assert.match(seen, /Fix retry boundary/);
  assert.match(seen, /src\/core\/retry.ts/);
});

test("passes prior validation errors to the next generation attempt", async () => {
  let seen = "";
  const provider = createAutonomousProposalProvider(async request => {
    seen = request.userPrompt;
    return JSON.stringify(response);
  });
  await provider({ ...input, attempt: 2, previousErrors: ["Diff is empty."] });
  assert.match(seen, /Diff is empty/);
});

test("rejects non-JSON, missing fields, and oversized output", async () => {
  const bad = createAutonomousProposalProvider(async () => "not json");
  await assert.rejects(() => bad(input), /valid JSON/);
  const missing = createAutonomousProposalProvider(async () => JSON.stringify({ summary: "x", unifiedDiff: "diff" }));
  await assert.rejects(() => missing(input), /bounded string array/);
  const large = createAutonomousProposalProvider(async () => "x".repeat(50_001));
  await assert.rejects(() => large(input), /oversized/);
});

test("rejects oversized source and attempt count before invoking generator", async () => {
  let calls = 0;
  const provider = createAutonomousProposalProvider(async () => { calls++; return JSON.stringify(response); });
  await assert.rejects(() => provider({ ...input, attempt: 4 }), /attempt/);
  await assert.rejects(() => provider({ ...input, files: [{ path: "src/core/a.ts", content: "x".repeat(20_001) }] }), /source snapshot/);
  assert.equal(calls, 0);
});
