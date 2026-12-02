import test from "node:test";
import assert from "node:assert/strict";
import { runAutonomousSandboxBridge } from "./autonomousSandboxBridge";
import type { SandboxLifecycleDriver, SandboxExecEvent } from "./sandboxLifecycleExecutor";
const files = [{ path: "src/core/decisionEngine.ts", content: "export const safe = true;\n" }];
const commands = ["npm run test:decision"];
const driver = (calls: string[]): SandboxLifecycleDriver => ({
 async create(){calls.push("create");return {id:"sandbox-1"};}, async waitUntilRunning(){calls.push("ready");},
 async upload(_id,path){calls.push("upload:"+path);}, async exec(){calls.push("exec");const events:SandboxExecEvent[]=[{type:"output",stream:"stdout",data:"ok"},{type:"exit",exit_code:0}];return (async function*(){yield* events;})();},
 async terminate(){calls.push("terminate");}
});
test("defaults to plan-only without creating a sandbox",async()=>{const calls:string[]=[];const r=await runAutonomousSandboxBridge({task:"Improve decision routing",files,commands,driver:driver(calls)});assert.equal(r.status,"plan-only");assert.deepEqual(calls,[]);});
test("blocks stale approval hash before sandbox creation",async()=>{const first=await runAutonomousSandboxBridge({task:"Improve decision routing",files,commands});const calls:string[]=[];const r=await runAutonomousSandboxBridge({task:"Improve decision routing",files:[{...files[0],content:"changed"}],commands,approvedPlanHash:first.planHash!,executionGateEnabled:true,humanApproved:true,driver:driver(calls)});assert.equal(r.status,"blocked");assert.deepEqual(calls,[]);});
test("requires separate human approval and explicit gate",async()=>{const first=await runAutonomousSandboxBridge({task:"Improve decision routing",files,commands});const calls:string[]=[];const r=await runAutonomousSandboxBridge({task:"Improve decision routing",files,commands,approvedPlanHash:first.planHash!,executionGateEnabled:true,driver:driver(calls)});assert.equal(r.status,"plan-only");assert.deepEqual(calls,[]);});
test("executes approved plan in sandbox and always terminates",async()=>{const first=await runAutonomousSandboxBridge({task:"Improve decision routing",files,commands});const calls:string[]=[];const r=await runAutonomousSandboxBridge({task:"Improve decision routing",files,commands,approvedPlanHash:first.planHash!,executionGateEnabled:true,humanApproved:true,driver:driver(calls)});assert.equal(r.status,"executed");assert.equal(r.execution?.status,"completed");assert.equal(r.execution?.cleanup,"terminated");assert.equal(r.liveApplyEnabled,false);assert.deepEqual(calls,["create","ready","upload:/workspace/src/core/decisionEngine.ts","exec","terminate"]);});
test("blocks invalid task",async()=>{const r=await runAutonomousSandboxBridge({task:" ",files,commands});assert.equal(r.status,"blocked");});
