import { buildSandboxDependencyBootstrapPlan, type SandboxDependencyBootstrapPlan } from "./sandboxDependencyBootstrapPolicy";

export interface DependencyBootstrapDriver {
  create(input: {
    timeoutSeconds: number;
    idleTimeoutSeconds: 300;
    plan: "1c-2g";
    networkPolicy: { type: "allow-list"; rules: Array<{ domain: string }> };
  }): Promise<{ id: string; sandboxGroupId: string }>;
  waitUntilRunning(id: string, options: { timeoutMs: number; signal: AbortSignal }): Promise<unknown>;
  upload(id: string, remotePath: string, data: Uint8Array, options: { signal: AbortSignal }): Promise<unknown>;
  exec(id: string, command: string, signal: AbortSignal): Promise<AsyncIterable<
    | { type: "output"; stream: "stdout" | "stderr"; data: string }
    | { type: "exit"; exit_code: number }
  >>;
  captureFilesystemSnapshot(id: string, kind: "filesystem"): Promise<{ id: string; sandboxGroupId: string }>;
  waitForSnapshot(snapshotGroupId: string, snapshotId: string, options: { timeoutMs: number; signal: AbortSignal }): Promise<{ id: string; sandboxGroupId: string; status: "available" | "failed" }>;
  terminate(id: string): Promise<unknown>;
}

export interface DependencySnapshotAttestation {
  readonly snapshotId: string;
  readonly sandboxGroupId: string;
  readonly dependencyPlanHash: string;
  readonly dependencyFingerprint: string;
  readonly nodeVersion: string;
  readonly npmVersion: string;
  readonly bootstrapExitCode: 0;
  readonly networkPolicyDuringInstall: "registry.npmjs.org";
  readonly networkPolicyAfterRestore: "deny-all";
  readonly filesystemSnapshot: true;
  readonly status: "verified";
}

export interface DependencyBootstrapResult {
  status: "completed" | "failed";
  attestation: DependencySnapshotAttestation | null;
  bootstrapSandboxId: string | null;
  cleanup: "terminated" | "unconfirmed" | "not-needed";
  stdout: string;
  stderr: string;
  error?: string;
}

const issuedAttestations = new WeakMap<object, string>();

function withDeadline<T>(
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
  return Promise.race([operation(controller.signal), deadline]).finally(() => {
    if (timer) clearTimeout(timer);
    if (!controller.signal.aborted) controller.abort();
  });
}

/** Returns true only for an attestation issued by this executor and unchanged since issuance. */
export function isVerifiedDependencySnapshotAttestation(
  value: DependencySnapshotAttestation | undefined,
  expectedPlanHash?: string,
): value is DependencySnapshotAttestation {
  if (!value || typeof value !== "object") return false;
  const issuedHash = issuedAttestations.get(value);
  return !!issuedHash &&
    issuedHash === value.dependencyPlanHash &&
    (!expectedPlanHash || issuedHash === expectedPlanHash) &&
    !!value.snapshotId && !!value.sandboxGroupId &&
    value.status === "verified" &&
    value.bootstrapExitCode === 0 &&
    value.networkPolicyDuringInstall === "registry.npmjs.org" &&
    value.networkPolicyAfterRestore === "deny-all" &&
    value.filesystemSnapshot === true;
}

/**
 * Runs the dependency install only after the caller supplies the exact approved
 * plan hash. It captures a filesystem snapshot and always terminates the
 * bootstrap VM. This executor is deliberately not wired to an API or UI.
 */
