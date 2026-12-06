import { Render } from "@renderinc/sdk";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";

export interface RenderSandboxEnvironment {
  RENDER_API_KEY?: string;
  RENDER_WORKSPACE_ID?: string;
  RENDER_SANDBOX_SNAPSHOT_ID?: string;
  RENDER_SANDBOX_GROUP_ID?: string;
  RENDER_SANDBOX_LOCKFILE_BLOB_SHA?: string;
  RENDER_SANDBOX_PLAN?: string;
}

export interface RenderSandboxReadiness {
  configured: boolean;
  missing: Array<"RENDER_API_KEY" | "RENDER_WORKSPACE_ID" | "RENDER_SANDBOX_SNAPSHOT_ID" | "RENDER_SANDBOX_GROUP_ID" | "RENDER_SANDBOX_LOCKFILE_BLOB_SHA" | "RENDER_SANDBOX_PLAN">;
  workspaceIdPresent: boolean;
  runtimeSnapshotPresent: boolean;
}

const MAX_UPLOAD_BYTES = 200_000;
const SAFE_SANDBOX_ID = /^[A-Za-z0-9_-]{1,120}$/;
const SAFE_SNAPSHOT_ID = /^snp-[0-9a-v]{20}$/i;
const SAFE_SANDBOX_GROUP_ID = /^sbg-[0-9a-v]{20}$/i;
const SAFE_GIT_BLOB_SHA = /^[a-f0-9]{40}$/i;

export function getRenderSandboxReadiness(env: RenderSandboxEnvironment = process.env): RenderSandboxReadiness {
  const missing: RenderSandboxReadiness["missing"] = [];
  if (typeof env.RENDER_API_KEY !== "string" || !env.RENDER_API_KEY.trim()) missing.push("RENDER_API_KEY");
  if (typeof env.RENDER_WORKSPACE_ID !== "string" || !/^tea-[a-z0-9]+$/i.test(env.RENDER_WORKSPACE_ID.trim())) missing.push("RENDER_WORKSPACE_ID");
  if (typeof env.RENDER_SANDBOX_SNAPSHOT_ID !== "string" || !SAFE_SNAPSHOT_ID.test(env.RENDER_SANDBOX_SNAPSHOT_ID.trim())) missing.push("RENDER_SANDBOX_SNAPSHOT_ID");
  if (typeof env.RENDER_SANDBOX_GROUP_ID !== "string" || !SAFE_SANDBOX_GROUP_ID.test(env.RENDER_SANDBOX_GROUP_ID.trim())) missing.push("RENDER_SANDBOX_GROUP_ID");
  if (typeof env.RENDER_SANDBOX_LOCKFILE_BLOB_SHA !== "string" || !SAFE_GIT_BLOB_SHA.test(env.RENDER_SANDBOX_LOCKFILE_BLOB_SHA.trim())) missing.push("RENDER_SANDBOX_LOCKFILE_BLOB_SHA");
  if (typeof env.RENDER_SANDBOX_PLAN !== "string" || !/^[a-z0-9][a-z0-9-]{1,63}$/i.test(env.RENDER_SANDBOX_PLAN.trim())) missing.push("RENDER_SANDBOX_PLAN");
  const workspaceIdPresent = typeof env.RENDER_WORKSPACE_ID === "string" && /^tea-[a-z0-9]+$/i.test(env.RENDER_WORKSPACE_ID.trim());
  const runtimeSnapshotPresent = typeof env.RENDER_SANDBOX_SNAPSHOT_ID === "string" &&
    SAFE_SNAPSHOT_ID.test(env.RENDER_SANDBOX_SNAPSHOT_ID.trim()) &&
    typeof env.RENDER_SANDBOX_GROUP_ID === "string" &&
    SAFE_SANDBOX_GROUP_ID.test(env.RENDER_SANDBOX_GROUP_ID.trim()) &&
    typeof env.RENDER_SANDBOX_LOCKFILE_BLOB_SHA === "string" &&
    SAFE_GIT_BLOB_SHA.test(env.RENDER_SANDBOX_LOCKFILE_BLOB_SHA.trim()) &&
    typeof env.RENDER_SANDBOX_PLAN === "string" &&
    /^[a-z0-9][a-z0-9-]{1,63}$/i.test(env.RENDER_SANDBOX_PLAN.trim());
  return { configured: missing.length === 0, missing, workspaceIdPresent, runtimeSnapshotPresent };
}

