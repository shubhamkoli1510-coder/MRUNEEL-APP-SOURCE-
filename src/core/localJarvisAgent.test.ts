import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createLocalJarvisAgent, type LocalJarvisActions } from "./localJarvisAgent";
import type { OfflineAction } from "../utils/offlineEngine";

function makeActions() {
  const calls: string[] = [];
  const actions: LocalJarvisActions = {
    async setTorch(enabled) { calls.push("torch:" + enabled); return { enabled }; },
    async getBattery() { calls.push("battery"); return { batteryLevel: 0.8, isCharging: false }; },
    addNote(content, title) { calls.push("note:" + title + ":" + content); return { id: "note-1" }; },
    addReminder(title) { calls.push("reminder:" + title); return { id: "reminder-1" }; },
    openCamera() { calls.push("camera"); },
  };
  return { calls, actions };
}

describe("local JARVIS app agent", () => {
  it("executes only the parsed torch request through its registered tool", async () => {
    const { calls, actions } = makeActions();
    const intent: OfflineAction = { type: "TOGGLE_TORCH", spokenResponse: "turn torch on", payload: { state: true } };
    const agent = createLocalJarvisAgent(intent, actions, "approved local context");
    const plan = await agent.think("turn torch on");
    const results = await agent.execute(plan);
    assert.deepEqual(calls, ["torch:true"]);
    assert.equal(results[0].status, "completed");
    assert.equal(results[0].tool, "device.torch.set");
  });

  it("saves notes and reminders locally with explicit user content", async () => {
    const { calls, actions } = makeActions();
    const noteAgent = createLocalJarvisAgent({ type: "ADD_NOTE", spokenResponse: "saved", payload: { content: "buy milk", title: "List" } }, actions);
    await noteAgent.execute(await noteAgent.think("save note"));
    const reminderAgent = createLocalJarvisAgent({ type: "SET_REMINDER", spokenResponse: "saved", payload: { title: "Call home" } }, actions);
    await reminderAgent.execute(await reminderAgent.think("remind me"));
    assert.deepEqual(calls, ["note:List:buy milk", "reminder:Call home"]);
  });

  it("does not register external-action tools or broaden a request", async () => {
    const { actions } = makeActions();
    const agent = createLocalJarvisAgent({ type: "OPEN_CAMERA", spokenResponse: "open camera" }, actions);
    const tools = agent.list_tools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), [
      "device.battery.read",
      "device.camera.open",
      "device.torch.set",
      "memory.note.save",
      "memory.reminder.save",
    ]);
    const plan = await agent.think("open camera");
    assert.equal(plan.steps.length, 1);
    assert.equal(plan.steps[0].tool, "device.camera.open");
  });

  it("does not invent a tool for unsupported intent types", async () => {
    const { calls, actions } = makeActions();
    const agent = createLocalJarvisAgent({ type: "UNKNOWN", spokenResponse: "unknown" }, actions);
    const results = await agent.execute(await agent.think("unknown"));
    assert.deepEqual(results, []);
    assert.deepEqual(calls, []);
  });
});
