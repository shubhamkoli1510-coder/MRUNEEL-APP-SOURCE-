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

test("handles removed lines beginning with diff-like prefixes", () => {
  const sourceFiles = [{ path: "src/example.ts", content: "--- legacy header\n+++ retained line\n" }];
  const proposal = {
    filesToChange: ["src/example.ts"],
    unifiedDiff: [
      "--- a/src/example.ts",
      "+++ b/src/example.ts",
      "@@ -1,2 +1,2 @@",
      "---- legacy header",
      " +++ retained line",
      "+const safe = true;",
    ].join("\n"),
  };
  assert.deepEqual(applyCodingProposalDiff(proposal, sourceFiles), [
    { path: "src/example.ts", content: "+++ retained line\nconst safe = true;\n" },
  ]);
});

test("applies multiple hunks and multiple files", () => {
  const sourceFiles = [
    { path: "src/first.ts", content: "one\ntwo\nthree\nfour\n" },
    { path: "src/second.ts", content: "alpha\nbeta\n" },
  ];
  const proposal = {
    filesToChange: ["src/first.ts", "src/second.ts"],
    unifiedDiff: [
      "--- a/src/first.ts",
      "+++ b/src/first.ts",
      "@@ -1 +1 @@",
      "-one",
      "+ONE",
      "@@ -4 +4 @@",
      "-four",
      "+FOUR",
      "--- a/src/second.ts",
      "+++ b/src/second.ts",
      "@@ -2 +2 @@",
      "-beta",
      "+BETA",
    ].join("\n"),
  };
  assert.deepEqual(applyCodingProposalDiff(proposal, sourceFiles), [
    { path: "src/first.ts", content: "ONE\ntwo\nthree\nFOUR\n" },
    { path: "src/second.ts", content: "alpha\nBETA\n" },
  ]);
});

test("rejects hunk count mismatch and preserves original inputs", () => {
  const sourceFiles = [{ path: "src/example.ts", content: "one\ntwo\n" }];
  const proposal = {
    filesToChange: ["src/example.ts"],
    unifiedDiff: [
      "--- a/src/example.ts",
      "+++ b/src/example.ts",
      "@@ -1,2 +1,2 @@",
      " one",
      "-two",
    ].join("\n"),
  };
  assert.throws(() => applyCodingProposalDiff(proposal, sourceFiles));
  assert.equal(sourceFiles[0].content, "one\ntwo\n");
});
