import test from "node:test";
import assert from "node:assert/strict";
import { createUnifiedJarvisOrchestrator } from "./unifiedJarvisOrchestrator";

const approval = (request: string, toolId = "device_bridge", confirmationId = "confirmation-000001") => ({
  request,
  toolId,
  confirmationId,
});

test("unified entry point is plan-only by default", async () => {
  let called = false;
  const jarvis = createUnifiedJarvisOrchestrator();
  const result = await jarvis.run({
    text: "open camera",
    adapter: { id: "device_bridge", risk: "medium", execute: async () => { called = true; return { ok: true, summary: "opened" }; } },
    approval: approval("open camera"),
  });
  assert.equal(result.execution, null);
  assert.equal(called, false);
  assert.equal(result.turn.executionStarted, false);
});

test("registered Android adapter executes only after exact-request approval", async () => {
  let called = false;
  const jarvis = createUnifiedJarvisOrchestrator();
  const adapter = { id: "device_bridge", risk: "medium" as const, execute: async () => { called = true; return { ok: true as const, summary: "opened" }; } };
  const blocked = await jarvis.run({ text: "open camera", executeRequested: true, adapter });
  assert.equal(blocked.execution?.status, "blocked");
  assert.equal(called, false);
  const allowed = await jarvis.run({ text: "open camera", executeRequested: true, adapter, approval: approval("open camera") });
  assert.equal(allowed.execution?.status, "completed");
  assert.equal(allowed.execution?.stepId, "execute");
  assert.equal(called, true);
});

test("approval must match exact request and adapter", async () => {
  let called = false;
  const jarvis = createUnifiedJarvisOrchestrator();
  const result = await jarvis.run({
    text: "fix this bug",
    executeRequested: true,
    adapter: { id: "coding_lab", risk: "medium", execute: async () => { called = true; return { ok: true, summary: "proposal prepared" }; } },
    approval: approval("fix a different bug", "coding_lab"),
  });
  assert.equal(result.execution?.status, "blocked");
  assert.equal(called, false);
});

test("unrouted high-risk action cannot execute", async () => {
  let called = false;
  const jarvis = createUnifiedJarvisOrchestrator();
  const result = await jarvis.run({
    text: "send a message",
    executeRequested: true,
    adapter: { id: "external_action", risk: "high", execute: async () => { called = true; return { ok: true, summary: "sent" }; } },
    approval: approval("send a message", "external_action"),
  });
  assert.equal(result.execution?.status, "adapter_unavailable");
  assert.equal(called, false);
});

test("approval IDs are one-use within an orchestrator instance", async () => {
  const jarvis = createUnifiedJarvisOrchestrator();
  let calls = 0;
  const input = {
    text: "fix this bug",
    executeRequested: true,
    adapter: { id: "coding_lab", risk: "medium" as const, execute: async () => { calls += 1; return { ok: true as const, summary: "proposal prepared" }; } },
    approval: approval("fix this bug", "coding_lab", "one-time-confirmation-1234"),
  };
  const first = await jarvis.run(input);
  const second = await jarvis.run(input);
  assert.equal(first.execution?.status, "completed");
  assert.equal(second.execution?.status, "blocked");
  assert.equal(calls, 1);
});

test("failed adapter is never reported as completed", async () => {
  const jarvis = createUnifiedJarvisOrchestrator();
  const result = await jarvis.run({
    text: "fix this bug",
    executeRequested: true,
    adapter: { id: "coding_lab", risk: "medium", execute: async () => ({ ok: false, summary: "proposal rejected" }) },
    approval: approval("fix this bug", "coding_lab", "failure-confirmation-1234"),
  });
  assert.equal(result.execution?.status, "failed");
  assert.equal(result.execution?.summary, "proposal rejected");
});

test("unified entry point preserves voice source metadata", async () => {
  const jarvis = createUnifiedJarvisOrchestrator();
  const result = await jarvis.run({ text: "What time is it?", source: "voice" });
  assert.equal(result.turn.source, "voice");
  assert.equal(result.turn.perceptionSummary, null);
});

test("unified entry point carries bounded vision context", async () => {
  const jarvis = createUnifiedJarvisOrchestrator();
  const result = await jarvis.run({
    text: "Describe this scene",
    source: "vision",
    perceptionSummary: "A person standing beside a blue car.",
  });
  assert.equal(result.turn.source, "vision");
  assert.equal(result.turn.perceptionSummary, "A person standing beside a blue car.");
});
