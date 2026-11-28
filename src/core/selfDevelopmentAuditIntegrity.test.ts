import test from "node:test";
import assert from "node:assert/strict";
import { createSelfDevelopmentAuditRecord } from "./selfDevelopmentAudit";
import { validateSelfDevelopmentAuditIntegrity } from "./selfDevelopmentAuditIntegrity";

const hash = "a".repeat(64);
const at = (second: number) => new Date(1_700_000_000_000 + second * 1000).toISOString();
const record = (event: Parameters<typeof createSelfDevelopmentAuditRecord>[0]["event"], second: number, status: Parameters<typeof createSelfDevelopmentAuditRecord>[0]["status"] = "executed", extra: Partial<Parameters<typeof createSelfDevelopmentAuditRecord>[0]> = {}) =>
  createSelfDevelopmentAuditRecord({ event, status, timestamp: at(second), planHash: hash, reason: "test record", ...extra });

test("accepts plan-only audit snapshot without execution events", () => {
  const rows = [record("plan-created", 0, "plan-only"), record("approval-checked", 1, "plan-only")];
  assert.deepEqual(validateSelfDevelopmentAuditIntegrity(rows), []);
});

test("accepts successful execution only after start, validation and confirmed cleanup", () => {
  const rows = [
    record("plan-created", 0, "plan-only"),
    record("approval-checked", 1, "plan-only"),
    record("execution-started", 2),
    record("sandbox-created", 3),
    record("validation-finished", 4, "executed", { exitCode: 0 }),
    record("sandbox-terminated", 5),
    record("review-ready", 6),
  ];
  assert.deepEqual(validateSelfDevelopmentAuditIntegrity(rows), []);
});

test("detects review-ready before successful validation and cleanup", () => {
  const rows = [record("execution-started", 0), record("sandbox-created", 1), record("review-ready", 2)];
  const codes = validateSelfDevelopmentAuditIntegrity(rows).map((issue) => issue.code);
  assert.ok(codes.includes("review-ready-before-validation"));
  assert.ok(codes.includes("review-ready-before-cleanup"));
});

test("detects mismatched plan hashes and non-monotonic timestamps", () => {
  const rows = [
    record("plan-created", 2, "plan-only"),
    record("approval-checked", 1, "plan-only", { planHash: "b".repeat(64) }),
  ];
  const codes = validateSelfDevelopmentAuditIntegrity(rows).map((issue) => issue.code);
  assert.ok(codes.includes("plan-hash-mismatch"));
  assert.ok(codes.includes("timestamp-order"));
});

test("detects sandbox events after blocked gate and unexpected fields", () => {
  const rows = [
    record("execution-blocked", 0, "blocked"),
    { ...record("sandbox-created", 1), extra: "sensitive" } as unknown as ReturnType<typeof record>,
  ];
  const codes = validateSelfDevelopmentAuditIntegrity(rows).map((issue) => issue.code);
  assert.ok(codes.includes("execution-without-start"));
  assert.ok(codes.includes("execution-after-block"));
  assert.ok(codes.includes("unknown-fields"));
});

test("rejects snapshots exceeding gate retention bound", () => {
  const rows = Array.from({ length: 21 }, (_, i) => record("plan-created", i, "plan-only"));
  assert.ok(validateSelfDevelopmentAuditIntegrity(rows).some((issue) => issue.code === "too-many-records"));
});

test("rejects unsupported event and status values", () => {\n  const invalid = { ...record("plan-created", 0, "plan-only"), event: "made-up-event", status: "superuser" } as unknown as ReturnType<typeof record>;\n  assert.ok(validateSelfDevelopmentAuditIntegrity([invalid]).some((issue) => issue.code === "invalid-record"));\n});\n