import type { SandboxExecutionPlan } from "./sandboxExecutionPlan";
import type { SandboxLifecyclePolicyResult } from "./sandboxLifecyclePolicy";

export type SandboxExecEvent =
  | { type: "output"; stream: "stdout" | "stderr"; data: string }
  | { type: "exit"; exit_code: number };

export interface SandboxLifecycleDriver {
  create(input: {
    timeoutSeconds: number;
    networkPolicy: { type: "deny-all" };
  }): Promise<{ id: string }>;
  waitUntilRunning(id: string, options: { timeoutMs: number }): Promise<unknown>;
  upload(id: string, remotePath: string, data: Uint8Array): Promise<unknown>;
  exec(id: string, command: string): Promise<AsyncIterable<SandboxExecEvent>>;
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
}

/** Shell-quotes one value for the SDK's bash -c execution model. */
function shellQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

function withDeadline<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(label + " timed out.")), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Executes only a content-bound, explicitly approved plan through an injected driver.
 * This is not wired to an API route or app UI; tests use a mock driver.
 */
export async function runApprovedSandboxPlan(
  options: SandboxLifecycleRunOptions,
): Promise<SandboxLifecycleRunResult> {
  const { plan, policy, driver } = options;
  if (!plan.valid || !plan.approved || plan.status !== "approved-plan-only" ||
      !plan.request || !plan.planHash) {
    throw new Error("Sandbox execution requires explicit approval for the exact plan hash.");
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
  let exitCodes: number[] = [];
  let stdout = "";
  let stderr = "";
  let outputBytes = 0;
  let outputTruncated = false;
  let cleanup: SandboxLifecycleRunResult["cleanup"] = "not-needed";

  try {
    const createAttempt = driver.create({
      timeoutSeconds: plan.request.timeoutSeconds,
      networkPolicy: { type: "deny-all" },
    });
    let sandbox: { id: string };
    try {
      sandbox = await withDeadline(
        createAttempt,
        policy.limits.startupTimeoutSeconds * 1000,
        "Sandbox creation",
      );
    } catch (error) {
      if (error instanceof Error && /Sandbox creation timed out/i.test(error.message)) {
        // Creation may complete after our deadline. If a late ID arrives, make a
        // bounded best-effort termination attempt rather than silently orphaning it.
        void createAttempt.then(async (lateSandbox) => {
          if (!lateSandbox || typeof lateSandbox.id !== "string" || !lateSandbox.id.trim()) return;
          try {
            await withDeadline(
              driver.terminate(lateSandbox.id),
              policy.limits.cleanupTimeoutSeconds * 1000,
              "Late sandbox termination",
            );
          } catch {
            // The original result already reports cleanup as unconfirmed.
          }
        }).catch(() => {});
        cleanup = "unconfirmed";
        throw new Error("Sandbox creation timed out; late sandbox cleanup is unconfirmed.");
      }
      throw error;
    }
    if (!sandbox || typeof sandbox.id !== "string" || !sandbox.id.trim()) {
      throw new Error("Render did not return a usable Sandbox ID.");
    }
    sandboxId = sandbox.id;

    const startupDeadlineMs = policy.limits.startupTimeoutSeconds * 1000;
    await withDeadline(
      driver.waitUntilRunning(sandboxId, { timeoutMs: startupDeadlineMs }),
      startupDeadlineMs,
      "Sandbox startup",
    );

    for (const file of plan.files) {
      const remotePath = "/workspace/" + file.path;
      await withDeadline(
        driver.upload(sandboxId, remotePath, new TextEncoder().encode(file.content)),
        policy.limits.startupTimeoutSeconds * 1000,
        "Sandbox file upload",
      );
    }

    for (const command of plan.request.commands) {
      const boundedCommand = "timeout -k 2 " + plan.request.timeoutSeconds +
        " bash -lc " + shellQuote("cd /workspace && " + command);
      const events = await withDeadline(
        driver.exec(sandboxId, boundedCommand),
        policy.limits.startupTimeoutSeconds * 1000,
        "Sandbox command setup",
      );
      let sawExit = false;
      const iterator = events[Symbol.asyncIterator]();
      const streamDeadlineMs = (plan.request.timeoutSeconds + 2) * 1000;
      const streamStartedAt = Date.now();
      try {
        while (true) {
          const remainingStreamMs = streamDeadlineMs - (Date.now() - streamStartedAt);
          if (remainingStreamMs <= 0) {
            throw new Error("Sandbox command event stream timed out.");
          }
          const next = await withDeadline(iterator.next(), remainingStreamMs, "Sandbox command event stream");
          if (next.done) break;
          const event = next.value;
          if (sawExit) {
            throw new Error("Sandbox command emitted an event after its exit event.");
          }
          if (!event || typeof event !== "object") {
            throw new Error("Sandbox command emitted an invalid event.");
          }
          if (event.type === "output") {
            if ((event.stream !== "stdout" && event.stream !== "stderr") ||
                typeof event.data !== "string") {
              throw new Error("Sandbox command emitted malformed output.");
            }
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
            if (!Number.isInteger(event.exit_code)) {
              throw new Error("Sandbox command emitted an invalid exit code.");
            }
            sawExit = true;
            exitCodes.push(event.exit_code);
            if (event.exit_code !== 0) {
              throw new Error("Sandbox command failed with exit code " + event.exit_code + ".");
            }
          } else {
            throw new Error("Sandbox command emitted an unknown event type.");
          }
        }
        if (!sawExit) throw new Error("Sandbox command ended without a verified exit event.");
      } finally {
        if (typeof iterator.return === "function") {
          try {
            await withDeadline(
              Promise.resolve(iterator.return()),
              1_000,
              "Sandbox event iterator cleanup",
            );
          } catch {
            // Iterator cleanup is best-effort; sandbox termination remains the final cleanup gate.
          }
        }
      }
    }
  } catch (error) {
    primaryError = error;
  } finally {
    if (sandboxId) {
      try {
        await withDeadline(
          driver.terminate(sandboxId),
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
