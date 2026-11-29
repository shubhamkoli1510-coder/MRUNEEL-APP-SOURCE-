import test from "node:test";
import assert from "node:assert/strict";
import { evaluateSandboxRepairPolicy } from "./sandboxRepairLoopPolicy";

const failed = { attempt: 0, sandboxCompleted: true, testsPassed: false, failureOutput: "TypeError: test failed" };

test("stops unless sandbox completion is confirmed", () => {
  assert.equal(evaluateSandboxRepairPolicy({ ...failed, sandboxCompleted: false, humanApprovedRepair: true }).decision, "stop");
});
test("passed tests terminate repair loop", () => {
  assert.equal(evaluateSandboxRepairPolicy({ ...failed, testsPassed: true, humanApprovedRepair: true }).decision, "complete");
});
test("failure requests human review before repair proposal", () => {
  assert.equal(evaluateSandboxRepairPolicy(failed).decision, "review-required");
  assert.equal(evaluateSandboxRepairPolicy({ ...failed, humanApprovedRepair: true }).decision, "repair-proposal-allowed");
});
test("attempt cap cannot be raised beyond two and stops at the cap", () => {
  assert.equal(evaluateSandboxRepairPolicy({ ...failed, attempt: 2, maxAttempts: 99, humanApprovedRepair: true }).maxAttempts, 2);
  assert.equal(evaluateSandboxRepairPolicy({ ...failed, attempt: 2, maxAttempts: 99, humanApprovedRepair: true }).decision, "stop");
});
test("sanitizes non-finite and negative max-attempt requests", () => {\n  assert.equal(evaluateSandboxRepairPolicy({ ...failed, maxAttempts: Number.NaN, humanApprovedRepair: true }).maxAttempts, 2);\n  assert.equal(evaluateSandboxRepairPolicy({ ...failed, maxAttempts: Number.POSITIVE_INFINITY, humanApprovedRepair: true }).maxAttempts, 2);\n  assert.equal(evaluateSandboxRepairPolicy({ ...failed, maxAttempts: -5, humanApprovedRepair: true }).maxAttempts, 0);\n});\ntest("rejects invalid attempt and empty failure details", () => {
  assert.equal(evaluateSandboxRepairPolicy({ ...failed, attempt: -1, humanApprovedRepair: true }).decision, "stop");
  assert.equal(evaluateSandboxRepairPolicy({ ...failed, failureOutput: "", humanApprovedRepair: true }).decision, "stop");
});
test("failure output is truncated to a bounded size", () => {
  const r = evaluateSandboxRepairPolicy({ ...failed, failureOutput: "x".repeat(20_000) });
  assert.equal(r.boundedFailureOutput.length, 10_000);
});
