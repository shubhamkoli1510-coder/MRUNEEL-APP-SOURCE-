// Phase 43: malformed repair proposals must be rejected before approval and sandbox creation.
import test from "node:test";
import assert from "node:assert/strict";
import { runRenderSandboxRepairLoop } from "./renderSandboxRepairLoop";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";

const proposal = { filesToChange: ["src/core/example.ts"], unifiedDiff: "--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1 +1 @@\n-const value = 1;\n+const value = 2;" };
const sourceFiles = [{path:"src/core/example.ts",content:"const value = 1;\n"}];
const env = {RENDER_API_KEY:"test-secret",RENDER_WORKSPACE_ID:"tea-test123",RENDER_SANDBOX_SNAPSHOT_ID:"snp-abcdefghijklmnopqrst",RENDER_SANDBOX_GROUP_ID:"sbg-abcdefghijklmnopqrst",RENDER_SANDBOX_LOCKFILE_BLOB_SHA:"a".repeat(40),RENDER_SANDBOX_PLAN:"test-plan"};
const mockDriver = (calls:string[]):SandboxLifecycleDriver=>({
 async create(){calls.push("create");return {id:"sbx-test"};},async waitUntilRunning(){},async upload(){},async exec(){return (async function*(){yield {type:"exit",exit_code:0} as const;})();},async terminate(){calls.push("terminate");}
});
test("fails closed without Render credentials and never invokes a driver",async()=>{let called=false;const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],requestApproval:async()=>true,proposeRepair:async()=>null},{},()=>{called=true;return mockDriver([]);});assert.equal(r.status,"blocked");assert.deepEqual(r.readiness.missing,["RENDER_API_KEY","RENDER_WORKSPACE_ID","RENDER_SANDBOX_SNAPSHOT_ID","RENDER_SANDBOX_GROUP_ID","RENDER_SANDBOX_LOCKFILE_BLOB_SHA","RENDER_SANDBOX_PLAN"]);assert.equal(r.loop,null);assert.equal(r.failure,null);assert.equal(called,false);});
test("configured integration still waits for approval before driver operations",async()=>{const calls:string[]=[];const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],requestApproval:async()=>false,proposeRepair:async()=>null},env,()=>mockDriver(calls));assert.equal(r.readiness.configured,true);assert.equal(r.status,"approval-required");assert.deepEqual(calls,[]);assert.equal(r.liveApplyEnabled,false);assert.equal(r.failure,null);});
test("fails closed when driver initialization throws without starting operations",async()=>{const calls:string[]=[];const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],requestApproval:async()=>true,proposeRepair:async()=>null},env,()=>{throw new Error("sensitive adapter detail");});assert.equal(r.status,"blocked");assert.equal(r.loop,null);assert.equal(r.failure,"driver-initialization-failed");assert.deepEqual(calls,[]);assert.equal(r.liveApplyEnabled,false);});

test("composes Render adapter through initial failure, approved repair, and successful retest",async()=>{
 const calls:string[]=[];const exits=[1,0];const approvals:string[]=[];
 const d=mockDriver(calls);
 d.exec=async()=>{const code=exits.shift()??0;return (async function*(){yield {type:"output",stream:code?"stderr":"stdout",data:code?"tests failed":"tests passed"} as const;yield {type:"exit",exit_code:code} as const;})();};
 const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],
  requestApproval:async req=>{approvals.push(req.stage+":"+req.round);return true;},proposeRepair:async()=>({...proposal,unifiedDiff:proposal.unifiedDiff.replace("value = 2","value = 3")})},env,()=>d);
 assert.equal(r.status,"passed");assert.equal(r.loop?.attempts.length,2);assert.deepEqual(approvals,["initial:0","repair:1"]);
 assert.deepEqual(calls,["create","terminate","create","terminate"]);assert.equal(r.liveApplyEnabled,false);
});
test("does not start a repair sandbox when the repair plan is not approved",async()=>{
 const calls:string[]=[];const d=mockDriver(calls);
 d.exec=async()=> (async function*(){yield {type:"output",stream:"stderr",data:"tests failed"} as const;yield {type:"exit",exit_code:1} as const;})();
 let approvals=0;
 const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],
  requestApproval:async()=>++approvals===1,proposeRepair:async()=>({...proposal,unifiedDiff:proposal.unifiedDiff.replace("value = 2","value = 3")})},env,()=>d);
 assert.equal(r.status,"approval-required");assert.equal(r.loop?.repairRounds,0);
 assert.equal(approvals,2);assert.deepEqual(calls,["create","terminate"]);assert.equal(r.liveApplyEnabled,false);
});

test("blocks timed-out command when sandbox termination cannot be confirmed",async()=>{
 const calls:string[]=[];let repairs=0;const d=mockDriver(calls);
 d.exec=async()=>({[Symbol.asyncIterator](){return {next:()=>new Promise<IteratorResult<{type:"output";stream:"stdout"|"stderr";data:string}|{type:"exit";exit_code:number}>>(()=>{}),return:async()=>({done:true,value:undefined})};}});
 d.terminate=async()=>{calls.push("terminate-failed");throw new Error("termination uncertain");};
 const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],timeoutSeconds:1,
  requestApproval:async()=>true,proposeRepair:async()=>{repairs++;return proposal;}},env,()=>d);
 assert.equal(r.status,"blocked");assert.equal(r.loop?.attempts[0].outcome,"failed");
 assert.equal(repairs,0);assert.deepEqual(calls,["create","terminate-failed"]);assert.equal(r.liveApplyEnabled,false);
});
test("does not request a repair after a failed run with unconfirmed cleanup",async()=>{
 const calls:string[]=[];let repairs=0;const d=mockDriver(calls);
 d.exec=async()=> (async function*(){yield {type:"output",stream:"stderr",data:"failed"} as const;yield {type:"exit",exit_code:1} as const;})();
 d.terminate=async()=>{calls.push("terminate-failed");throw new Error("termination uncertain");};
 const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],
  requestApproval:async()=>true,proposeRepair:async()=>{repairs++;return proposal;}},env,()=>d);
 assert.equal(r.status,"blocked");assert.equal(r.loop?.attempts[0].outcome,"failed");
 assert.equal(repairs,0);assert.deepEqual(calls,["create","terminate-failed"]);assert.equal(r.liveApplyEnabled,false);
});

test("blocks an invalid repair proposal before approval or a second sandbox",async()=>{
 const calls:string[]=[];let approvals=0;let proposals=0;const d=mockDriver(calls);
 d.exec=async()=> (async function*(){yield {type:"output",stream:"stderr",data:"tests failed"} as const;yield {type:"exit",exit_code:1} as const;})();
 const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],
  requestApproval:async()=>{approvals++;return true;},proposeRepair:async()=>{proposals++;return {...proposal,unifiedDiff:"not a valid unified diff"};}},env,()=>d);
 assert.equal(r.status,"blocked");assert.equal(r.loop?.repairRounds,0);
 assert.equal(approvals,1);assert.equal(proposals,1);
 assert.deepEqual(calls,["create","terminate"]);assert.equal(r.liveApplyEnabled,false);
});
