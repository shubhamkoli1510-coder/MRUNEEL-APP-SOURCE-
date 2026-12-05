import test from "node:test";
import assert from "node:assert/strict";
import { answerWithIndependentBrain } from "./independentBrain";

test("uses local model first and never calls remote by default", async () => {
  let remoteCalls = 0;
  const result = await answerWithIndependentBrain({
    prompt: "नमस्कार",
    local: { isAvailable: async () => true, generate: async () => "स्थानिक उत्तर" },
    remote: { generate: async () => { remoteCalls++; return "remote"; } },
    offlineFallback: () => "offline",
  });
  assert.equal(result.provider, "local-model");
  assert.equal(result.offline, true);
  assert.equal(result.text, "स्थानिक उत्तर");
  assert.equal(remoteCalls, 0);
});

test("uses deterministic offline fallback when local model is absent", async () => {
  const result = await answerWithIndependentBrain({ prompt: "2+2", offlineFallback: () => "4" });
  assert.equal(result.provider, "offline-rules");
  assert.equal(result.text, "4");
  assert.equal(result.offline, true);
});

test("uses offline fallback when local runtime is unavailable", async () => {
  const result = await answerWithIndependentBrain({
    prompt: "hello",
    local: { isAvailable: async () => false, generate: async () => "should not run" },
    offlineFallback: () => "local fallback",
  });
  assert.equal(result.provider, "offline-rules");
  assert.equal(result.text, "local fallback");
});

test("local model failure does not silently trigger remote consultation", async () => {
  let remoteCalls = 0;
  const result = await answerWithIndependentBrain({
    prompt: "hello",
    local: { isAvailable: async () => { throw new Error("runtime down"); }, generate: async () => "unused" },
    remote: { generate: async () => { remoteCalls++; return "remote"; } },
    offlineFallback: () => "offline",
  });
  assert.equal(result.text, "offline");
  assert.equal(remoteCalls, 0);
});

test("remote consultant is used only after explicit opt-in", async () => {
  let remoteCalls = 0;
  const result = await answerWithIndependentBrain({
    prompt: "explain quantum physics",
    local: { isAvailable: async () => false, generate: async () => "" },
    remote: { generate: async () => { remoteCalls++; return "remote explanation"; } },
    allowRemoteConsultation: true,
    offlineFallback: () => "offline",
  });
  assert.equal(result.provider, "remote-consultant");
  assert.equal(result.offline, false);
  assert.equal(remoteCalls, 1);
});

test("remote failure falls back to offline rules", async () => {
  const result = await answerWithIndependentBrain({
    prompt: "hello",
    remote: { generate: async () => { throw new Error("network"); } },
    allowRemoteConsultation: true,
    offlineFallback: () => "offline answer",
  });
  assert.equal(result.provider, "offline-rules");
  assert.equal(result.text, "offline answer");
});

test("empty prompt never calls any provider", async () => {
  let localCalls = 0;
  const result = await answerWithIndependentBrain({
    prompt: " ",
    local: { isAvailable: async () => { localCalls++; return true; }, generate: async () => "bad" },
    offlineFallback: () => "bad",
  });
  assert.equal(result.provider, "offline-rules");
  assert.equal(localCalls, 0);
});
test("adds persona and memory context to the local model prompt only", async () => {
  let localPrompt = "";
  let remotePrompt = "";
  const result = await answerWithIndependentBrain({
    prompt: "माझी आवड काय आहे?",
    localContext: "वापरकर्त्याची आवड: कोल्हापुरी भाषा",
    local: {
      isAvailable: async () => true,
      generate: async prompt => { localPrompt = prompt; return "कोल्हापुरी भाषा"; },
    },
    remote: {
      generate: async prompt => { remotePrompt = prompt; return "remote"; },
    },
    allowRemoteConsultation: true,
    offlineFallback: () => "offline",
  });
  assert.equal(result.provider, "local-model");
  assert.match(localPrompt, /कोल्हापुरी भाषा/);
  assert.match(localPrompt, /माझी आवड काय आहे/);
  assert.equal(remotePrompt, "");
});

test("remote consultant receives only the user message, not local-only context", async () => {
  let remotePrompt = "";
  const result = await answerWithIndependentBrain({
    prompt: "Explain this",
    localContext: "PRIVATE LOCAL MEMORY",
    local: { isAvailable: async () => false, generate: async () => "unused" },
    remote: { generate: async prompt => { remotePrompt = prompt; return "remote answer"; } },
    allowRemoteConsultation: true,
    offlineFallback: () => "offline",
  });
  assert.equal(result.provider, "remote-consultant");
  assert.equal(remotePrompt, "Explain this");
  assert.doesNotMatch(remotePrompt, /PRIVATE LOCAL MEMORY/);
});


test("bounds local-only context to the native 12000-character prompt limit", async () => {
  let localPrompt = "";
  const userMessage = "CURRENT REQUEST";
  const result = await answerWithIndependentBrain({
    prompt: userMessage,
    localContext: "x".repeat(20000),
    local: {
      isAvailable: async () => true,
      generate: async prompt => { localPrompt = prompt; return "ok"; },
    },
    offlineFallback: () => "offline",
  });
  assert.equal(result.provider, "local-model");
  assert.ok(localPrompt.length <= 12000);
  assert.ok(localPrompt.endsWith(userMessage));
});

test("explicit live research preference consults the opted-in remote before local generation", async () => {
  const calls: string[] = [];
  const result = await answerWithIndependentBrain({
    prompt: "latest space news",
    preferRemoteConsultation: true,
    allowRemoteConsultation: true,
    local: { isAvailable: async () => true, generate: async () => { calls.push("local"); return "local answer"; } },
    remote: { generate: async () => { calls.push("remote"); return "grounded research with sources"; } },
    offlineFallback: () => "offline",
  });
  assert.equal(result.provider, "remote-consultant");
  assert.equal(result.text, "grounded research with sources");
  assert.deepEqual(calls, ["remote"]);
});

test("research preference never bypasses remote-consultation opt-in", async () => {
  let remoteCalls = 0;
  const result = await answerWithIndependentBrain({
    prompt: "latest space news",
    preferRemoteConsultation: true,
    allowRemoteConsultation: false,
    local: { isAvailable: async () => true, generate: async () => "local answer" },
    remote: { generate: async () => { remoteCalls++; return "remote"; } },
    offlineFallback: () => "offline",
  });
  assert.equal(result.provider, "local-model");
  assert.equal(remoteCalls, 0);
});