/** Creates an SDK client only; it makes no Render API request. */
export function createRenderSandboxClient(env: RenderSandboxEnvironment = process.env): Render {
  const readiness = getRenderSandboxReadiness(env);
  if (!readiness.workspaceIdPresent || !env.RENDER_API_KEY?.trim()) {
    throw new Error("Render Sandbox client credentials are not configured.");
  }
  return new Render({ token: env.RENDER_API_KEY.trim(), ownerId: env.RENDER_WORKSPACE_ID!.trim() as `tea-${string}` });
}

function assertSandboxId(id: string): void {
  if (typeof id !== "string" || !SAFE_SANDBOX_ID.test(id)) throw new Error("Render Sandbox ID is malformed; refusing SDK operation.");
}

function assertUploadPath(remotePath: string): void {
  if (typeof remotePath !== "string" || !remotePath.startsWith("/workspace/") ||
      remotePath.includes("\\") || remotePath.includes("\0") ||
      remotePath.split("/").some(part => part === "." || part === "..")) {
    throw new Error("Sandbox upload path must be a safe absolute path under /workspace.");
  }
}

function assertCommand(command: string): void {
  if (typeof command !== "string" || !command.trim() || command.length > 512 || command.includes("\0")) {
    throw new Error("Sandbox command is malformed or exceeds the adapter limit.");
  }
}

/** Restores a prebuilt dependency-ready snapshot; no Sandbox is created until driver.create(). */
export function createRenderSandboxDriver(client: Render, env: RenderSandboxEnvironment = process.env): SandboxLifecycleDriver {
  const readiness = getRenderSandboxReadiness(env);
  if (!readiness.runtimeSnapshotPresent) throw new Error("A verified Render Sandbox runtime snapshot and group are required.");
  const snapshotId = env.RENDER_SANDBOX_SNAPSHOT_ID!.trim();
  const sandboxGroupId = env.RENDER_SANDBOX_GROUP_ID!.trim();
  return {
    async create(input) {
      if (!Number.isInteger(input.timeoutSeconds) || input.timeoutSeconds < 1 || input.timeoutSeconds > 600) {
        throw new Error("Sandbox timeout must be between 1 and 600 seconds.");
      }
      if (!input.networkPolicy || input.networkPolicy.type !== "deny-all") {
        throw new Error("Render Sandbox adapter requires deny-all network policy.");
      }
      const sandbox = await client.sandboxes.create({
        snapshotId, sandboxGroupId, plan: env.RENDER_SANDBOX_PLAN!.trim(), timeoutSeconds: input.timeoutSeconds,
        networkPolicy: input.networkPolicy, wait: false,
      });
      assertSandboxId(sandbox.id);
      return { id: sandbox.id };
    },
    async waitUntilRunning(id, options) {
      assertSandboxId(id);
      if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 120_000) {
        throw new Error("Sandbox readiness deadline must be between 1 and 120000 ms.");
      }
      return client.sandboxes.waitUntilRunning(id, { timeoutMs: options.timeoutMs });
    },
    async upload(id, remotePath, data) {
      assertSandboxId(id); assertUploadPath(remotePath);
      if (!(data instanceof Uint8Array) || data.byteLength > MAX_UPLOAD_BYTES) throw new Error("Sandbox upload must be Uint8Array and no larger than 200 KB.");
      await client.sandboxes.upload(id, remotePath, data);
    },
    async exec(id, command) {
      assertSandboxId(id); assertCommand(command);
      return client.sandboxes.exec(id, command);
    },
    async terminate(id) {
      assertSandboxId(id);
      await client.sandboxes.terminate(id);
    },
  };
}
