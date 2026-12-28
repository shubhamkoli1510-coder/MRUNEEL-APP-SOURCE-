import test from "node:test";
import assert from "node:assert/strict";
import { createRenderSnapshotPreparationDriver } from "./renderSandboxSnapshotAdapter";

test("captures filesystem snapshot and restores with deny-all egress", async () => {
  const calls: unknown[] = [];
  const client = {
    sandboxes: {
      snapshots: {
        create: async (input: unknown) => {
          calls.push(["snapshot.create", input]);
          return { id: "snp-test", sandboxGroupId: "grp-test" };
        },
        waitUntilAvailable: async (input: unknown, options: unknown) => {
          calls.push(["snapshot.wait", input, options]);
        },
      },
      create: async (input: unknown) => {
        calls.push(["sandbox.restore", input]);
        return { id: "sbx-restored" };
      },
      waitUntilRunning: async (id: string, options: unknown) => {
        calls.push(["sandbox.wait", id, options]);
      },
      terminate: async (id: string) => {
        calls.push(["sandbox.terminate", id]);
      },
    },
  };
  const driver = createRenderSnapshotPreparationDriver(client as never);
  const snapshot = await driver.createSnapshot("sbx-bootstrap");
  assert.deepEqual(snapshot, { id: "snp-test", sandboxGroupId: "grp-test" });
  await driver.waitForSnapshot(snapshot.id, snapshot.sandboxGroupId, 90_000);
  const restored = await driver.restoreSnapshot(snapshot.id, snapshot.sandboxGroupId, 180);
  assert.deepEqual(restored, { id: "sbx-restored" });
  await driver.waitForSandbox(restored.id, 60_000);
  await driver.terminate(restored.id);
  assert.deepEqual(calls, [
    ["snapshot.create", { sandboxId: "sbx-bootstrap", kind: "filesystem", wait: false }],
    ["snapshot.wait", { snapshotId: "snp-test", sandboxGroupId: "grp-test" }, { timeoutMs: 90_000 }],
    ["sandbox.restore", {
      snapshotId: "snp-test", sandboxGroupId: "grp-test", timeoutSeconds: 180,
      networkPolicy: { type: "deny-all" }, wait: false,
    }],
    ["sandbox.wait", "sbx-restored", { timeoutMs: 60_000 }],
    ["sandbox.terminate", "sbx-restored"],
  ]);
});
