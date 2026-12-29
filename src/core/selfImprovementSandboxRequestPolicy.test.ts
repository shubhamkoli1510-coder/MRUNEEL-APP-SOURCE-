import test from "node:test";
import assert from "node:assert/strict";
import { validateSelfImprovementSandboxProposal } from "./selfImprovementSandboxRequestPolicy";

test("accepts a bounded proposal with unique source paths", () => {
  assert.equal(validateSelfImprovementSandboxProposal({
    filesToChange: ["src/core/engine.ts", "src/core/engine.test.ts"],
    unifiedDiff: "--- a/src/core/engine.ts\n+++ b/src/core/engine.ts",
  }), true);
});

test("rejects missing, empty, or oversized proposal metadata", () => {
  assert.equal(validateSelfImprovementSandboxProposal(null), false);
  assert.equal(validateSelfImprovementSandboxProposal({ filesToChange: ["src/a.ts"], unifiedDiff: " " }), false);
  assert.equal(validateSelfImprovementSandboxProposal({ filesToChange: ["src/a.ts"], unifiedDiff: "x".repeat(100_001) }), false);
  assert.equal(validateSelfImprovementSandboxProposal({
    filesToChange: Array.from({ length: 6 }, (_, i) => `src/file${i}.ts`),
    unifiedDiff: "diff",
  }), false);
});

test("rejects duplicate, out-of-scope, traversal, and protected paths", () => {
  for (const filesToChange of [
    ["src/a.ts", "src/a.ts"],
    ["android/app/src/MainActivity.kt"],
    ["src/../server.ts"],
    ["src\\secret.ts"],
    ["src/.env.local"],
    ["src/core/credentials.ts"],
    ["src/keystore/release.ts"],
  ]) {
    assert.equal(validateSelfImprovementSandboxProposal({ filesToChange, unifiedDiff: "diff" }), false, String(filesToChange));
  }
});
