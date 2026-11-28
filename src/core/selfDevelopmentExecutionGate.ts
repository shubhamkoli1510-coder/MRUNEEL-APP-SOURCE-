import { buildSelfDevelopmentSandboxPlan, type SelfDevelopmentSandboxPlan } from "./selfDevelopmentSandboxPlan";
import { buildSandboxLifecyclePolicy } from "./sandboxLifecyclePolicy";
import { runApprovedSandboxPlan, type SandboxLifecycleDriver, type SandboxLifecycleRunResult } from "./sandboxLifecycleExecutor";
import type { SandboxInputFile } from "./sandboxExecutionPlan";

export interface SelfDevelopmentExecutionGateInput {
  task: string;
  files: SandboxInputFile[];
  approvedPlanHash?: string;
  /** Explicit opt-in for a controlled test environment. Defaults off. */
  executionGateEnabled?: boolean;
  /** Human approval must be provided separately from the hash. */
  humanApproved?: boolean;
  driver?: SandboxLifecycleDriver;
}

export interface SelfDevelopmentExecutionGateResult {
  planReview: SelfDevelopmentSandboxPlan;
  status: "plan-only" | "blocked" | "executed";
  execution: SandboxLifecycleRunResult | null;
  liveApplyEnabled: false;
  reason: string;
}

/**
 * Gate for self-development sandbox execution.
 * Default behavior only prepares a plan. Actual sandbox execution requires:
 * policy allow_staged, exact content-bound plan hash, separate human approval,
 * explicit environment gate, and injected driver. It never applies code to live.
 */
export async function runSelfDevelopmentSandboxGate(
  input: SelfDevelopmentExecutionGateInput,
): Promise<SelfDevelopmentExecutionGateResult> {
  const planReview = buildSelfDevelopmentSandboxPlan(
    input.task,
    input.files,
    input.approvedPlanHash,
  );
  const plan = planReview.plan;
  if (!plan || !plan.valid || !plan.planHash || !plan.request) {
    return {
      planReview,
      status: "blocked",
      execution: null,
      liveApplyEnabled: false,
      reason: planReview.reason || "A valid plan is required.",
    };
  }
  if (!plan.approved) {
    const suppliedApproval = typeof input.approvedPlanHash === "string" && input.approvedPlanHash.length > 0;
    return {
      planReview,
      status: suppliedApproval ? "blocked" : "plan-only",
      execution: null,
      liveApplyEnabled: false,
      reason: suppliedApproval
        ? "Provided plan-hash approval does not match the current content-bound plan."
        : "Plan is prepared; exact plan-hash approval is still required before execution.",
    };
  }
  if (input.executionGateEnabled !== true || input.humanApproved !== true || !input.driver) {
    return {
      planReview,
      status: "plan-only",
      execution: null,
      liveApplyEnabled: false,
      reason: "Plan approved, but execution remains off unless the explicit execution gate, separate human approval, and sandbox driver are supplied.",
    };
  }

  const policy = buildSandboxLifecyclePolicy(plan);
  if (!policy.allowedToPrepare) {
    return {
      planReview,
      status: "blocked",
      execution: null,
      liveApplyEnabled: false,
      reason: policy.errors.join(" "),
    };
  }

  // This local override only opens the injected lifecycle executor for this
  // single call after all explicit gates pass. It does not change global policy.
  const gatedPolicy = { ...policy, executionEnabled: true as const };
  const execution = await runApprovedSandboxPlan({
    plan,
    policy: gatedPolicy,
    driver: input.driver,
  });
  return {
    planReview,
    status: "executed",
    execution,
    liveApplyEnabled: false,
    reason: "Sandbox execution completed or failed; live source was not modified.",
  };
}
