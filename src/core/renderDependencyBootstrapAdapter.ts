import type { Render } from "@renderinc/sdk";
import type { DependencyBootstrapDriver } from "./sandboxDependencyBootstrapExecutor";

/** Adapts Render SDK calls; construction is inert and performs no network requests. */
export function createRenderDependencyBootstrapDriver(client: Render): DependencyBootstrapDriver {
  return {
    async create(input) {
      const sandbox = await client.sandboxes.create({
        timeoutSeconds: input.timeoutSeconds,
        idleTimeoutSeconds: input.idleTimeoutSeconds,
        plan: input.plan,
        networkPolicy: input.networkPolicy,
        wait: false,
      });
      const sandboxGroupId = (sandbox as unknown as { sandboxGroupId?: string }).sandboxGroupId;
      if (!sandboxGroupId) {
        throw new Error("Render did not return the bootstrap sandbox group ID.");
      }
      return { id: sandbox.id, sandboxGroupId };
    },
    async waitUntilRunning(id, options) {
      return client.sandboxes.waitUntilRunning(id, {
        timeoutMs: options.timeoutMs,
        signal: options.signal,
      });
    },
    async upload(id, remotePath, data, options) {
      await client.sandboxes.upload(id, remotePath, data, undefined, { signal: options.signal });
    },
    async exec(id, command, signal) {
      return client.sandboxes.exec(id, command, undefined, signal);
    },
    async captureFilesystemSnapshot(id, kind) {
      const snapshot = await client.sandboxes.snapshots.create({
        sandboxId: id,
        kind,
        wait: false,
      });
      return { id: snapshot.id, sandboxGroupId: snapshot.sandboxGroupId };
    },
    async waitForSnapshot(sandboxGroupId, snapshotId, options) {
      const snapshot = await client.sandboxes.snapshots.waitUntilAvailable(
        { sandboxGroupId, snapshotId },
        { timeoutMs: options.timeoutMs, signal: options.signal },
      );
      return {
        id: snapshot.id,
        sandboxGroupId: snapshot.sandboxGroupId,
        status: snapshot.status === "available" ? "available" : "failed",
      };
    },
    async terminate(id) {
      await client.sandboxes.terminate(id);
    },
  };
}
