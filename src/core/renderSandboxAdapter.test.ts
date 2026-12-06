import test from "node:test";
import assert from "node:assert/strict";
import { createRenderSandboxClient, createRenderSandboxDriver, getRenderSandboxReadiness } from "./renderSandboxAdapter";
import type { Render } from "@renderinc/sdk";

const testSandboxEnv = { RENDER_API_KEY: "test-token", RENDER_WORKSPACE_ID: "tea-dbotcbhsrm7s73d24jrg", RENDER_SANDBOX_SNAPSHOT_ID: "snp-abcdefghijklmnopqrst", RENDER_SANDBOX_GROUP_ID: "sbg-abcdefghijklmnopqrst", RENDER_SANDBOX_LOCKFILE_BLOB_SHA: "a".repeat(40), RENDER_SANDBOX_PLAN: "test-plan" };

test("reports missing Render credentials without exposing secret values", () => {
  const readiness = getRenderSandboxReadiness({});
  assert.equal(readiness.configured, false);
  assert.deepEqual(readiness.missing, ["RENDER_API_KEY", "RENDER_WORKSPACE_ID", "RENDER_SANDBOX_SNAPSHOT_ID", "RENDER_SANDBOX_GROUP_ID", "RENDER_SANDBOX_LOCKFILE_BLOB_SHA","RENDER_SANDBOX_PLAN"]);
  assert.equal(JSON.stringify(readiness).includes("secret"), false);
});

test("rejects malformed workspace identifiers", () => {
  const readiness = getRenderSandboxReadiness({
    RENDER_API_KEY: "test-token",
    RENDER_WORKSPACE_ID: "not-a-workspace",
  });
  assert.equal(readiness.configured, false);
  assert.deepEqual(readiness.missing, ["RENDER_WORKSPACE_ID", "RENDER_SANDBOX_SNAPSHOT_ID", "RENDER_SANDBOX_GROUP_ID", "RENDER_SANDBOX_LOCKFILE_BLOB_SHA","RENDER_SANDBOX_PLAN"]);
});

test("accepts configured server-side credentials", () => {
  const readiness = getRenderSandboxReadiness({
    RENDER_API_KEY: "test-token",
    RENDER_WORKSPACE_ID: "tea-dbotcbhsrm7s73d24jrg",
    RENDER_SANDBOX_SNAPSHOT_ID: "snp-abcdefghijklmnopqrst",
    RENDER_SANDBOX_GROUP_ID: "sbg-abcdefghijklmnopqrst",
    RENDER_SANDBOX_LOCKFILE_BLOB_SHA: "a".repeat(40), RENDER_SANDBOX_PLAN: "test-plan",
  });
  assert.equal(readiness.configured, true);
  assert.deepEqual(readiness.missing, []);
  assert.equal(readiness.runtimeSnapshotPresent, true);
});

test("fails closed before constructing a client when credentials are absent", () => {
  assert.throws(
    () => createRenderSandboxClient({}),
    /client credentials/,
  );
});

test("constructs an SDK client without making a network request", () => {
  const client = createRenderSandboxClient({
    RENDER_API_KEY: "test-token",
    RENDER_WORKSPACE_ID: "tea-dbotcbhsrm7s73d24jrg",
    RENDER_SANDBOX_SNAPSHOT_ID: "snp-abcdefghijklmnopqrst",
    RENDER_SANDBOX_GROUP_ID: "sbg-abcdefghijklmnopqrst",
  });
  assert.ok(client.sandboxes);
});


