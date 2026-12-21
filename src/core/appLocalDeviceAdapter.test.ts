import test from "node:test";
import assert from "node:assert/strict";
import { createAppLocalDeviceAdapter } from "./appLocalDeviceAdapter";
import { createUnifiedJarvisOrchestrator } from "./unifiedJarvisOrchestrator";
import { parseOfflineCommand } from "../utils/offlineEngine";

test("local phone action is blocked until the exact request is approved", async () => {
  const calls: string[] = [];
  const adapter = createAppLocalDeviceAdapter({
    async setTorch(enabled) { calls.push("torch:" + enabled); return { enabled }; },
    async getBattery() { calls.push("battery"); return { batteryLevel: 0.75, isCharging: true }; },
    addNote(content, title) { calls.push("note:" + title + ":" + content); return { id: "n1" }; },
    addReminder(title) { calls.push("reminder:" + title); return { id: "r1" }; },
    openCamera() { calls.push("camera"); },
    lockApp() { calls.push("lock"); },
  }, "en-US");
  const jarvis = createUnifiedJarvisOrchestrator();

  const blocked = await jarvis.run({ text: "turn on torch", executeRequested: true, adapter });
  assert.equal(blocked.execution?.status, "blocked");
  assert.deepEqual(calls, []);

  const approved = await jarvis.run({
    text: "turn on torch",
    executeRequested: true,
    adapter,
    approval: { confirmationId: "torch-confirmation-0001", request: "turn on torch", toolId: "device_bridge" },
  });
  assert.equal(approved.execution?.status, "completed");
  assert.deepEqual(calls, ["torch:true"]);
});

test("battery read reports unavailable data instead of guessing", async () => {
  const adapter = createAppLocalDeviceAdapter({
    async setTorch(enabled) { return { enabled }; },
    async getBattery() { return { batteryLevel: null, isCharging: null }; },
    addNote() { return { id: "n1" }; },
    addReminder() { return { id: "r1" }; },
    openCamera() {},
    lockApp() {},
  }, "en-US");
  const result = await adapter.execute("battery status", { id: "execute", title: "", purpose: "", risk: "medium", requiresApproval: true, status: "proposed" });
  assert.equal(result.ok, false);
  assert.match(result.summary, /unavailable/);
});

test("notes and reminders stay local and camera is a panel action", async () => {
  const calls: string[] = [];
  const adapter = createAppLocalDeviceAdapter({
    async setTorch(enabled) { return { enabled }; },
    async getBattery() { return { batteryLevel: 1, isCharging: false }; },
    addNote(content, title) { calls.push("note:" + title + ":" + content); return { id: "n1" }; },
    addReminder(title) { calls.push("reminder:" + title); return { id: "r1" }; },
    openCamera() { calls.push("camera"); },
    lockApp() {},
  }, "en-US");
  const step = { id: "execute", title: "", purpose: "", risk: "medium" as const, requiresApproval: true, status: "proposed" as const };
  assert.equal((await adapter.execute("write note buy milk", step)).ok, true);
  assert.equal((await adapter.execute("remind me to call home", step)).ok, true);
  assert.equal((await adapter.execute("open camera", step)).ok, true);
  assert.deepEqual(calls, ["note:MRUNEEL Note:buy milk", "reminder:call home", "camera"]);
});

test("app lock action requires Unified Core approval before locking", async () => {
  const calls: string[] = [];
  const adapter = createAppLocalDeviceAdapter({
    async setTorch(enabled) { return { enabled }; },
    async getBattery() { return { batteryLevel: 1, isCharging: false }; },
    addNote() { return { id: "n1" }; },
    addReminder() { return { id: "r1" }; },
    openCamera() {},
    lockApp() { calls.push("lock"); },
  }, "en-US");
  const jarvis = createUnifiedJarvisOrchestrator();
  const blocked = await jarvis.run({ text: "lock app", executeRequested: true, adapter });
  assert.equal(blocked.execution?.status, "blocked");
  assert.deepEqual(calls, []);
  const approved = await jarvis.run({
    text: "lock app",
    executeRequested: true,
    adapter,
    approval: { confirmationId: "lock-confirmation-0001", request: "lock app", toolId: "device_bridge" },
  });
  assert.equal(approved.execution?.status, "completed");
  assert.deepEqual(calls, ["lock"]);
});

test("clock commands do not accidentally trigger the app lock intent", () => {
  assert.notEqual(parseOfflineCommand("open clock app", "en-US").type, "LOCK_SYSTEM");
  assert.equal(parseOfflineCommand("lock app", "en-US").type, "LOCK_SYSTEM");
});
