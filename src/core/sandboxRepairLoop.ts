import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { buildProposalSandboxPlan } from "./proposalSandboxPlan";
import { buildProposalRepairReview } from "./proposalSandboxRepairReview";
import { runAutonomousSandboxBridge, type AutonomousSandboxBridgeResult } from "./autonomousSandboxBridge";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";
import { evaluateAutonomousSandboxApproval } from "./autonomousSandboxApprovalPolicy";

export type RepairLoopStatus = "passed" | "failed" | "approval-required" | "blocked" | "attempt-limit";
export interface RepairLoopApprovalRequest { planHash: string; round: number; stage: "initial" | "repair"; changedPaths: string[]; }
export interface SandboxRepairLoopInput {
  task: string;
  initialProposal: CodingLabProposalReview;
  sourceFiles: CodingLabSourceFile[];
  /** Non-secret project manifests/config required to run tests in the sandbox. */
  workspaceFiles?: CodingLabSourceFile[];
  commands: string[];
  driver: SandboxLifecycleDriver;
  requestApproval?: (request: RepairLoopApprovalRequest) => Promise<boolean>;
  /** Opt-in: auto-approve only plans accepted by the strict source-only sandbox policy. */
  autoApproveSafePlans?: boolean;
  proposeRepair: (input: { task: string; failureContext: string; round: number; previousProposal: CodingLabProposalReview }) => Promise<CodingLabProposalReview | null>;
  maxRepairRounds?: number;
  timeoutSeconds?: number;
}
export interface RepairLoopAttempt {
  round: number;
  stage: "initial" | "repair";
  planHash: string | null;
  execution: AutonomousSandboxBridgeResult | null;
  outcome: "passed" | "failed" | "unknown";
  reviewStatus?: string;
  errors: string[];
}
export interface SandboxRepairLoopResult {
  status: RepairLoopStatus;
  attempts: RepairLoopAttempt[];
  repairRounds: number;
  liveApplyEnabled: false;
  finalProposal: CodingLabProposalReview | null;
}

const MAX_REPAIR_ROUNDS = 3;

