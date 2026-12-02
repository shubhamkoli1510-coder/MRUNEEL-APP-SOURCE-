import test from "node:test";
import assert from "node:assert/strict";
import { runAgentRuntime } from "./agentRuntime";

test("clarifies empty requests without invoking an adapter", async () => {
  let called = false;
  const result = await runAgentRuntime({ text: " ", adapter: { id: "device_bridge", risk: "low", execute: async () => { called = true; return { ok: true, summary: "done" }; } } });
  assert.equal(result.status, "clarify");
  assert.equal(called, false);
});

test("device actions require explicit approval before the adapter is called", async () => {
  let called = false;
  const result = await runAgentRuntime({ text: "open camera", adapter: { id: "device_bridge", risk: "medium", execute: async () => { called = true; return { ok: true, summary: "done" }; } } });
  assert.equal(result.status, "approval_required");
  assert.equal(called, false);
});

test("approved allowlisted device requests use the connected adapter", async () => {
  let called = false;
  const result = await runAgentRuntime({ text: "open camera", approved: true, adapter: { id: "device_bridge", risk: "medium", execute: async () => { called = true; return { ok: true, summary: "done" }; } } });
  assert.equal(result.status, "completed");
  assert.equal(called, true);
  assert.equal(result.execution?.executionStarted, true);
});

test("Accessibility scroll commands route through the approved device adapter", async () => {
  let called = false;
  const result = await runAgentRuntime({ text: "scroll down", approved: true, adapter: { id: "device_bridge", risk: "medium", execute: async () => { called = true; return { ok: true, summary: "scroll confirmed" }; } } });
  assert.equal(result.status, "completed");
  assert.equal(called, true);
  assert.equal(result.execution?.summary, "scroll confirmed");
});

test("coding requests are handed to review and never auto-applied", async () => {
  let called = false;
  const result = await runAgentRuntime({ text: "fix this bug in App.tsx", approved: true, adapter: { id: "coding_lab", risk: "medium", execute: async () => { called = true; return { ok: true, summary: "changed" }; } } });
  assert.equal(result.status, "coding_review_handoff");
  assert.equal(result.turn.executionStarted, false);
  assert.equal(called, false);
});

test("conversation requests are handed to provider without inventing a response", async () => {
  const result = await runAgentRuntime({ text: "tell me a joke" });
  assert.equal(result.status, "provider_handoff");
  assert.equal(result.execution, null);
  assert.match(result.summary, /did not claim a provider response/);
});

test("sensitive action waits for explicit approval", async () => {
  let called = false;
  const result = await runAgentRuntime({ text: "send a message", adapter: { id: "external_action", risk: "high", execute: async () => { called = true; return { ok: true, summary: "sent" }; } } });
  assert.equal(result.status, "approval_required");
  assert.equal(called, false);
});
