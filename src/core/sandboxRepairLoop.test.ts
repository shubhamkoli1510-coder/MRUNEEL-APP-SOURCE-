import test from "node:test";
import assert from "node:assert/strict";
import { runSandboxRepairLoop } from "./sandboxRepairLoop";
import type { SandboxLifecycleDriver, SandboxExecEvent } from "./sandboxLifecycleExecutor";

const sourceFiles = [{ path: "src/core/example.ts", content: "const value = 1;\n" }];
const proposal = { filesToChange: ["src/core/example.ts"], unifiedDiff: "--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1 +1 @@\n-const value = 1;\n+const value = 2;" };
const repair = { ...proposal, unifiedDiff: proposal.unifiedDiff.replace("value = 2", "value = 3") };
const commands = ["npm run test:decision"];
function driver(outcomes: number[], calls: string[]): SandboxLifecycleDriver {
 return { async create(){calls.push("create");return {id:"mock-sandbox"};}, async waitUntilRunning(){},
  async upload(){}, async exec(){const code=outcomes.shift() ?? 0;const events:SandboxExecEvent[]=[{type:"output",stream:code ? "stderr":"stdout",data:code ? "test failed":"passed"},{type:"exit",exit_code:code}];return (async function*(){yield* events;})();},
  async terminate(){calls.push("terminate");} };
}
test("runs initial sandbox tests and returns passed without repair",async()=>{const calls:string[]=[];const r=await runSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands,driver:driver([0],calls),requestApproval:async()=>true,proposeRepair:async()=>null});assert.equal(r.status,"passed");assert.equal(r.attempts.length,1);assert.deepEqual(calls,["create","terminate"]);assert.equal(r.liveApplyEnabled,false);});
test("repairs once after failure then retests and succeeds",async()=>{const calls:string[]=[];let approvals=0;const r=await runSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands,driver:driver([1,0],calls),requestApproval:async req=>{approvals++;assert.ok(req.planHash);return true;},proposeRepair:async()=>repair});assert.equal(r.status,"passed");assert.equal(r.repairRounds,1);assert.equal(r.attempts.length,2);assert.equal(approvals,2);assert.deepEqual(calls,["create","terminate","create","terminate"]);});
test("requires explicit approval before creating sandbox",async()=>{const calls:string[]=[];const r=await runSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands,driver:driver([0],calls),requestApproval:async()=>false,proposeRepair:async()=>null});assert.equal(r.status,"approval-required");assert.deepEqual(calls,[]);});
test("stops after bounded failures without another proposal",async()=>{const calls:string[]=[];let proposals=0;const r=await runSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands,driver:driver([1,1],calls),maxRepairRounds:1,requestApproval:async()=>true,proposeRepair:async()=>{proposals++;return repair;}});assert.equal(r.status,"attempt-limit");assert.equal(proposals,1);assert.equal(r.repairRounds,1);});
test("blocks on unconfirmed sandbox cleanup",async()=>{const calls:string[]=[];const broken=driver([1],calls);broken.terminate=async()=>{throw new Error("cleanup issue");};const r=await runSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands,driver:broken,requestApproval:async()=>true,proposeRepair:async()=>repair});assert.equal(r.status,"blocked");assert.equal(r.repairRounds,0);assert.equal(r.attempts[0].execution?.execution?.cleanup,"unconfirmed");});

test("redacts secrets from failure context before invoking repair provider",async()=>{const calls:string[]=[];let seen="";const d=driver([1],calls);d.exec=async()=>{const events:SandboxExecEvent[]=[{type:"output",stream:"stderr",data:"api_key=secret-value sk-abcdefghijklmnop"},{type:"exit",exit_code:1}];return (async function*(){yield* events;})();};const r=await runSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands,driver:d,requestApproval:async req=>req.stage==="initial",proposeRepair:async input=>{seen=input.failureContext;return repair;}});assert.equal(r.status,"approval-required");assert.doesNotMatch(seen,/secret-value|sk-abcdefghijklmnop/);assert.match(seen,/REDACTED/);});

test("opt-in safe policy auto-approves a narrow source-only sandbox test",async()=>{
 const calls:string[]=[];
 const r=await runSandboxRepairLoop({task:"Fix verified retry behavior",initialProposal:proposal,sourceFiles,commands,driver:driver([0],calls),autoApproveSafePlans:true,proposeRepair:async()=>null});
 assert.equal(r.status,"passed");
 assert.equal(r.attempts.length,1);
 assert.deepEqual(calls,["create","terminate"]);
 assert.equal(r.liveApplyEnabled,false);
});
test("auto-approval remains opt-in and fails closed for unsafe changed paths",async()=>{
 const calls:string[]=[];
 const unsafeSource=[{path:"android/app/src/MainActivity.kt",content:"package test;"}];
 const unsafeProposal={filesToChange:["android/app/src/MainActivity.kt"],unifiedDiff:"--- a/android/app/src/MainActivity.kt\n+++ b/android/app/src/MainActivity.kt\n@@ -1 +1 @@\n-package test;\n+package safe;"};
 const r=await runSandboxRepairLoop({task:"Fix verified retry behavior",initialProposal:unsafeProposal,sourceFiles:unsafeSource,commands,driver:driver([0],calls),autoApproveSafePlans:true,proposeRepair:async()=>null});
 assert.equal(r.status,"approval-required");
 assert.deepEqual(calls,[]);
});

test("auto-repairs and retests one safe source-only failure without a manual approval callback",async()=>{
 const calls:string[]=[];
 let proposals=0;
 const r=await runSandboxRepairLoop({
  task:"Fix verified retry behavior",
  initialProposal:proposal,
  sourceFiles,
  commands,
  driver:driver([1,0],calls),
  autoApproveSafePlans:true,
  maxRepairRounds:1,
  proposeRepair:async()=>{proposals++;return repair;}
 });
 assert.equal(r.status,"passed");
 assert.equal(r.repairRounds,1);
 assert.equal(r.attempts.length,2);
 assert.equal(proposals,1);
 assert.deepEqual(calls,["create","terminate","create","terminate"]);
 assert.equal(r.liveApplyEnabled,false);
});
