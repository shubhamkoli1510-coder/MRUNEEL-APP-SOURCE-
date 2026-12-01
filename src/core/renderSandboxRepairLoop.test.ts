import test from "node:test";
import assert from "node:assert/strict";
import { runRenderSandboxRepairLoop } from "./renderSandboxRepairLoop";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";

const proposal = { filesToChange: ["src/core/example.ts"], unifiedDiff: "--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1 +1 @@\n-const value = 1;\n+const value = 2;" };
const sourceFiles = [{path:"src/core/example.ts",content:"const value = 1;\n"}];
const env = {RENDER_API_KEY:"test-secret",RENDER_WORKSPACE_ID:"tea-test123"};
const mockDriver = (calls:string[]):SandboxLifecycleDriver=>({
 async create(){calls.push("create");return {id:"sbx-test"};},async waitUntilRunning(){},async upload(){},async exec(){return (async function*(){yield {type:"exit",exit_code:0} as const;})();},async terminate(){calls.push("terminate");}
});
test("fails closed without Render credentials and never invokes a driver",async()=>{let called=false;const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],requestApproval:async()=>true,proposeRepair:async()=>null},{},()=>{called=true;return mockDriver([]);});assert.equal(r.status,"blocked");assert.deepEqual(r.readiness.missing,["RENDER_API_KEY","RENDER_WORKSPACE_ID"]);assert.equal(r.loop,null);assert.equal(r.failure,null);assert.equal(called,false);});
test("configured integration still waits for approval before driver operations",async()=>{const calls:string[]=[];const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],requestApproval:async()=>false,proposeRepair:async()=>null},env,()=>mockDriver(calls));assert.equal(r.readiness.configured,true);assert.equal(r.status,"approval-required");assert.deepEqual(calls,[]);assert.equal(r.liveApplyEnabled,false);assert.equal(r.failure,null);});
test("fails closed when driver initialization throws without starting operations",async()=>{const calls:string[]=[];const r=await runRenderSandboxRepairLoop({task:"test",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],requestApproval:async()=>true,proposeRepair:async()=>null},env,()=>{throw new Error("sensitive adapter detail");});assert.equal(r.status,"blocked");assert.equal(r.loop,null);assert.equal(r.failure,"driver-initialization-failed");assert.deepEqual(calls,[]);assert.equal(r.liveApplyEnabled,false);});
