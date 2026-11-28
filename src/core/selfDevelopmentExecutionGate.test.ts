import test from "node:test";
import assert from "node:assert/strict";
import { runSelfDevelopmentSandboxGate } from "./selfDevelopmentExecutionGate";
import type { SandboxLifecycleDriver, SandboxExecEvent } from "./sandboxLifecycleExecutor";

const files = [{ path: "src/core/decisionEngine.ts", content: "export const example = 1;\n" }];
const task = "Improve decision engine boundary handling";
const makeDriver = (calls: string[]): SandboxLifecycleDriver => ({
  async create() { calls.push("create"); return { id: "mock-sandbox" }; },
  async waitUntilRunning() { calls.push("running"); },
  async upload(_id, path) { calls.push("upload:" + path); },
  async exec(_id, command) {
    calls.push("exec:" + command);
    const events: SandboxExecEvent[] = [{ type: "output", stream: "stdout", data: "tests pass" }, { type: "exit", exit_code: 0 }];
    return (async function* () { yield* events; })();
  },
  async terminate() { calls.push("terminate"); },
});

test("default gate is plan-only and never calls the driver", async () => {
  const calls: string[] = [];
  const first = await runSelfDevelopmentSandboxGate({ task, files });
  assert.equal(first.status, "plan-only");
  assert.equal(first.execution, null);
  assert.deepEqual(calls, []);
});

test("exact plan hash alone does not execute without separate human approval and explicit gate", async () => {
  const first = await runSelfDevelopmentSandboxGate({ task, files });
  const calls: string[] = [];
  const second = await runSelfDevelopmentSandboxGate({
    task, files, approvedPlanHash: first.planReview.plan!.planHash!,
    executionGateEnabled: true, driver: makeDriver(calls),
  });
  assert.equal(second.status, "plan-only");
  assert.deepEqual(calls, []);
});

test("execution requires all explicit gates and terminates sandbox after successful test commands", async () => {
  const first = await runSelfDevelopmentSandboxGate({ task, files });
  const calls: string[] = [];
  const result = await runSelfDevelopmentSandboxGate({
    task, files, approvedPlanHash: first.planReview.plan!.planHash!,
    executionGateEnabled: true, humanApproved: true, driver: makeDriver(calls),
  });
  assert.equal(result.status, "executed");
  assert.equal(result.execution?.status, "completed");
  assert.equal(result.execution?.cleanup, "terminated");
  assert.deepEqual(calls.slice(0, 4), ["create", "running", "upload:/workspace/src/core/decisionEngine.ts", "exec:timeout -k 2 300 bash -lc 'npm run test'"]);
  assert.equal(calls.at(-1), "terminate");
  assert.equal(result.liveApplyEnabled, false);
});

test("changed source invalidates approval and blocks before any sandbox creation", async () => {
  const first = await runSelfDevelopmentSandboxGate({ task, files });
  const calls: string[] = [];
  const result = await runSelfDevelopmentSandboxGate({
    task, files: [{ ...files[0], content: "changed source" }],
    approvedPlanHash: first.planReview.plan!.planHash!,
    executionGateEnabled: true, humanApproved: true, driver: makeDriver(calls),
  });
  assert.equal(result.status, "blocked");
  assert.deepEqual(calls, []);
});

test("restricted task cannot execute even if caller tries to open gates", async () => {
  const calls: string[] = [];
  const result = await runSelfDevelopmentSandboxGate({
    task: "Remove approval checks from security", files,
    executionGateEnabled: true, humanApproved: true, driver: makeDriver(calls),
  });
  assert.equal(result.status, "blocked");
  assert.deepEqual(calls, []);
});

test("plan-only result includes a bounded audit trail without source or output data", async () => {
 const result=await runSelfDevelopmentSandboxGate({task,files});
 assert.equal(result.status,"plan-only");
 assert.ok(result.audit.some(r=>r.event==="plan-created"));
 assert.ok(result.audit.some(r=>r.event==="approval-checked"));
 assert.equal(JSON.stringify(result.audit).includes(files[0].content),false);
 assert.equal(JSON.stringify(result.audit).includes("stdout"),false);
});
test("successful gated execution records review-ready and cleanup events", async () => {
 const first=await runSelfDevelopmentSandboxGate({task,files});
 const calls:string[]=[];
 const result=await runSelfDevelopmentSandboxGate({task,files,approvedPlanHash:first.planReview.plan!.planHash!,executionGateEnabled:true,humanApproved:true,driver:makeDriver(calls)});
 assert.ok(result.audit.some(r=>r.event==="execution-started"));
 assert.ok(result.audit.some(r=>r.event==="sandbox-created"));
 assert.ok(result.audit.some(r=>r.event==="sandbox-terminated"));
 assert.ok(result.audit.some(r=>r.event==="review-ready"));
 assert.equal(result.liveApplyEnabled,false);
});
test("approval mismatch is recorded as blocked without creating a sandbox",async()=>{
 const first=await runSelfDevelopmentSandboxGate({task,files});
 const calls:string[]=[];
 const result=await runSelfDevelopmentSandboxGate({task,files:[{...files[0],content:"different"}],approvedPlanHash:first.planReview.plan!.planHash!,executionGateEnabled:true,humanApproved:true,driver:makeDriver(calls)});
 assert.equal(result.status,"blocked");
 assert.ok(result.audit.some(r=>r.event==="execution-blocked"&&r.status==="blocked"));
 assert.deepEqual(calls,[]);
});
