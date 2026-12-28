import {
  buildSandboxExecutionPlan,
  type SandboxExecutionPlanInput,
} from "./sandboxExecutionPlan";
import {
  buildSandboxDependencyBootstrapPlan,
} from "./sandboxDependencyBootstrapPolicy";
import {
  runApprovedDependencyBootstrap,
  type DependencyBootstrapDriver,
} from "./sandboxDependencyBootstrapExecutor";
import {
  runApprovedSandboxPlan,
  type SandboxLifecycleDriver,
  type SandboxLifecycleRunResult,
} from "./sandboxLifecycleExecutor";
import { buildSandboxLifecyclePolicy } from "./sandboxLifecyclePolicy";
import type { SandboxSnapshotManifest } from "./sandboxSnapshotManifest";

export interface ApprovedSelfImprovementSandboxInput {
  /** Reconstructed immutable inputs from the review step. */
  planInput: SandboxExecutionPlanInput;
  approvedPlanHash: string;
  packageJsonContent: string;
  packageLockContent: string;
  approvedDependencyPlanHash: string;
  dependencyDriver: DependencyBootstrapDriver;
  lifecycleDriver: SandboxLifecycleDriver;
  snapshotManifest?: SandboxSnapshotManifest;
}

export interface SelfImprovementSandboxRunResult {
  status: "completed" | "failed";
  dependencyBootstrap: "completed" | "failed";
  testRun: SandboxLifecycleRunResult | null;
  error?: string;
}

/**
 * The single orchestration gate for the two explicitly approved phases:
 * 1) dependency bootstrap with npm-registry-only egress and filesystem snapshot;
 * 2) test execution restored from that snapshot with deny-all egress.
 *
 * This module is not connected to an HTTP route or UI. Calling it with valid
 * approvals can incur Render charges; callers must obtain explicit user consent.
 */
export async function runApprovedSelfImprovementSandbox(
  input: ApprovedSelfImprovementSandboxInput,
): Promise<SelfImprovementSandboxRunResult> {
  const dependencyPlan = buildSandboxDependencyBootstrapPlan({
    packageJsonContent: input.packageJsonContent,
    packageLockContent: input.packageLockContent,
  });
  if (!dependencyPlan.valid || !dependencyPlan.planHash ||
      input.approvedDependencyPlanHash !== dependencyPlan.planHash) {
    throw new Error("Exact dependency bootstrap approval is required before creating a Sandbox.");
  }

  if (input.planInput.dependencyPlanHash !== dependencyPlan.planHash) {
    throw new Error("The reviewed test plan is not bound to this exact dependency bootstrap plan.");
  }
  const approvedPlan = buildSandboxExecutionPlan({
    ...input.planInput,
    approvedPlanHash: input.approvedPlanHash,
  });
  if (!approvedPlan.valid || !approvedPlan.approved ||
      approvedPlan.status !== "approved-plan-only" ||
      !approvedPlan.planHash || approvedPlan.planHash !== input.approvedPlanHash) {
    throw new Error("Exact test execution approval is required before creating a Sandbox.");
  }

  const bootstrap = await runApprovedDependencyBootstrap({
    plan: dependencyPlan,
    approvedPlanHash: input.approvedDependencyPlanHash,
    packageJsonContent: input.packageJsonContent,
    packageLockContent: input.packageLockContent,
    driver: input.dependencyDriver,
  });
  if (bootstrap.status !== "completed" || !bootstrap.attestation) {
    return {
      status: "failed",
      dependencyBootstrap: "failed",
      testRun: null,
      error: bootstrap.error || "Dependency bootstrap failed or cleanup was not confirmed.",
    };
  }

  const policy = buildSandboxLifecyclePolicy(approvedPlan);
  if (!policy.allowedToPrepare || policy.errors.length > 0) {
    return {
      status: "failed",
      dependencyBootstrap: "completed",
      testRun: null,
      error: "Approved test sandbox policy rejected the plan: " + policy.errors.join(" "),
    };
  }

  // This is the only execution-enable transition: both exact hashes were
  // verified above and the dependency snapshot attestation is executor-issued.
  const enabledPolicy = { ...policy, executionEnabled: true };
  const testRun = await runApprovedSandboxPlan({
    plan: approvedPlan,
    policy: enabledPolicy,
    driver: input.lifecycleDriver,
    dependencySnapshotAttestation: bootstrap.attestation,
    ...(input.snapshotManifest ? { snapshotManifest: input.snapshotManifest } : {}),
  });

  return {
    status: testRun.status,
    dependencyBootstrap: "completed",
    testRun,
    ...(testRun.error ? { error: testRun.error } : {}),
  };
}
