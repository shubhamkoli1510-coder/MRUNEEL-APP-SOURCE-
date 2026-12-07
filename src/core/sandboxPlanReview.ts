import { timingSafeEqual } from "node:crypto";
import { buildSandboxExecutionPlan } from "./sandboxExecutionPlan";

export interface SandboxPlanReviewResponse {
  valid: boolean;
  approved: boolean;
  status?: string;
  planHash?: string;
  task?: string;
  commands?: string[];
  files?: Array<{ path: string; characters: number }>;
  timeoutSeconds?: number;
  networkPolicy?: "deny-all";
  requiresExplicitApproval?: true;
  approvalBoundToExactPlanHash?: true;
  executionEnabled: false;
  sandboxCreated: false;
  commandsExecuted: false;
  errors?: string[];
}

export function verifySandboxReviewBearer(
  authorization: unknown,
  expectedToken: string | undefined,
): boolean {
  if (!expectedToken || typeof authorization !== "string") return false;
  const prefix = "Bearer ";
  if (!authorization.startsWith(prefix)) return false;
  const supplied = Buffer.from(authorization.slice(prefix.length), "utf8");
  const expected = Buffer.from(expectedToken, "utf8");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function createSandboxReviewRateLimiter(options?: {
  maxRequests?: number;
  windowMs?: number;
  maxBuckets?: number;
}) {
  const maxRequests = options?.maxRequests ?? 10;
  const windowMs = options?.windowMs ?? 60 * 60 * 1000;
  const maxBuckets = options?.maxBuckets ?? 2000;
  const buckets = new Map<string, number[]>();

  return {
    allow(key: string, now = Date.now()): boolean {
      const recent = (buckets.get(key) ?? []).filter(timestamp => now - timestamp < windowMs);
      const allowed = recent.length < maxRequests;
      if (allowed) recent.push(now);

      // Expire idle buckets and enforce a hard memory bound for attacker-controlled keys.
      if (buckets.size >= maxBuckets && !buckets.has(key)) {
        for (const [bucketKey, timestamps] of buckets) {
          if (timestamps.every(timestamp => now - timestamp >= windowMs)) buckets.delete(bucketKey);
        }
        if (buckets.size >= maxBuckets) return false;
      }
      buckets.set(key, recent);
      return allowed;
    },
  };
}

/** Validates and summarizes a content-bound review; never creates or executes a Sandbox. */
export function createSandboxPlanReview(payload: unknown): SandboxPlanReviewResponse {
  if (!payload || typeof payload !== "object") {
    throw new Error("A task, bounded commands array, and explicit files array are required.");
  }
  const value = payload as Record<string, unknown>;
  if (!Array.isArray(value.commands) || !Array.isArray(value.files) || value.files.length > 40) {
    throw new Error("A task, bounded commands array, and explicit files array are required.");
  }

  const totalCharacters = value.files.reduce((total: number, file: unknown) => {
    if (!file || typeof file !== "object" || typeof (file as { content?: unknown }).content !== "string") return total;
    return total + (file as { content: string }).content.length;
  }, 0);
  if (totalCharacters > 50_000) throw new Error("Sandbox review input exceeds the 50,000-character limit.");

  const task = typeof value.task === "string" ? value.task.slice(0, 200) : "";
  const plan = buildSandboxExecutionPlan({
    task,
    commands: value.commands as string[],
    files: value.files as Array<{ path: string; content: string }>,
    timeoutSeconds: value.timeoutSeconds as number,
    networkPolicy: value.networkPolicy as "deny-all",
    approvedPlanHash: typeof value.approvedPlanHash === "string" ? value.approvedPlanHash : undefined,
  });
  if (!plan.valid || !plan.planHash || !plan.request) {
    return {
      valid: false,
      approved: false,
      executionEnabled: false,
      sandboxCreated: false,
      commandsExecuted: false,
      errors: plan.errors,
    };
  }

  return {
    valid: true,
    approved: plan.approved,
    status: plan.status,
    planHash: plan.planHash,
    task,
    commands: plan.request.commands,
    files: plan.files.map(file => ({ path: file.path, characters: file.content.length })),
    timeoutSeconds: plan.request.timeoutSeconds,
    networkPolicy: "deny-all",
    requiresExplicitApproval: true,
    approvalBoundToExactPlanHash: true,
    executionEnabled: false,
    sandboxCreated: false,
    commandsExecuted: false,
  };
}
