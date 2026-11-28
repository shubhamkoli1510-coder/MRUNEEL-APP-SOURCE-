import test from "node:test";
import assert from "node:assert/strict";
import { createSelfDevelopmentAuditRecord } from "./selfDevelopmentAudit";

test("creates minimal deterministic record with explicit timestamp", () => {
  const record = createSelfDevelopmentAuditRecord({event:"validation-finished",status:"executed",timestamp:"2026-11-29T10:00:00.000Z",planHash:"a".repeat(64),sandboxId:"sbx_123",commandIndex:1,exitCode:0,reason:"tests passed"});
  assert.equal(record.schemaVersion,1);
  assert.equal(record.planHash,"a".repeat(64));
  assert.equal(record.reason,"tests passed");
});
test("rejects malformed hash, ID, time, and counters", () => {
  assert.throws(()=>createSelfDevelopmentAuditRecord({event:"plan-created",status:"plan-only",planHash:"not-a-hash"}));
  assert.throws(()=>createSelfDevelopmentAuditRecord({event:"sandbox-created",status:"executed",sandboxId:"secret/unsafe"}));
  assert.throws(()=>createSelfDevelopmentAuditRecord({event:"plan-created",status:"plan-only",timestamp:"not-time"}));
  assert.throws(()=>createSelfDevelopmentAuditRecord({event:"validation-finished",status:"executed",commandIndex:99}));
});
test("does not accept or emit arbitrary output, source, command, or secret fields", () => {
  const record = createSelfDevelopmentAuditRecord({event:"execution-blocked",status:"blocked",reason:"Approval required"});
  assert.deepEqual(Object.keys(record).sort(),["event","reason","schemaVersion","status","timestamp"]);
  assert.equal(JSON.stringify(record).includes("stdout"),false);
});
test("reason is bounded and limited to safe plain text", () => {
  assert.throws(()=>createSelfDevelopmentAuditRecord({event:"execution-blocked",status:"blocked",reason:"token=abc"}));
  assert.throws(()=>createSelfDevelopmentAuditRecord({event:"execution-blocked",status:"blocked",reason:"x".repeat(241)}));
});
