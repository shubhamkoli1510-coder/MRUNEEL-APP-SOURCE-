import test from "node:test";
import assert from "node:assert/strict";
import { SelfDevelopmentAuditLedger } from "./selfDevelopmentAuditLedger";

test("ledger keeps only newest records within configured bound", () => {
 const ledger=new SelfDevelopmentAuditLedger({maxRecords:2,now:()=> "2026-11-29T00:00:00.000Z"});
 ledger.append({event:"plan-created",status:"plan-only",reason:"first"});
 ledger.append({event:"approval-checked",status:"plan-only",reason:"second"});
 ledger.append({event:"execution-blocked",status:"blocked",reason:"third"});
 assert.equal(ledger.size,2);
 assert.deepEqual(ledger.snapshot().map(r=>r.reason),["second","third"]);
});
test("snapshot returns defensive copies",()=>{
 const ledger=new SelfDevelopmentAuditLedger();
 ledger.append({event:"plan-created",status:"plan-only"});
 const copy=ledger.snapshot(); copy[0].status="blocked";
 assert.equal(ledger.snapshot()[0].status,"plan-only");
});
test("invalid capacity is rejected",()=>{
 assert.throws(()=>new SelfDevelopmentAuditLedger({maxRecords:0}));
 assert.throws(()=>new SelfDevelopmentAuditLedger({maxRecords:1001}));
});
test("timestamp provider is used and validation rejects invalid timestamp",()=>{
 const ledger=new SelfDevelopmentAuditLedger({now:()=> "bad"});
 assert.throws(()=>ledger.append({event:"plan-created",status:"plan-only"}));
});
