import { Render } from "@renderinc/sdk";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";

export interface RenderSandboxEnvironment {
  RENDER_API_KEY?: string;
  RENDER_WORKSPACE_ID?: string;
}

export interface RenderSandboxReadiness {
  configured: boolean;
  missing: Array<"RENDER_API_KEY" | "RENDER_WORKSPACE_ID">;
  workspaceIdPresent: boolean;
}

const MAX_UPLOAD_BYTES = 200_000;
const SAFE_SANDBOX_ID = /^[A-Za-z0-9_-]{1,120}$/;

export function getRenderSandboxReadiness(
  env: RenderSandboxEnvironment = process.env,
): RenderSandboxReadiness {
  const missing: RenderSandboxReadiness["missing"] = [];
  if (typeof env.RENDER_API_KEY !== "string" || !env.RENDER_API_KEY.trim()) {
    missing.push("RENDER_API_KEY");
  }
  if (typeof env.RENDER_WORKSPACE_ID !== "string" || !/^tea-[a-z0-9]+$/i.test(env.RENDER_WORKSPACE_ID.trim())) {
    missing.push("RENDER_WORKSPACE_ID");
  }
  return {
    configured: missing.length === 0,
    missing,
    workspaceIdPresent: typeof env.RENDER_WORKSPACE_ID === "string" && /^tea-[a-z0-9]+$/i.test(env.RENDER_WORKSPACE_ID.trim()),
  };
}

/**
 * Creates an SDK client only. This function makes no Render API request and
 * does not create a Sandbox or execute commands.
 */
export function createRenderSandboxClient(
  env: RenderSandboxEnvironment = process.env,
): Render {
  const readiness = getRenderSandboxReadiness(env);
  if (!readiness.configured) {
    throw new Error(`Render Sandbox integration is not configured: ${readiness.missing.join(", ")}.`);
  }

  return new Render({
    token: env.RENDER_API_KEY!.trim(),
    ownerId: env.RENDER_WORKSPACE_ID!.trim() as `tea-${string}`,
  });
}

function assertSandboxId(id: string): void {
  if (typeof id !== "string" || !SAFE_SANDBOX_ID.test(id)) {
    throw new Error("Render Sandbox ID is malformed; refusing SDK operation.");
  }
}

function assertUploadPath(remotePath: string): void {
  if (typeof remotePath !== "string" || !remotePath.startsWith("/workspace/") ||
      remotePath.includes("\\") || remotePath.includes("\0") ||
      remotePath.split("/").some((part) => part === "." || part === "..")) {
    throw new Error("Sandbox upload path must be a safe absolute path under /workspace.");
  }
}

function assertCommand(command: string): void {
  if (typeof command !== "string" || !command.trim() || command.length > 512 || command.includes("\0")) {
    throw new Error("Sandbox command is malformed or exceeds the adapter limit.");
  }
}

/**
 * Adapter boundary guards SDK inputs and returned IDs. It does not make calls
 * until a caller invokes the driver. Network policy is always deny-all.
 */
export function createRenderSandboxDriver(client: Render): SandboxLifecycleDriver {
  return {
    async create(input) {
      if (!Number.isInteger(input.timeoutSeconds) || input.timeoutSeconds < 1 || input.timeoutSeconds > 600) {
        throw new Error("Sandbox timeout must be between 1 and 600 seconds.");
      }
      if (!input.networkPolicy || input.networkPolicy.type !== "deny-all") {
        throw new Error("Render Sandbox adapter requires deny-all network policy.");
      }
      const sandbox = await client.sandboxes.create({
        // Render requires a minimum Sandbox lifetime of 60 seconds.
        // The command itself remains bounded by the plan-level timeout wrapper.
        timeoutSeconds: Math.max(60, input.timeoutSeconds),
        networkPolicy: input.networkPolicy,
        wait: false,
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
      assertSandboxId(id);
      assertUploadPath(remotePath);
      if (!(data instanceof Uint8Array) || data.byteLength > MAX_UPLOAD_BYTES) {
        throw new Error("Sandbox upload must be Uint8Array and no larger than 200 KB.");
      }
      await client.sandboxes.upload(id, remotePath, data);
    },
    async exec(id, command) {
      assertSandboxId(id);
      assertCommand(command);
      return client.sandboxes.exec(id, command);
    },
    async terminate(id) {
      assertSandboxId(id);
      await client.sandboxes.terminate(id);
    },
  };
}
