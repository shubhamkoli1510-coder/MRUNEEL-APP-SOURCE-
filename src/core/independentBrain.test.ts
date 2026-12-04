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
