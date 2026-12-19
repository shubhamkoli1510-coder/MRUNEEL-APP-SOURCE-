import { getVerifiedSandboxExecutionPlan, type SandboxExecutionPlan } from "./sandboxExecutionPlan";
import type { SandboxLifecyclePolicyResult } from "./sandboxLifecyclePolicy";
import { verifySandboxSnapshotManifest, type SandboxSnapshotManifest } from "./sandboxSnapshotManifest";
import { isVerifiedDependencySnapshotAttestation, type DependencySnapshotAttestation } from "./sandboxDependencyBootstrapExecutor";

export type SandboxExecEvent =
  | { type: "output"; stream: "stdout" | "stderr"; data: string }
  | { type: "exit"; exit_code: number };

export interface SandboxLifecycleDriver {
  create(input: {
    timeoutSeconds: number;
    idleTimeoutSeconds: 300;
    plan: "1c-2g";
    networkPolicy: { type: "deny-all" };
    snapshotId?: string;
    sandboxGroupId?: string;
  }): Promise<{ id: string }>;
  waitUntilRunning(id: string, options: { timeoutMs: number; signal: AbortSignal }): Promise<unknown>;
  upload(id: string, remotePath: string, data: Uint8Array, options: { signal: AbortSignal }): Promise<unknown>;
  exec(id: string, command: string, signal: AbortSignal): Promise<AsyncIterable<SandboxExecEvent>>;
  terminate(id: string): Promise<unknown>;
}

export interface SandboxLifecycleRunResult {
  status: "completed" | "failed";
  sandboxId: string | null;
  exitCodes: number[];
  stdout: string;
  stderr: string;
  outputTruncated: boolean;
  cleanup: "terminated" | "unconfirmed" | "not-needed";
  error?: string;
}

export interface SandboxLifecycleRunOptions {
  plan: SandboxExecutionPlan;
  policy: SandboxLifecyclePolicyResult;
  driver: SandboxLifecycleDriver;
  /** Complete byte-preserving source payload whose hash is bound into the reviewed plan. */
  snapshotManifest?: SandboxSnapshotManifest;
  dependencySnapshotAttestation?: DependencySnapshotAttestation;
}

function shellQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

/**
 * Enforces a deadline and signals cancellation to the SDK operation.
 * The caller must still terminate the Sandbox: aborting an exec stream alone
 * does not guarantee that the remote process has stopped.
 */