/** Orchestrates approval-gated sandbox test/repair/retest. No source mutation or live apply. */
export async function runSandboxRepairLoop(input: SandboxRepairLoopInput): Promise<SandboxRepairLoopResult> {
  const maxRepairRounds = Math.max(0, Math.min(MAX_REPAIR_ROUNDS,
    Number.isInteger(input.maxRepairRounds) ? Number(input.maxRepairRounds) : 2));
  const attempts: RepairLoopAttempt[] = [];
  let proposal = input.initialProposal;

  const initialPlan = buildProposalSandboxPlan({ task: input.task, proposal, sourceFiles: input.sourceFiles, workspaceFiles: input.workspaceFiles,
    commands: input.commands, timeoutSeconds: input.timeoutSeconds });
  if (!initialPlan.valid || !initialPlan.plan.planHash) {
    return { status: "blocked", attempts: [{ round: 0, stage: "initial", planHash: null, execution: null,
      outcome: "unknown", errors: [...initialPlan.patchErrors, ...initialPlan.plan.errors] }],
      repairRounds: 0, liveApplyEnabled: false, finalProposal: null };
  }
  const initialApproved = input.requestApproval
    ? await input.requestApproval({ planHash: initialPlan.plan.planHash, round: 0,
        stage: "initial", changedPaths: initialPlan.changedPaths })
    : input.autoApproveSafePlans === true && evaluateAutonomousSandboxApproval({ task: input.task, plan: initialPlan }).approved;
  if (!initialApproved) return { status: "approval-required", attempts: [{ round: 0, stage: "initial",
    planHash: initialPlan.plan.planHash, execution: null, outcome: "unknown", errors: ["Initial sandbox plan was not approved."] }],
    repairRounds: 0, liveApplyEnabled: false, finalProposal: proposal };

  let execution = await runAutonomousSandboxBridge({ task: initialPlan.task, files: initialPlan.plan.files,
    commands: input.commands, timeoutSeconds: input.timeoutSeconds, approvedPlanHash: initialPlan.plan.planHash,
    executionGateEnabled: true, humanApproved: true, driver: input.driver });
  let outcome: "passed" | "failed" | "unknown" = execution.status === "executed"
    ? execution.execution?.status === "completed" ? "passed" : "failed" : "unknown";
  attempts.push({ round: 0, stage: "initial", planHash: initialPlan.plan.planHash, execution, outcome,
    errors: execution.execution?.error ? [execution.execution.error] : [] });
  if (outcome === "passed") return { status: "passed", attempts, repairRounds: 0, liveApplyEnabled: false, finalProposal: proposal };
  if (outcome === "unknown" || execution.execution?.cleanup === "unconfirmed")
    return { status: "blocked", attempts, repairRounds: 0, liveApplyEnabled: false, finalProposal: proposal };

  let failureContext = [execution.execution?.stderr, execution.execution?.stdout, execution.execution?.error]
    .filter(Boolean).join("\n").slice(0, 8_000);
  for (let round = 0; round < maxRepairRounds; round++) {
    const sanitizedReview = buildProposalRepairReview({ task: input.task, currentProposal: proposal,
      sourceFiles: input.sourceFiles, workspaceFiles: input.workspaceFiles, commands: input.commands, outcome: "failed", failureOutput: failureContext,
      repairRound: round, maxRepairRounds, timeoutSeconds: input.timeoutSeconds });
    const safeFailureContext = sanitizedReview.failureContext;
    const candidate = await input.proposeRepair({ task: input.task, failureContext: safeFailureContext, round: round + 1, previousProposal: proposal });
    const review = buildProposalRepairReview({ task: input.task, currentProposal: proposal, repairProposal: candidate ?? undefined,
      sourceFiles: input.sourceFiles, workspaceFiles: input.workspaceFiles, commands: input.commands, outcome: "failed", failureOutput: safeFailureContext,
      repairRound: round, maxRepairRounds, timeoutSeconds: input.timeoutSeconds });
    if (!candidate || !review.plan?.valid || !review.plan.plan.planHash) {
      attempts.push({ round: round + 1, stage: "repair", planHash: review.plan?.plan.planHash ?? null,
        execution: null, outcome: "unknown", reviewStatus: review.status, errors: review.errors });
      return { status: review.status === "attempt-limit" ? "attempt-limit" : "blocked", attempts,
        repairRounds: round, liveApplyEnabled: false, finalProposal: proposal };
    }
    const approved = input.requestApproval
      ? await input.requestApproval({ planHash: review.plan.plan.planHash, round: round + 1,
          stage: "repair", changedPaths: review.plan.changedPaths })
      : input.autoApproveSafePlans === true && evaluateAutonomousSandboxApproval({ task: input.task, plan: review.plan }).approved;
    if (!approved) {
      attempts.push({ round: round + 1, stage: "repair", planHash: review.plan.plan.planHash,
        execution: null, outcome: "unknown", reviewStatus: "approval-required", errors: ["Repair sandbox plan was not approved."] });
      return { status: "approval-required", attempts, repairRounds: round, liveApplyEnabled: false, finalProposal: proposal };
    }
    proposal = candidate;
    execution = await runAutonomousSandboxBridge({ task: review.plan.task, files: review.plan.plan.files,
      commands: input.commands, timeoutSeconds: input.timeoutSeconds, approvedPlanHash: review.plan.plan.planHash,
      executionGateEnabled: true, humanApproved: true, driver: input.driver });
    outcome = execution.status === "executed" ? execution.execution?.status === "completed" ? "passed" : "failed" : "unknown";
    attempts.push({ round: round + 1, stage: "repair", planHash: review.plan.plan.planHash, execution, outcome,
      reviewStatus: review.status, errors: execution.execution?.error ? [execution.execution.error] : [] });
    if (outcome === "passed") return { status: "passed", attempts, repairRounds: round + 1, liveApplyEnabled: false, finalProposal: proposal };
    if (outcome === "unknown" || execution.execution?.cleanup === "unconfirmed")
      return { status: "blocked", attempts, repairRounds: round + 1, liveApplyEnabled: false, finalProposal: proposal };
    failureContext = [execution.execution?.stderr, execution.execution?.stdout, execution.execution?.error]
      .filter(Boolean).join("\n").slice(0, 8_000);
  }
  return { status: "attempt-limit", attempts, repairRounds: maxRepairRounds, liveApplyEnabled: false, finalProposal: proposal };
}
