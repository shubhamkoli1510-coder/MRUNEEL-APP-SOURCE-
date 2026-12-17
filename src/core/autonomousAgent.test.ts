import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JarvisAgent, type JarvisBrain, type JarvisMemory, type JarvisPlan } from "./autonomousAgent";

function setup(plan: JarvisPlan) {
  const brain: JarvisBrain = {
    async create_plan(input) {
      assert.equal(input.user_input, "do the task");
      assert.deepEqual(input.available_tools, ["safe.read", "device.send"]);
      return plan;
    },
    async review_code(_source, options) {
      assert.equal(options.propose_changes_only, true);
      return { proposal: "review only" };
    },
  };
  const memory: JarvisMemory = {
    async retrieve(query) {
      assert.equal(query, "do the task");
      return ["approved ordinary memory"];
    },
  };
  return new JarvisAgent(brain, memory);
}

describe("JarvisAgent", () => {
  it("creates a plan with memory and only registered tools", async () => {
    const agent = setup({ steps: [] });
    agent.register_tool({ name: "safe.read", description: "Read", execute: () => "ok" });
    agent.register_tool({ name: "device.send", description: "Send", execute: () => "sent", requires_approval: true });
    const plan = await agent.think("do the task");
    assert.deepEqual(plan.steps, []);
  });

  it("does not execute an approval-required tool without its exact approval", async () => {
    let calls = 0;
    const agent = setup({ steps: [{ tool: "device.send", arguments: {} }] });
    agent.register_tool({ name: "safe.read", description: "Read", execute: () => "ok" });
    agent.register_tool({ name: "device.send", description: "Send", execute: () => { calls++; return "sent"; }, requires_approval: true });
    const results = await agent.execute(await agent.think("do the task"));
    assert.equal(calls, 0);
    assert.equal(results[0].status, "approval_required");
  });

  it("executes an approved tool and reports its adapter result", async () => {
    const agent = setup({ steps: [{ tool: "device.send", arguments: { recipient: "user-confirmed" } }] });
    agent.register_tool({ name: "safe.read", description: "Read", execute: () => "ok" });
    agent.register_tool({ name: "device.send", description: "Send", execute: args => ({ sentTo: args.recipient }), requires_approval: true });
    const results = await agent.execute(await agent.think("do the task"), { approvedTools: new Set(["device.send"]) });
    assert.deepEqual(results, [{ status: "completed", tool: "device.send", result: { sentTo: "user-confirmed" } }]);
  });

  it("stops the sequence when a tool fails", async () => {
    let laterCalls = 0;
    const agent = setup({ steps: [{ tool: "safe.read", arguments: {} }, { tool: "safe.read", arguments: {} }] });
    agent.register_tool({ name: "safe.read", description: "Read", execute: () => { laterCalls++; throw new Error("failed"); } });
    const results = await agent.execute(await agent.think("do the task"));
    assert.equal(results[0].status, "failed");
    assert.equal(laterCalls, 1);
  });

  it("never runs unknown tools and reviews code in proposal-only mode", async () => {
    const agent = setup({ steps: [{ tool: "unknown.tool", arguments: {} }] });
    agent.register_tool({ name: "safe.read", description: "Read", execute: () => "ok" });
    const results = await agent.execute(await agent.think("do the task"));
    assert.equal(results[0].status, "unavailable");
    assert.deepEqual(await agent.improve("const x = 1;"), { proposal: "review only" });
  });
});
