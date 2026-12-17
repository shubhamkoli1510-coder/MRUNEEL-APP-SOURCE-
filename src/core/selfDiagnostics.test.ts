import test from "node:test";
import assert from "node:assert/strict";
import { SelfDiagnosticsRegistry } from "./selfDiagnostics";

test("collects failures from registered read-only checks", async () => {
  const registry = new SelfDiagnosticsRegistry();
  registry.register({
    id: "voice-runtime",
    title: "Voice runtime health",
    severity: "high",
    affectedFiles: ["src/core/voiceRuntime.ts"],
    async run() { return { healthy: false, evidence: "Speech recognizer unavailable." }; },
  });
  const findings = await registry.collect();
  assert.equal(findings.length, 1);
  assert.equal(findings[0].id, "voice-runtime");
});

test("retains manual failure reports and clears recovered failures", async () => {
  const registry = new SelfDiagnosticsRegistry();
  registry.reportFailure({
    id: "reported-error",
    title: "Captured runtime error",
    severity: "medium",
    evidence: "A runtime error was captured.",
    affectedFiles: ["src/App.tsx"],
  });
  assert.equal((await registry.collect()).length, 1);
  registry.clearFailure("reported-error");
  assert.equal((await registry.collect()).length, 0);
});

test("isolates a throwing check and records it as a finding", async () => {
  const registry = new SelfDiagnosticsRegistry();
  registry.register({
    id: "backend-health",
    title: "Backend health",
    severity: "critical",
    affectedFiles: ["src/core/brainRouter.ts"],
    async run() { throw new Error("Health endpoint timed out."); },
  });
  const findings = await registry.collect();
  assert.match(findings[0].evidence, /timed out/);
});

test("removes a check when its disposer is called", async () => {
  const registry = new SelfDiagnosticsRegistry();
  const dispose = registry.register({
    id: "memory-health",
    title: "Memory health",
    severity: "low",
    affectedFiles: ["src/core/memory.ts"],
    async run() { return { healthy: false }; },
  });
  dispose();
  assert.deepEqual(await registry.collect(), []);
});
