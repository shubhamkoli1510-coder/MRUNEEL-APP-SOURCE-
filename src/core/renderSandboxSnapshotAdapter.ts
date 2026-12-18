import type { Render } from "@renderinc/sdk";

export interface SnapshotPreparationDriver {
  createSnapshot(sourceSandboxId: string): Promise<{ id: string; sandboxGroupId: string }>;
  waitForSnapshot(snapshotId: string, sandboxGroupId: string, timeoutMs: number): Promise<void>;
  restoreSnapshot(snapshotId: string, sandboxGroupId: string, timeoutSeconds: number): Promise<{ id: string }>;
  waitForSandbox(sandboxId: string, timeoutMs: number): Promise<void>;
  terminate(sandboxId: string): Promise<void>;
}

/**
 * Creates a reusable dependency snapshot and restores it under deny-all egress.
 * This adapter only exposes lifecycle operations; callers must keep dependency
 * bootstrap and untrusted proposal execution as separate, explicitly reviewed phases.
 */
export function createRenderSnapshotPreparationDriver(client: Render): SnapshotPreparationDriver {
  return {
    async createSnapshot(sourceSandboxId) {
      const snapshot = await client.sandboxes.snapshots.create({
        sandboxId: sourceSandboxId,
        kind: "filesystem",
        wait: false,
      });
      return { id: snapshot.id, sandboxGroupId: snapshot.sandboxGroupId };
    },
    async waitForSnapshot(snapshotId, sandboxGroupId, timeoutMs) {
      await client.sandboxes.snapshots.waitUntilAvailable(
        { snapshotId, sandboxGroupId },
        { timeoutMs },
      );
    },
    async restoreSnapshot(snapshotId, sandboxGroupId, timeoutSeconds) {
      const sandbox = await client.sandboxes.create({
        snapshotId,
        sandboxGroupId,
        timeoutSeconds,
        networkPolicy: { type: "deny-all" },
        wait: false,
      });
      return { id: sandbox.id };
    },
    async waitForSandbox(sandboxId, timeoutMs) {
      await client.sandboxes.waitUntilRunning(sandboxId, { timeoutMs });
    },
    async terminate(sandboxId) {
      await client.sandboxes.terminate(sandboxId);
    },
  };
}
