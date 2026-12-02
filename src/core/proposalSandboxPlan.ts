import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { applyProposalDiffToSnapshot } from "./proposalPatchApply";
import { buildSandboxExecutionPlan, type SandboxExecutionPlan } from "./sandboxExecutionPlan";

export interface ProposalSandboxPlanInput {
  task: string;
  proposal: CodingLabProposalReview;
  sourceFiles: CodingLabSourceFile[];
  commands: string[];
  timeoutSeconds?: number;
  approvedPlanHash?: string;
}
export interface ProposalSandboxPlanResult {
  valid: boolean;
  status: "invalid" | "review-required" | "approved-plan-only";
  task: string;
  changedPaths: string[];
  patchErrors: string[];
  plan: SandboxExecutionPlan;
}

/** Converts an exact-source validated proposal into a review-only sandbox plan.
 * No sandbox is created, and the source snapshot is never mutated. */
export function buildProposalSandboxPlan(input: ProposalSandboxPlanInput): ProposalSandboxPlanResult {
  const task = typeof input.task === "string" ? input.task.trim() : "";
  if (!task || task.length > 4000) {
    const plan = buildSandboxExecutionPlan({ task, commands: input.commands, files: [], timeoutSeconds: input.timeoutSeconds ?? 120, networkPolicy: "deny-all" });
    return { valid: false, status: "invalid", task, changedPaths: [], patchErrors: ["Task must be non-empty and no longer than 4000 characters."], plan };
  }
  const applied = applyProposalDiffToSnapshot(input.proposal, input.sourceFiles);
  if (!applied.ok) {
    const plan = buildSandboxExecutionPlan({ task, commands: input.commands, files: [], timeoutSeconds: input.timeoutSeconds ?? 120, networkPolicy: "deny-all" });
    return { valid: false, status: "invalid", task, changedPaths: [], patchErrors: applied.errors, plan };
  }
  const plan = buildSandboxExecutionPlan({ task, commands: input.commands, files: applied.files,
    timeoutSeconds: input.timeoutSeconds ?? 120, networkPolicy: "deny-all", approvedPlanHash: input.approvedPlanHash });
  return { valid: plan.valid, status: plan.status, task, changedPaths: applied.changedPaths, patchErrors: [], plan };
}
