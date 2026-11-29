export type SandboxRepairDecision = "stop" | "complete" | "review-required" | "repair-proposal-allowed";
export interface SandboxRepairPolicyInput {
  attempt: number;
  maxAttempts?: number;
  sandboxCompleted: boolean;
  testsPassed: boolean;
  failureOutput?: string;
  humanApprovedRepair?: boolean;
}
export interface SandboxRepairPolicyResult {
  decision: SandboxRepairDecision;
  attempt: number;
  maxAttempts: number;
  boundedFailureOutput: string;
  reason: string;
}
const MAX_REPAIR_ATTEMPTS = 2;
const MAX_FAILURE_OUTPUT_CHARS = 10_000;

/** Deterministic gate only: never generates code, starts sandboxes, or executes tests. */
export function evaluateSandboxRepairPolicy(input: SandboxRepairPolicyInput): SandboxRepairPolicyResult {
  const requestedMax = typeof input.maxAttempts === "number" && Number.isFinite(input.maxAttempts)\n    ? Math.floor(input.maxAttempts) : MAX_REPAIR_ATTEMPTS;\n  const maxAttempts = Math.min(MAX_REPAIR_ATTEMPTS, Math.max(0, requestedMax));
  const attempt = Number.isInteger(input.attempt) ? input.attempt : -1;
  const raw = typeof input.failureOutput === "string" ? input.failureOutput : "";
  const boundedFailureOutput = raw.slice(0, MAX_FAILURE_OUTPUT_CHARS);
  const result = (decision: SandboxRepairDecision, reason: string): SandboxRepairPolicyResult =>
    ({ decision, attempt, maxAttempts, boundedFailureOutput, reason });
  if (attempt < 0 || attempt > maxAttempts) return result("stop", "Attempt counter is invalid or exceeds the configured bound.");
  if (!input.sandboxCompleted) return result("stop", "Sandbox completion is not confirmed; no repair may proceed.");
  if (input.testsPassed) return result("complete", "Sandbox tests passed; repair loop ends.");
  if (!boundedFailureOutput.trim()) return result("stop", "Failure output is missing; no repair proposal can be grounded.");
  if (attempt >= maxAttempts) return result("stop", "Maximum bounded repair attempts reached.");
  if (input.humanApprovedRepair !== true) return result("review-required", "A repair proposal may be considered, but explicit human approval is required.");
  return result("repair-proposal-allowed", "One bounded repair proposal may be requested from the limited failure output; this does not authorize execution.");
}
