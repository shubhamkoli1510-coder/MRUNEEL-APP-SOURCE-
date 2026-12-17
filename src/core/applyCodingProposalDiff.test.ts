import test from "node:test";
import assert from "node:assert/strict";
import { applyCodingProposalDiff } from "./applyCodingProposalDiff";

test("applies an exact in-memory unified diff", () => {
  const sourceFiles = [{ path: "src/example.ts", content: "const a = 1;\nconst b = 2;\n" }];
  const proposal = {
    filesToChange: ["src/example.ts"],
    unifiedDiff: [
      "--- a/src/example.ts",
      "+++ b/src/example.ts",
      "@@ -1,2 +1,2 @@",
      " const a = 1;",
      "-const b = 2;",
      "+const b = 3;",
    ].join("\n"),
  };
  assert.deepEqual(applyCodingProposalDiff(proposal, sourceFiles), [
    { path: "src/example.ts", content: "const a = 1;\nconst b = 3;\n" },
  ]);
  assert.equal(sourceFiles[0].content, "const a = 1;\nconst b = 2;\n");
});

test("rejects stale context and malformed diffs without mutating source", () => {
  const sourceFiles = [{ path: "src/example.ts", content: "const a = 1;\n" }];
  const proposal = {
    filesToChange: ["src/example.ts"],
    unifiedDiff: [
      "--- a/src/example.ts",
      "+++ b/src/example.ts",
      "@@ -1 +1 @@",
      "-const a = 0;",
      "+const a = 2;",
    ].join("\n"),
  };
  assert.throws(() => applyCodingProposalDiff(proposal, sourceFiles), /mismatch/);
  assert.equal(sourceFiles[0].content, "const a = 1;\n");
});
