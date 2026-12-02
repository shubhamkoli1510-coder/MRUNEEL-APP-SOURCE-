import { buildSandboxExecutionPlan, type SandboxInputFile } from "./sandboxExecutionPlan";
import { buildSandboxLifecyclePolicy } from "./sandboxLifecyclePolicy";
import { runApprovedSandboxPlan, type SandboxLifecycleDriver, type SandboxLifecycleRunResult } from "./sandboxLifecycleExecutor";

export interface AutonomousSandboxBridgeInput {
  task: string; files: SandboxInputFile[]; commands: string[]; timeoutSeconds?: number;
  approvedPlanHash?: string; executionGateEnabled?: boolean; humanApproved?: boolean;
  driver?: SandboxLifecycleDriver;
}
export interface AutonomousSandboxBridgeResult {
  status: "plan-only" | "blocked" | "executed"; planHash: string | null; planStatus: string;
  execution: SandboxLifecycleRunResult | null; liveApplyEnabled: false; reason: string;
}

/** Plan-only by default. Execution requires exact hash approval, separate human approval,
 * an explicit gate and an injected deny-all sandbox driver. Never writes to live source. */
export async function runAutonomousSandboxBridge(input: AutonomousSandboxBridgeInput): Promise<AutonomousSandboxBridgeResult> {
  if (typeof input.task !== "string" || !input.task.trim() || input.task.length > 4000) {
    return { status: "blocked", planHash: null, planStatus: "invalid", execution: null, liveApplyEnabled: false, reason: "A bounded non-empty improvement task is required." };
  }
  const plan = buildSandboxExecutionPlan({ task: input.task, commands: input.commands, files: input.files,
    timeoutSeconds: input.timeoutSeconds ?? 120, networkPolicy: "deny-all", approvedPlanHash: input.approvedPlanHash });
  if (!plan.valid || !plan.planHash || !plan.request) {
    return { status: "blocked", planHash: null, planStatus: plan.status, execution: null, liveApplyEnabled: false, reason: plan.errors.join(" ") || "Sandbox plan is invalid." };
  }
  if (!plan.approved) {
    const supplied = typeof input.approvedPlanHash === "string" && input.approvedPlanHash.length > 0;
    return { status: supplied ? "blocked" : "plan-only", planHash: plan.planHash, planStatus: plan.status,
      execution: null, liveApplyEnabled: false, reason: supplied ? "Approval hash does not match exact task, files, commands and limits." : "Review this exact sandbox plan; no sandbox has been created." };
  }
  if (input.executionGateEnabled !== true || input.humanApproved !== true || !input.driver) {
    return { status: "plan-only", planHash: plan.planHash, planStatus: plan.status, execution: null,
      liveApplyEnabled: false, reason: "Separate human approval, explicit execution gate and sandbox driver are required." };
  }
  const policy = buildSandboxLifecyclePolicy(plan);
  if (!policy.allowedToPrepare) return { status: "blocked", planHash: plan.planHash, planStatus: plan.status,
    execution: null, liveApplyEnabled: false, reason: policy.errors.join(" ") };
  const execution = await runApprovedSandboxPlan({ plan, policy: { ...policy, executionEnabled: true }, driver: input.driver });
  return { status: "executed", planHash: plan.planHash, planStatus: plan.status, execution,
    liveApplyEnabled: false, reason: execution.status === "completed" ? "Sandbox validation completed; live source was not modified." : "Sandbox validation failed or cleanup is unconfirmed; live source was not modified." };
}
