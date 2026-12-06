import type { ProposalSandboxPlanResult } from "./proposalSandboxPlan";

export const AUTONOMOUS_SANDBOX_APPROVAL_POLICY = "mruneel-safe-repair-v1";
const MAX_CHANGED_FILES = 5;
const MAX_TIMEOUT_SECONDS = 180;
const SAFE_COMMANDS = new Set(["npm run lint", "npm run test"]);
const SAFE_TEST_COMMAND = /^npm run test:[a-z0-9-]+$/;
const BLOCKED_TASK = /\b(deploy|release|publish|production|merge|push|secret|credential|password|token|api key|\.env|keystore|certificate|delete|erase|wipe|permissions?|privilege|send|message|call|payment|purchase|transfer|share externally)\b|प्रोडक्शन|डिप्लॉय|रिलीज|पासवर्ड|टोकन|डिलीट|पेमेंट|परवानगी/i;

export interface AutonomousSandboxApprovalInput {
  task: string;
  plan: ProposalSandboxPlanResult;
}

/** A policy decision, not a cryptographic signature or a grant of repository-write access. */
export interface AutonomousSandboxApprovalDecision {
  approved: boolean;
  requiresHumanReview: boolean;
  policyVersion: string;
  approvedPlanHash: string | null;
  reason: string;
}

function safeChangedPath(raw: string): boolean {
  if (typeof raw !== "string" || !raw || raw.includes("\\") || raw.startsWith("/")) return false;
  const parts = raw.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return false;
  if (!/^src\/(core|utils)\/[A-Za-z0-9._/-]+\.tsx?$/.test(raw)) return false;
  if (/(^|\/)(index|config|secrets?)(\.|$)/i.test(raw)) return false;
  return true;
}

/**
 * Allows unattended sandbox tests only for small, source-only fixes.
 * It never applies a patch, writes to Git, merges, releases, or deploys.
 * Unknown, broad, or privileged work fails closed to human review.
 */
export function evaluateAutonomousSandboxApproval(
  input: AutonomousSandboxApprovalInput,
): AutonomousSandboxApprovalDecision {
  const fail = (reason: string): AutonomousSandboxApprovalDecision => ({
    approved: false,
    requiresHumanReview: true,
    policyVersion: AUTONOMOUS_SANDBOX_APPROVAL_POLICY,
    approvedPlanHash: null,
    reason,
  });

  const { task, plan } = input;
  if (typeof task !== "string" || !task.trim() || task.length > 4000 || BLOCKED_TASK.test(task)) {
    return fail("Task is empty, too long, or includes an action reserved for human review.");
  }
  if (!plan || !plan.valid || !plan.plan.valid || !plan.plan.planHash || !plan.plan.request) {
    return fail("A valid content-bound sandbox plan is required.");
  }
  if (plan.plan.request.networkPolicy !== "deny-all") {
    return fail("Autonomous sandbox approval requires deny-all network access.");
  }
  if (plan.plan.request.timeoutSeconds > MAX_TIMEOUT_SECONDS) {
    return fail("Sandbox timeout exceeds the unattended repair limit.");
  }
  if (!Array.isArray(plan.changedPaths) || !plan.changedPaths.length ||
      plan.changedPaths.length > MAX_CHANGED_FILES ||
      new Set(plan.changedPaths).size !== plan.changedPaths.length ||
      !plan.changedPaths.every(safeChangedPath)) {
    return fail("Only up to five unique TypeScript files under src/core or src/utils may be changed autonomously.");
  }
  const commands = plan.plan.request.commands;
  if (!commands.length || commands.length > 4 ||
      new Set(commands).size !== commands.length ||
      !commands.every((command) => SAFE_COMMANDS.has(command) || SAFE_TEST_COMMAND.test(command))) {
    return fail("Sandbox commands are outside the unattended test/lint allowlist.");
  }
  return {
    approved: true,
    requiresHumanReview: false,
    policyVersion: AUTONOMOUS_SANDBOX_APPROVAL_POLICY,
    approvedPlanHash: plan.plan.planHash,
    reason: "Exact plan approved for isolated, network-disabled sandbox testing only. Source apply and release remain disabled.",
  };
}
