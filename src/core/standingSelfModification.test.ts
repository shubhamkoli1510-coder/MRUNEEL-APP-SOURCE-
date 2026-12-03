import test from "node:test";
import assert from "node:assert/strict";
import { runStandingSelfModification } from "./standingSelfModification";
import type { SandboxLifecycleDriver, SandboxExecEvent } from "./sandboxLifecycleExecutor";

const sourceFiles = [{ path: "src/core/example.ts", content: "const value = 1;\\n" }];
const proposal = { filesToChange: ["src/core/example.ts"], unifiedDiff: "--- a/src/core/example.ts\\n+++ b/src/core/example.ts\\n@@ -1 +1 @@\\n-const value = 1;\\n+const value = 2;" };
function driver(exitCode: number): SandboxLifecycleDriver {
 return { async create(){return {id:"safe-self-modification-test"};}, async waitUntilRunning(){}, async upload(){},
  async exec(){const events:SandboxExecEvent[]=[{type:"output",stream:exitCode ? "stderr":"stdout",data:exitCode ? "failed":"passed"},{type:"exit",exit_code:exitCode}];return (async function*(){yield* events;})();},
  async terminate(){} };
}

test("standing authorization runs only safe core proposal in sandbox and never live-applies", async () => {
 const result = await runStandingSelfModification({ authorizationMode:"standing-safe-self-modification", task:"Fix a local TypeScript logic bug", initialProposal:proposal, sourceFiles, commands:["npm run test:decision"], driver:driver(0), proposeRepair:async()=>null });
 assert.equal(result.status,"passed");
 assert.equal(result.liveApplyEnabled,false);
 assert.equal(result.sandbox?.liveApplyEnabled,false);
});

test("blocks UI, Android and protected source snapshots before sandbox creation", async () => {
 for (const path of ["src/components/App.tsx","android/MainActivity.java","src/core/security.ts","../outside.ts"]) {
  let created=false;
  const d=driver(0); d.create=async()=>{created=true;return {id:"unexpected"};};
  const result=await runStandingSelfModification({authorizationMode:"standing-safe-self-modification",task:"Fix a local TypeScript logic bug",initialProposal:proposal,sourceFiles:[{path,content:"const value = 1;"}],commands:["npm run test:decision"],driver:d,proposeRepair:async()=>null});
  assert.equal(result.status,"blocked",path);
  assert.equal(created,false,path);
 }
});

test("blocks repair proposals that escape src/core", async () => {
 const d=driver(1);
 const result=await runStandingSelfModification({authorizationMode:"standing-safe-self-modification",task:"Fix a local TypeScript logic bug",initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],driver:d,proposeRepair:async()=>({filesToChange:["src/components/App.tsx"],unifiedDiff:"--- a/src/core/example.ts\\n+++ b/src/core/example.ts\\n@@ -1 +1 @@\\n-const value = 1;\\n+const value = 2;"})});
 assert.equal(result.status,"blocked");
 assert.equal(result.liveApplyEnabled,false);
});

test("blocks deployment and secret-oriented tasks", async () => {
 for (const task of ["Deploy to production","Edit .env API key","Delete files"]) {
  const result=await runStandingSelfModification({authorizationMode:"standing-safe-self-modification",task,initialProposal:proposal,sourceFiles,commands:["npm run test:decision"],driver:driver(0),proposeRepair:async()=>null});
  assert.equal(result.status,"blocked",task);
 }
});