export async function runApprovedDependencyBootstrap(input: {
  plan: SandboxDependencyBootstrapPlan;
  approvedPlanHash: string;
  packageJsonContent: string;
  packageLockContent: string;
  driver: DependencyBootstrapDriver;
  startupTimeoutSeconds?: number;
  snapshotTimeoutSeconds?: number;
  cleanupTimeoutSeconds?: number;
}): Promise<DependencyBootstrapResult> {
  const { plan, driver } = input;
  if (!plan.valid || !plan.planHash || plan.status !== "review-required" ||
      plan.approved !== false || plan.executionEnabled !== false) {
    throw new Error("Dependency bootstrap requires a valid review-only plan.");
  }
  if (!/^[a-f0-9]{64}$/.test(input.approvedPlanHash) ||
      input.approvedPlanHash !== plan.planHash) {
    throw new Error("Dependency bootstrap requires explicit approval for the exact plan hash.");
  }
  if (input.packageJsonContent === undefined || input.packageLockContent === undefined) {
    throw new Error("Exact package.json and package-lock.json contents are required.");
  }

  const { createHash } = await import("node:crypto");
  const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
  if (sha256(input.packageJsonContent) !== plan.packageJsonSha256 ||
      sha256(input.packageLockContent) !== plan.packageLockSha256) {
    throw new Error("Dependency files do not match the approved bootstrap plan.");
  }
  const rebuiltPlan = buildSandboxDependencyBootstrapPlan({
    packageJsonContent: input.packageJsonContent,
    packageLockContent: input.packageLockContent,
  });
  if (!rebuiltPlan.valid || rebuiltPlan.planHash !== plan.planHash ||
      rebuiltPlan.dependencyFingerprint !== plan.dependencyFingerprint ||
      plan.command !== rebuiltPlan.command ||
      plan.timeoutSeconds !== rebuiltPlan.timeoutSeconds ||
      plan.nodeVersion !== rebuiltPlan.nodeVersion ||
      plan.npmVersion !== rebuiltPlan.npmVersion ||
      JSON.stringify(plan.networkPolicy) !== JSON.stringify(rebuiltPlan.networkPolicy) ||
      JSON.stringify(plan.afterInstallNetworkPolicy) !== JSON.stringify(rebuiltPlan.afterInstallNetworkPolicy) ||
      plan.captureFilesystemSnapshot !== true) {
    throw new Error("Dependency bootstrap plan fields changed after approval.");
  }

  const startupMs = Math.max(1, input.startupTimeoutSeconds ?? 120) * 1000;
  const snapshotMs = Math.max(1, input.snapshotTimeoutSeconds ?? 300) * 1000;
  const cleanupMs = Math.max(1, input.cleanupTimeoutSeconds ?? 15) * 1000;
  const runtimeTimeoutSeconds = Math.max(600, plan.timeoutSeconds + 120);
  let sandboxId: string | null = null;
  let primaryError: unknown;
  let attestation: DependencySnapshotAttestation | null = null;
  let stdout = "";
  let stderr = "";
  let cleanup: DependencyBootstrapResult["cleanup"] = "not-needed";

  try {
    const sandbox = await driver.create({
      timeoutSeconds: runtimeTimeoutSeconds,
      idleTimeoutSeconds: 300,
      plan: "1c-2g",
      networkPolicy: { type: "allow-list", rules: [{ domain: "registry.npmjs.org" }] },
    });
    if (typeof sandbox?.id === "string" && sandbox.id.trim()) sandboxId = sandbox.id;
    if (!sandboxId || !sandbox?.sandboxGroupId?.trim()) {
      throw new Error("Sandbox creation did not return both a sandbox ID and group ID.");
    }

    await withDeadline(
      signal => driver.waitUntilRunning(sandboxId!, { timeoutMs: startupMs, signal }),
      startupMs,
      "Dependency sandbox startup",
    );
    await withDeadline(
      signal => driver.upload(sandboxId!, "/workspace/package.json",
        new TextEncoder().encode(input.packageJsonContent), { signal }),
      60_000,
      "package.json upload",
    );
    await withDeadline(
      signal => driver.upload(sandboxId!, "/workspace/package-lock.json",
        new TextEncoder().encode(input.packageLockContent), { signal }),
      60_000,
      "package-lock.json upload",
    );

    const command = "test \"$(node -v)\" = \"v" + plan.nodeVersion +
      "\" && test \"$(npm -v)\" = \"" + plan.npmVersion +
      "\" && cd /workspace && " + plan.command;
    await withDeadline(async signal => {
      const events = await driver.exec(sandboxId!, command, signal);
      let exitSeen = false;
      for await (const event of events) {
        if (signal.aborted) throw new Error("Dependency install stream was cancelled.");
        if (event.type === "output") {
          const currentBytes = new TextEncoder().encode(stdout).byteLength +
            new TextEncoder().encode(stderr).byteLength;
          const incomingBytes = new TextEncoder().encode(event.data).byteLength;
          if (currentBytes + incomingBytes > 100_000) {
            throw new Error("Dependency bootstrap output exceeded 100 KB.");
          }
          if (event.stream === "stderr") stderr += event.data;
          else stdout += event.data;
        } else if (event.type === "exit") {
          exitSeen = true;
          if (event.exit_code !== 0) throw new Error("npm ci failed with exit code " + event.exit_code + ".");
        }
      }
      if (!exitSeen) throw new Error("Dependency install ended without a verified exit event.");
    }, plan.timeoutSeconds * 1000, "Dependency installation");

    const captured = await driver.captureFilesystemSnapshot(sandboxId, "filesystem");
    if (!captured?.id?.trim() || captured.sandboxGroupId !== sandbox.sandboxGroupId) {
      throw new Error("Filesystem snapshot did not return a valid ID in the bootstrap sandbox group.");
    }
    const available = await withDeadline(
      signal => driver.waitForSnapshot(captured.sandboxGroupId, captured.id, {
        timeoutMs: snapshotMs, signal,
      }),
      snapshotMs,
      "Filesystem snapshot availability",
    );
    if (available.status !== "available" || available.id !== captured.id ||
        available.sandboxGroupId !== captured.sandboxGroupId) {
      throw new Error("Dependency filesystem snapshot did not become available in the expected group.");
    }

    const issued: DependencySnapshotAttestation = Object.freeze({
      snapshotId: available.id,
      sandboxGroupId: available.sandboxGroupId,
      dependencyPlanHash: plan.planHash,
      dependencyFingerprint: plan.dependencyFingerprint!,
      nodeVersion: plan.nodeVersion,
      npmVersion: plan.npmVersion,
      bootstrapExitCode: 0,
      networkPolicyDuringInstall: "registry.npmjs.org",
      networkPolicyAfterRestore: "deny-all",
      filesystemSnapshot: true,
      status: "verified",
    });
    issuedAttestations.set(issued, plan.planHash);
    attestation = issued;
  } catch (error) {
    primaryError = error;
  } finally {
    if (sandboxId) {
      try {
        await withDeadline(
          () => driver.terminate(sandboxId!),
          cleanupMs,
          "Dependency sandbox termination",
        );
        cleanup = "terminated";
      } catch {
        cleanup = "unconfirmed";
      }
    }
  }

  const failed = primaryError !== undefined || cleanup === "unconfirmed" || !attestation;
  return {
    status: failed ? "failed" : "completed",
    attestation: failed ? null : attestation,
    bootstrapSandboxId: sandboxId,
    cleanup,
    stdout,
    stderr,
    ...(primaryError instanceof Error ? { error: primaryError.message } :
      primaryError !== undefined ? { error: "Dependency bootstrap failed." } :
      cleanup === "unconfirmed" ? { error: "Bootstrap sandbox termination could not be confirmed." } :
      !attestation ? { error: "No verified dependency snapshot was produced." } : {}),
  };
}
