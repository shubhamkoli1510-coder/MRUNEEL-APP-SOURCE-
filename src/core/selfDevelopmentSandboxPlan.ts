import { evaluateSelfDevelopment } from "./selfDevelopmentPolicy";
import { buildSandboxExecutionPlan, type SandboxExecutionPlan } from "./sandboxExecutionPlan";
import type { SandboxInputFile } from "./sandboxExecutionPlan";

export interface SelfDevelopmentSandboxPlan {
  policyDecision: "allow_staged" | "require_human_approval" | "deny";
  reason: string;
  plan: SandboxExecutionPlan | null;
  executionEnabled: false;
  liveApplyEnabled: false;
  requiredReview: "none" | "human";
}

/**
 * Converts a self-improvement task into a content-bound sandbox test plan.
 * It does not execute commands, create a Sandbox, or apply patches to the live app.
 */
export function buildSelfDevelopmentSandboxPlan(
  task: string,
  files: SandboxInputFile[],
  approvedPlanHash?: string,
): SelfDevelopmentSandboxPlan {
  const review = evaluateSelfDevelopment(task, files.map(file => file.path));
  if (review.decision !== "allow_staged") {
    return {
      policyDecision: review.decision,
      reason: review.reason,
      plan: null,
      executionEnabled: false,
      liveApplyEnabled: false,
      requiredReview: review.decision === "require_human_approval" ? "human" : "none",
    };
  }

  const plan = buildSandboxExecutionPlan({
    files,
    commands: ["npm run test", "npm run lint"],
    timeoutSeconds: 300,
    networkPolicy: "deny-all",
    approvedPlanHash,
  });
  return {
    policyDecision: review.decision,
    reason: plan.valid
      ? "Bounded self-development plan prepared. Exact-plan approval is required before sandbox creation; live application remains disabled."
      : plan.errors.join(" "),
    plan,
    executionEnabled: false,
    liveApplyEnabled: false,
    requiredReview: "human",
  };
}