async function withAbortDeadline<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(label + " timed out."));
    }, timeoutMs);
  });
  try {
    return await Promise.race([operation(controller.signal), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
    if (!controller.signal.aborted) controller.abort();
  }
}

/**
 * Executes only a content-bound, explicitly approved plan through an injected driver.
 * This is not wired to an API route or app UI; tests use a mock driver.
 */
export async function runApprovedSandboxPlan(
  options: SandboxLifecycleRunOptions,
): Promise<SandboxLifecycleRunResult> {
  const { policy, driver } = options;
  const plan = getVerifiedSandboxExecutionPlan(options.plan);
  if (!plan || !plan.valid || !plan.approved || plan.status !== "approved-plan-only" ||
      !plan.request || !plan.planHash) {
    throw new Error("Sandbox execution requires explicit approval for the exact plan hash.");
  }
  if (plan.snapshotManifestSha256) {
    if (!options.snapshotManifest ||
        options.snapshotManifest.manifestSha256 !== plan.snapshotManifestSha256 ||
        !verifySandboxSnapshotManifest(options.snapshotManifest)) {
      throw new Error("Sandbox execution requires the exact verified source snapshot bound to the plan.");
    }
  } else if (options.snapshotManifest) {
    throw new Error("An unbound source snapshot cannot be uploaded to this sandbox plan.");
  }
  if (plan.dependencyPlanHash) {
    if (!isVerifiedDependencySnapshotAttestation(
      options.dependencySnapshotAttestation,
      plan.dependencyPlanHash,
    )) {
      throw new Error("Sandbox execution requires the exact verified dependency filesystem snapshot bound to the plan.");
    }
  } else if (options.dependencySnapshotAttestation) {
    throw new Error("An unbound dependency snapshot cannot be restored for this sandbox plan.");
  }
  if (!policy.allowedToPrepare) {
    throw new Error("Sandbox lifecycle policy rejected this execution.");
  }
  if (policy.executionEnabled !== true) {
    throw new Error("Sandbox execution is not enabled.");
  }
  if (plan.request.networkPolicy !== "deny-all") {
    throw new Error("Sandbox network policy must be deny-all.");
  }

  let sandboxId: string | null = null;
  let primaryError: unknown;
  const exitCodes: number[] = [];
  let stdout = "";
  let stderr = "";
  let outputBytes = 0;
  let outputTruncated = false;
  let cleanup: SandboxLifecycleRunResult["cleanup"] = "not-needed";
  const operationTimeoutMs = policy.limits.operationTimeoutSeconds * 1000;

  try {
    // Render Sandbox runtime timeout has a 60-second minimum. Keep the
    // per-command guest timeout below at the exact plan limit.
    const sandboxRuntimeTimeoutSeconds = Math.max(60, plan.request.timeoutSeconds);
    const sandbox = await driver.create({
      timeoutSeconds: sandboxRuntimeTimeoutSeconds,
      idleTimeoutSeconds: 300,
      plan: "1c-2g",
      networkPolicy: { type: "deny-all" },
      ...(options.dependencySnapshotAttestation ? {
        snapshotId: options.dependencySnapshotAttestation.snapshotId,
        sandboxGroupId: options.dependencySnapshotAttestation.sandboxGroupId,
      } : {}),
    });
    if (!sandbox || typeof sandbox.id !== "string" || !sandbox.id.trim()) {
      throw new Error("Render did not return a usable Sandbox ID.");
    }
    sandboxId = sandbox.id;

    await withAbortDeadline(
      (signal) => driver.waitUntilRunning(sandboxId!, {
        timeoutMs: policy.limits.startupTimeoutSeconds * 1000,
        signal,
      }),
      policy.limits.startupTimeoutSeconds * 1000,
      "Sandbox startup",
    );

    if (options.snapshotManifest) {
      const overlayPaths = new Set(plan.files.map(file => file.path));
      for (const file of options.snapshotManifest.files) {
        // Changed/project files are uploaded from the reviewed plan below.
        if (overlayPaths.has(file.path)) continue;
        const remotePath = "/workspace/" + file.path;
        await withAbortDeadline(
          (signal) => driver.upload(
            sandboxId!,
            remotePath,
            Buffer.from(file.content, "base64"),
            { signal },
          ),
          operationTimeoutMs,
          "Sandbox source snapshot upload",
        );
      }
    }

    // Proposal-patched text files are uploaded last so they replace the matching
    // baseline source files while every other source/resource remains byte-identical.
    for (const file of plan.files) {
      const remotePath = "/workspace/" + file.path;
      await withAbortDeadline(
        (signal) => driver.upload(
          sandboxId!,
          remotePath,
          new TextEncoder().encode(file.content),
          { signal },
        ),
        operationTimeoutMs,
        "Sandbox file upload",
      );
    }

    for (const command of plan.request.commands) {
      const boundedCommand = "timeout -k 2 " + plan.request.timeoutSeconds +
        " bash -lc " + shellQuote(command);
      await withAbortDeadline(async (signal) => {
        const events = await driver.exec(sandboxId!, boundedCommand, signal);
        let sawExit = false;
        for await (const event of events) {
          if (signal.aborted) throw new Error("Sandbox command stream was cancelled.");
          if (event.type === "output") {
            const bytes = new TextEncoder().encode(event.data).byteLength;
            const remaining = Math.max(0, policy.limits.maxOutputBytes - outputBytes);
            const accepted = Math.min(bytes, remaining);
            if (accepted > 0) {
              const clipped = new TextDecoder().decode(new TextEncoder().encode(event.data).slice(0, accepted));
              if (event.stream === "stderr") stderr += clipped;
              else stdout += clipped;
              outputBytes += accepted;
            }
            if (accepted < bytes) {
              outputTruncated = true;
              throw new Error("Sandbox output exceeded the configured byte limit.");
            }
          } else if (event.type === "exit") {
            sawExit = true;
            exitCodes.push(event.exit_code);
            if (event.exit_code !== 0) {
              throw new Error("Sandbox command failed with exit code " + event.exit_code + ".");
            }
          }
        }
        if (!sawExit) throw new Error("Sandbox command ended without a verified exit event.");
      }, plan.request.timeoutSeconds * 1000, "Sandbox command");
    }
  } catch (error) {
    primaryError = error;
  } finally {
    if (sandboxId) {
      try {
        await withAbortDeadline(
          () => driver.terminate(sandboxId!),
          policy.limits.cleanupTimeoutSeconds * 1000,
          "Sandbox termination",
        );
        cleanup = "terminated";
      } catch {
        cleanup = "unconfirmed";
      }
    }
  }

  const failed = primaryError !== undefined || cleanup === "unconfirmed";
  const message = primaryError instanceof Error
    ? primaryError.message
    : primaryError === undefined ? undefined : "Sandbox execution failed.";
  return {
    status: failed ? "failed" : "completed",
    sandboxId,
    exitCodes,
    stdout,
    stderr,
    outputTruncated,
    cleanup,
    ...(message ? { error: message } : cleanup === "unconfirmed"
      ? { error: "Sandbox termination could not be confirmed; retain the Sandbox ID for recovery." }
      : {}),
  };
}
