import test from "node:test";
import assert from "node:assert/strict";
import { createLocalBrainAdapter, type LocalBrainNativePlugin, type LocalBrainStatus } from "./localBrainBridge";

const readyStatus: LocalBrainStatus = {
  available: true,
  initialized: true,
  modelInstalled: true,
  modelBytes: 584_417_280,
  provider: "local-model",
};

function mockPlugin(overrides: Partial<LocalBrainNativePlugin> = {}) {
  const calls: string[] = [];
  const plugin: LocalBrainNativePlugin = {
    async getStatus() { calls.push("status"); return readyStatus; },
    async initialize() { calls.push("initialize"); return { ready: true, message: "ready" }; },
    async generate({ prompt }) { calls.push("generate:" + prompt); return { text: "  local answer  ", provider: "local-model", offline: true }; },
    async importModel({ expectedSha256 }) { calls.push("import:" + expectedSha256); return { installed: true, fileName: "model.litertlm", modelBytes: readyStatus.modelBytes, sha256: expectedSha256 }; },
    ...overrides,
  };
  return { plugin, calls };
}

test("does not claim local availability when no model is installed", async () => {
  const { plugin, calls } = mockPlugin({ async getStatus() { calls.push("status"); return { ...readyStatus, modelInstalled: false }; } });
  const adapter = createLocalBrainAdapter(plugin);
  assert.equal(await adapter.isAvailable(), false);
  assert.deepEqual(calls, ["status"]);
});

test("initializes an imported model and verifies the refreshed native status", async () => {
  let reads = 0;
  const { plugin, calls } = mockPlugin({
    async getStatus() { calls.push("status"); reads += 1; return { ...readyStatus, initialized: reads > 1 }; },
  });
  const adapter = createLocalBrainAdapter(plugin);
  assert.equal(await adapter.isAvailable(), true);
  assert.deepEqual(calls, ["status", "initialize", "status"]);
});

test("fails closed when native initialization is not ready or throws", async () => {
  const notReady = mockPlugin({ async getStatus() { return { ...readyStatus, initialized: false }; }, async initialize() { return { ready: false, message: "not ready" }; } });
  assert.equal(await createLocalBrainAdapter(notReady.plugin).isAvailable(), false);
  const throws = mockPlugin({ async getStatus() { throw new Error("native unavailable"); } });
  assert.equal(await createLocalBrainAdapter(throws.plugin).isAvailable(), false);
});

test("returns only trimmed output explicitly identified as offline local inference", async () => {
  const { plugin, calls } = mockPlugin();
  const adapter = createLocalBrainAdapter(plugin);
  assert.equal(await adapter.generate("hello"), "local answer");
  assert.deepEqual(calls, ["generate:hello"]);
  const unexpected = mockPlugin({ async generate() { return { text: "cloud", provider: "local-model", offline: false } as never; } });
  await assert.rejects(() => createLocalBrainAdapter(unexpected.plugin).generate("hello"), /unexpected provider/);
});

test("validates and normalizes the trusted model SHA-256 before native import", async () => {
  const { plugin, calls } = mockPlugin();
  const adapter = createLocalBrainAdapter(plugin);
  await assert.rejects(() => adapter.importModel("bad-hash"), /64 hexadecimal/);
  const hash = "A".repeat(64);
  await adapter.importModel(hash);
  assert.deepEqual(calls, ["import:" + "a".repeat(64)]);
});

test("reports unavailable status instead of throwing on unsupported platforms", async () => {
  const { plugin } = mockPlugin({ async getStatus() { throw new Error("not Android"); } });
  assert.equal(await createLocalBrainAdapter(plugin).getStatus(), null);
});