test("maps lifecycle driver operations to Render SDK v1.9.0 without eager calls", async () => {
  const calls: unknown[][] = [];
  const stream = (async function* () {
    yield { type: "exit", exit_code: 0 } as const;
  })();
  const fake = {
    sandboxes: {
      create: async (input: unknown) => { calls.push(["create", input]); return { id: "sbx-mock" }; },
      waitUntilRunning: async (id: string, options: unknown) => { calls.push(["wait", id, options]); return {}; },
      upload: async (id: string, path: string, data: Uint8Array) => { calls.push(["upload", id, path, data.byteLength]); },
      exec: async (id: string, command: string) => { calls.push(["exec", id, command]); return stream; },
      terminate: async (id: string) => { calls.push(["terminate", id]); },
    },
  } as unknown as Render;
  const driver = createRenderSandboxDriver(fake, {
    RENDER_API_KEY: "test-token", RENDER_WORKSPACE_ID: "tea-dbotcbhsrm7s73d24jrg",
    RENDER_SANDBOX_SNAPSHOT_ID: "snp-abcdefghijklmnopqrst", RENDER_SANDBOX_GROUP_ID: "sbg-abcdefghijklmnopqrst", RENDER_SANDBOX_LOCKFILE_BLOB_SHA: "a".repeat(40), RENDER_SANDBOX_PLAN: "test-plan",
  });
  assert.deepEqual(calls, []);

  assert.deepEqual(await driver.create({
    timeoutSeconds: 30,
    networkPolicy: { type: "deny-all" },
  }), { id: "sbx-mock" });
  await driver.waitUntilRunning("sbx-mock", { timeoutMs: 5000 });
  await driver.upload("sbx-mock", "/workspace/a.ts", new Uint8Array([1, 2]));
  assert.equal(await driver.exec("sbx-mock", "npm run test"), stream);
  await driver.terminate("sbx-mock");

  assert.deepEqual(calls.map((call) => call[0]), [
    "create", "wait", "upload", "exec", "terminate",
  ]);
  assert.deepEqual(calls[0][1], {
    snapshotId: "snp-abcdefghijklmnopqrst",
    sandboxGroupId: "sbg-abcdefghijklmnopqrst",
    plan: "test-plan",
    timeoutSeconds: 30,
    networkPolicy: { type: "deny-all" },
    wait: false,
  });
});

test("rejects malformed Sandbox IDs before any SDK operation", async () => {
  const calls: string[] = [];
  const fake = { sandboxes: {
    create: async () => ({ id: "sbx-mock" }),
    waitUntilRunning: async () => { calls.push("wait"); },
    upload: async () => { calls.push("upload"); },
    exec: async () => { calls.push("exec"); return (async function*(){})(); },
    terminate: async () => { calls.push("terminate"); },
  }} as unknown as Render;
  const driver = createRenderSandboxDriver(fake, testSandboxEnv);
  await assert.rejects(driver.waitUntilRunning("../bad", { timeoutMs: 10 }), /malformed/);
  await assert.rejects(driver.upload("bad id", "/workspace/x.ts", new Uint8Array()), /malformed/);
  await assert.rejects(driver.exec("bad id", "npm run test"), /malformed/);
  await assert.rejects(driver.terminate("bad id"), /malformed/);
  assert.deepEqual(calls, []);
});

test("rejects non-deny-all policy and invalid timeout before SDK create", async () => {
  let calls = 0;
  const fake = { sandboxes: { create: async () => { calls++; return { id: "sbx-mock" }; } } } as unknown as Render;
  const driver = createRenderSandboxDriver(fake, testSandboxEnv);
  await assert.rejects(driver.create({ timeoutSeconds: 601, networkPolicy: { type: "deny-all" } }), /timeout/);
  await assert.rejects(driver.create({ timeoutSeconds: 30, networkPolicy: { type: "allow-all" } as unknown as { type: "deny-all" } }), /deny-all/);
  assert.equal(calls, 0);
});

test("rejects unsafe upload paths and oversized payloads before SDK upload", async () => {
  let calls = 0;
  const fake = { sandboxes: { upload: async () => { calls++; } } } as unknown as Render;
  const driver = createRenderSandboxDriver(fake, testSandboxEnv);
  await assert.rejects(driver.upload("sbx-mock", "/workspace/../secret", new Uint8Array([1])), /safe absolute path/);
  await assert.rejects(driver.upload("sbx-mock", "/tmp/file", new Uint8Array([1])), /safe absolute path/);
  await assert.rejects(driver.upload("sbx-mock", "/workspace/file", new Uint8Array(200_001)), /200 KB/);
  assert.equal(calls, 0);
});

test("rejects oversized or empty commands", async () => {
  let calls = 0;
  const fake = { sandboxes: { exec: async () => { calls++; return (async function*(){})(); } } } as unknown as Render;
  const driver = createRenderSandboxDriver(fake, testSandboxEnv);
  await assert.rejects(driver.exec("sbx-mock", ""), /malformed/);
  await assert.rejects(driver.exec("sbx-mock", "x".repeat(513)), /malformed/);
  assert.equal(calls, 0);
});

test("rejects malformed Sandbox ID returned by create", async () => {
  const fake = { sandboxes: { create: async () => ({ id: "bad id" }) } } as unknown as Render;
  const driver = createRenderSandboxDriver(fake, testSandboxEnv);
  await assert.rejects(driver.create({ timeoutSeconds: 30, networkPolicy: { type: "deny-all" } }), /malformed/);
});
