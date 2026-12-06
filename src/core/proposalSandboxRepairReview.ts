import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { buildProposalSandboxPlan, type ProposalSandboxPlanResult } from "./proposalSandboxPlan";

export type SandboxValidationOutcome = "passed" | "failed" | "unknown";
export type ProposalRepairReviewStatus = "stop-success" | "repair-review-required" | "attempt-limit" | "invalid";

export interface ProposalRepairReviewInput {
  task: string;
  currentProposal: CodingLabProposalReview;
  sourceFiles: CodingLabSourceFile[];
  workspaceFiles?: CodingLabSourceFile[];
  commands: string[];
  outcome: SandboxValidationOutcome;
  failureOutput?: string;
  repairProposal?: CodingLabProposalReview;
  repairRound?: number;
  maxRepairRounds?: number;
  timeoutSeconds?: number;
}

export interface ProposalRepairReviewResult {
  status: ProposalRepairReviewStatus;
  repairRound: number;
  maxRepairRounds: number;
  nextProposalAvailable: boolean;
  failureContext: string;
  plan: ProposalSandboxPlanResult | null;
  errors: string[];
  executionEnabled: false;
  liveApplyEnabled: false;
}

const DEFAULT_MAX_REPAIR_ROUNDS = 2;
const MAX_REPAIR_ROUNDS = 3;
const MAX_FAILURE_CONTEXT_CHARS = 8_000;

function redactFailureOutput(value: string): string {
  return value
    .replace(/(api[_-]?key|token|secret|password|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{20,})\b/g, "[REDACTED-CREDENTIAL]")
    .slice(0, MAX_FAILURE_CONTEXT_CHARS);
}

/** Reviews one bounded repair round. It only creates a review plan; it never executes tests or applies files. */
export function buildProposalRepairReview(input: ProposalRepairReviewInput): ProposalRepairReviewResult {
  const repairRound = Number.isInteger(input.repairRound) ? Number(input.repairRound) : 0;
  const requestedMax = Number.isInteger(input.maxRepairRounds) ? Number(input.maxRepairRounds) : DEFAULT_MAX_REPAIR_ROUNDS;
  const maxRepairRounds = Math.max(0, Math.min(MAX_REPAIR_ROUNDS, requestedMax));
  const errors: string[] = [];

  if (repairRound < 0 || repairRound > maxRepairRounds) errors.push("Repair round is outside the configured bound.");
  if (typeof input.task !== "string" || !input.task.trim() || input.task.length > 4000) errors.push("Task must be non-empty and no longer than 4000 characters.");
  if (!input.currentProposal || typeof input.currentProposal.unifiedDiff !== "string") errors.push("Current proposal is missing its diff snapshot.");
  if (!["passed", "failed", "unknown"].includes(input.outcome)) errors.push("Validation outcome is invalid.");
  if (input.outcome === "failed" && !input.failureOutput?.trim()) errors.push("A failed validation must include bounded failure evidence.");
  if (input.outcome !== "failed" && input.repairProposal) errors.push("A repair proposal is only accepted after a failed validation.");
  if (errors.length) return {
    status: "invalid", repairRound, maxRepairRounds, nextProposalAvailable: false,
    failureContext: "", plan: null, errors, executionEnabled: false, liveApplyEnabled: false,
  };

  const failureContext = input.outcome === "failed" ? redactFailureOutput(input.failureOutput ?? "") : "";
  if (input.outcome === "passed") return {
    status: "stop-success", repairRound, maxRepairRounds, nextProposalAvailable: false,
    failureContext: "", plan: null, errors: [], executionEnabled: false, liveApplyEnabled: false,
  };
  if (input.outcome === "unknown") return {
    status: "invalid", repairRound, maxRepairRounds, nextProposalAvailable: false,
    failureContext: "", plan: null, errors: ["Validation outcome is unknown; automatic repair is not authorized."],
    executionEnabled: false, liveApplyEnabled: false,
  };
  if (repairRound >= maxRepairRounds) return {
    status: "attempt-limit", repairRound, maxRepairRounds, nextProposalAvailable: false,
    failureContext, plan: null, errors: ["Repair round limit reached; stop and request human review."],
    executionEnabled: false, liveApplyEnabled: false,
  };
  if (!input.repairProposal) return {
    status: "repair-review-required", repairRound, maxRepairRounds, nextProposalAvailable: false,
    failureContext, plan: null, errors: ["A repair candidate has not been supplied; generate one for review."],
    executionEnabled: false, liveApplyEnabled: false,
  };

  if (input.repairProposal.unifiedDiff === input.currentProposal.unifiedDiff) return {
    status: "invalid", repairRound, maxRepairRounds, nextProposalAvailable: false,
    failureContext, plan: null, errors: ["Repair candidate must differ from the failed proposal."],
    executionEnabled: false, liveApplyEnabled: false,
  };

  const plan = buildProposalSandboxPlan({
    task: input.task + " (bounded repair round " + (repairRound + 1) + ")",
    proposal: input.repairProposal,
    sourceFiles: input.sourceFiles,
    workspaceFiles: input.workspaceFiles,
    commands: input.commands,
    timeoutSeconds: input.timeoutSeconds,
  });
  if (!plan.valid) return {
    status: "invalid", repairRound, maxRepairRounds, nextProposalAvailable: false,
    failureContext, plan, errors: [...plan.patchErrors, ...plan.plan.errors],
    executionEnabled: false, liveApplyEnabled: false,
  };
  return {
    status: "repair-review-required", repairRound: repairRound + 1, maxRepairRounds,
    nextProposalAvailable: true, failureContext, plan, errors: [],
    executionEnabled: false, liveApplyEnabled: false,
  };
}
