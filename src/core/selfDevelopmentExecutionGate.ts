import { buildSelfDevelopmentSandboxPlan, type SelfDevelopmentSandboxPlan } from "./selfDevelopmentSandboxPlan";
import { buildSandboxLifecyclePolicy } from "./sandboxLifecyclePolicy";
import { runApprovedSandboxPlan, type SandboxLifecycleDriver, type SandboxLifecycleRunResult } from "./sandboxLifecycleExecutor";
import type { SandboxInputFile } from "./sandboxExecutionPlan";
import { SelfDevelopmentAuditLedger } from "./selfDevelopmentAuditLedger";
import type { SelfDevelopmentAuditRecord } from "./selfDevelopmentAudit";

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
  audit: SelfDevelopmentAuditRecord[];
  liveApplyEnabled: false;
  reason: string;
}

function buildAudit(planHash?: string) {
  return new SelfDevelopmentAuditLedger({ maxRecords: 20 });
}
function auditStatus(status: SelfDevelopmentExecutionGateResult["status"]): "plan-only" | "blocked" | "executed" | "failed" {
  return status === "executed" ? "executed" : status;
}

/**
 * Gate for self-development sandbox execution.
 * Default behavior only prepares a plan. Actual sandbox execution requires:
 * policy allow_staged, exact content-bound plan hash, separate human approval,
 * explicit environment gate, and injected driver. It never applies code to live.
 * Every result includes a small bounded audit trail that excludes source/output/secrets.
 */
export async function runSelfDevelopmentSandboxGate(
  input: SelfDevelopmentExecutionGateInput,
): Promise<SelfDevelopmentExecutionGateResult> {
  const ledger = buildAudit();
  const planReview = buildSelfDevelopmentSandboxPlan(input.task, input.files, input.approvedPlanHash);
  const plan = planReview.plan;
  ledger.append({ event: "plan-created", status: "plan-only", ...(plan?.planHash ? { planHash: plan.planHash } : {}), reason: "Plan evaluation completed" });

  if (!plan || !plan.valid || !plan.planHash || !plan.request) {
    ledger.append({ event: "execution-blocked", status: "blocked", reason: "Plan invalid or unavailable" });
    return { planReview, status: "blocked", execution: null, audit: ledger.snapshot(), liveApplyEnabled: false, reason: planReview.reason || "A valid plan is required." };
  }

  const suppliedApproval = typeof input.approvedPlanHash === "string" && input.approvedPlanHash.length > 0;
  ledger.append({ event: "approval-checked", status: plan.approved ? "executed" : suppliedApproval ? "blocked" : "plan-only", planHash: plan.planHash, reason: plan.approved ? "Exact plan hash matched" : suppliedApproval ? "Plan hash mismatch" : "Approval not supplied" });

  if (!plan.approved) {
    const status = suppliedApproval ? "blocked" : "plan-only";
    if (status === "blocked") ledger.append({ event: "execution-blocked", status, planHash: plan.planHash, reason: "Plan hash mismatch" });
    return {
      planReview, status, execution: null, audit: ledger.snapshot(), liveApplyEnabled: false,
      reason: suppliedApproval ? "Provided plan-hash approval does not match the current content-bound plan." : "Plan is prepared; exact plan-hash approval is still required before execution.",
    };
  }

  if (input.executionGateEnabled !== true || input.humanApproved !== true || !input.driver) {
    ledger.append({ event: "execution-blocked", status: "plan-only", planHash: plan.planHash, reason: "Explicit execution gates or driver missing" });
    return {
      planReview, status: "plan-only", execution: null, audit: ledger.snapshot(), liveApplyEnabled: false,
      reason: "Plan approved, but execution remains off unless the explicit execution gate, separate human approval, and sandbox driver are supplied.",
    };
  }

  const policy = buildSandboxLifecyclePolicy(plan);
  if (!policy.allowedToPrepare) {
    ledger.append({ event: "execution-blocked", status: "blocked", planHash: plan.planHash, reason: "Lifecycle policy rejected plan" });
    return { planReview, status: "blocked", execution: null, audit: ledger.snapshot(), liveApplyEnabled: false, reason: policy.errors.join(" ") };
  }

  ledger.append({ event: "execution-started", status: "executed", planHash: plan.planHash, reason: "All execution gates passed" });
  const gatedPolicy = { ...policy, executionEnabled: true as const };
  const execution = await runApprovedSandboxPlan({ plan, policy: gatedPolicy, driver: input.driver });
  if (execution.sandboxId) ledger.append({ event: "sandbox-created", status: "executed", planHash: plan.planHash, sandboxId: execution.sandboxId, reason: "Sandbox ID received" });
  if (execution.exitCodes.length) ledger.append({ event: "validation-finished", status: execution.status === "completed" ? "executed" : "failed", planHash: plan.planHash, ...(execution.sandboxId ? { sandboxId: execution.sandboxId } : {}), exitCode: execution.exitCodes.at(-1), reason: execution.status === "completed" ? "Validation completed" : "Validation failed" });
  if (execution.cleanup === "terminated") ledger.append({ event: "sandbox-terminated", status: execution.status === "completed" ? "executed" : "failed", planHash: plan.planHash, ...(execution.sandboxId ? { sandboxId: execution.sandboxId } : {}), reason: "Cleanup confirmed" });
  else if (execution.cleanup === "unconfirmed") ledger.append({ event: "cleanup-unconfirmed", status: "failed", planHash: plan.planHash, ...(execution.sandboxId ? { sandboxId: execution.sandboxId } : {}), reason: "Sandbox cleanup could not be confirmed" });
  if (execution.status === "completed") ledger.append({ event: "review-ready", status: "executed", planHash: plan.planHash, reason: "Sandbox validation succeeded; human review required" });
  return {
    planReview, status: "executed", execution, audit: ledger.snapshot(), liveApplyEnabled: false,
    reason: "Sandbox execution completed or failed; live source was not modified.",
  };
}
