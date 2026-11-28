import test from "node:test";
import assert from "node:assert/strict";
import { serializeSelfDevelopmentAudit } from "./selfDevelopmentAuditExport";
import { createSelfDevelopmentAuditRecord } from "./selfDevelopmentAudit";

test("exports a versioned JSON envelope with stable formatting",()=>{
 const r=createSelfDevelopmentAuditRecord({event:"plan-created",status:"plan-only",timestamp:"2026-11-29T00:00:00.000Z"});
 const text=serializeSelfDevelopmentAudit([r]);
 assert.deepEqual(JSON.parse(text),{schemaVersion:1,records:[r]});
 assert.equal(text,JSON.stringify({schemaVersion:1,records:[r]},null,2));
});
test("rejects unexpected fields to avoid accidental sensitive-data export",()=>{
 const bad={...createSelfDevelopmentAuditRecord({event:"plan-created",status:"plan-only"}),stdout:"secret"};
 assert.throws(()=>serializeSelfDevelopmentAudit([bad as never]));
});
test("exports empty array",()=>assert.deepEqual(JSON.parse(serializeSelfDevelopmentAudit([])),{schemaVersion:1,records:[]}));
