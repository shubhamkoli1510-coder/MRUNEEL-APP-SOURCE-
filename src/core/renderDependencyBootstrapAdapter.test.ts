import test from "node:test";
import assert from "node:assert/strict";
import { createRenderDependencyBootstrapDriver } from "./renderDependencyBootstrapAdapter";
import type { Render } from "@renderinc/sdk";

test("maps bootstrap install and filesystem snapshot operations to Render SDK", async () => {
  const calls: unknown[][] = [];
  const stream = (async function* () {
    yield { type: "exit", exit_code: 0 } as const;
  })();
  const fake = {
    sandboxes: {
      create: async (input: unknown) => {
        calls.push(["create", input]);
        return { id: "sbx-bootstrap", sandboxGroupId: "grp-bootstrap" };
      },
      waitUntilRunning: async (id: string, options: unknown) => { calls.push(["running", id, options]); },
      upload: async (id: string, path: string, data: Uint8Array, _owner: unknown, options: unknown) => {
        calls.push(["upload", id, path, data.byteLength, options]);
      },
      exec: async (id: string, command: string, _owner: unknown, signal: unknown) => {
        calls.push(["exec", id, command, signal]);
        return stream;
      },
      snapshots: {
        create: async (input: unknown) => {
          calls.push(["snapshot.create", input]);
          return { id: "snp-dependencies", sandboxGroupId: "grp-bootstrap" };
        },
        waitUntilAvailable: async (input: unknown, options: unknown) => {
          calls.push(["snapshot.wait", input, options]);
          return { id: "snp-dependencies", sandboxGroupId: "grp-bootstrap", status: "available" };
        },
      },
      terminate: async (id: string) => { calls.push(["terminate", id]); },
    },
  } as unknown as Render;
  const driver = createRenderDependencyBootstrapDriver(fake);
  const create = await driver.create({
    timeoutSeconds: 600,
    idleTimeoutSeconds: 300,
    plan: "1c-2g",
    networkPolicy: { type: "allow-list", rules: [{ domain: "registry.npmjs.org" }] },
  });
  assert.deepEqual(create, { id: "sbx-bootstrap", sandboxGroupId: "grp-bootstrap" });
  const waitController = new AbortController();
  await driver.waitUntilRunning(create.id, { timeoutMs: 120_000, signal: waitController.signal });
  await driver.upload(create.id, "/workspace/package.json", new Uint8Array([1]), {
    signal: new AbortController().signal,
  });
  assert.equal(await driver.exec(create.id, "npm ci", new AbortController().signal), stream);
  const snapshot = await driver.captureFilesystemSnapshot(create.id, "filesystem");
  assert.deepEqual(snapshot, { id: "snp-dependencies", sandboxGroupId: "grp-bootstrap" });
  const available = await driver.waitForSnapshot(snapshot.sandboxGroupId, snapshot.id, {
    timeoutMs: 300_000, signal: new AbortController().signal,
  });
  assert.equal(available.status, "available");
  await driver.terminate(create.id);
  assert.deepEqual(calls.map(call => call[0]), [
    "create", "running", "upload", "exec", "snapshot.create", "snapshot.wait", "terminate",
  ]);
  assert.deepEqual(calls[0][1], {
    timeoutSeconds: 600,
    idleTimeoutSeconds: 300,
    plan: "1c-2g",
    networkPolicy: { type: "allow-list", rules: [{ domain: "registry.npmjs.org" }] },
    wait: false,
  });
  assert.deepEqual(calls[4][1], {
    sandboxId: "sbx-bootstrap", kind: "filesystem", wait: false,
  });
});
