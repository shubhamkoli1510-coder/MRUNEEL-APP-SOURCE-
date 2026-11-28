import type { SelfDevelopmentAuditRecord } from "./selfDevelopmentAudit";

export type SelfDevelopmentAuditIntegrityCode =
  | "too-many-records"
  | "invalid-record"
  | "unknown-fields"
  | "timestamp-order"
  | "plan-hash-mismatch"
  | "execution-without-start"
  | "execution-after-block"
  | "review-ready-before-validation"
  | "review-ready-before-cleanup"
  | "review-ready-after-cleanup-failure";

export interface SelfDevelopmentAuditIntegrityIssue {
  code: SelfDevelopmentAuditIntegrityCode;
  index: number;
  message: string;
}

const ALLOWED_KEYS = new Set([
  "schemaVersion", "event", "status", "timestamp", "planHash", "sandboxId",
  "commandIndex", "exitCode", "reason",
]);
const VALID_EVENTS = new Set([\n  "plan-created", "approval-checked", "execution-started", "sandbox-created",\n  "sandbox-ready", "files-uploaded", "validation-started", "validation-finished",\n  "repair-proposed", "repair-budget-exhausted", "sandbox-terminated",\n  "cleanup-unconfirmed", "review-ready", "execution-blocked",\n]);\nconst VALID_STATUSES = new Set(["plan-only", "blocked", "executed", "failed"]);\nconst EXECUTION_EVENTS = new Set([
  "sandbox-created", "sandbox-ready", "files-uploaded", "validation-started",
  "validation-finished", "repair-proposed", "repair-budget-exhausted",
  "sandbox-terminated", "cleanup-unconfirmed", "review-ready",
]);

/**
 * Read-only consistency checks for the gate's bounded audit snapshot.
 * It never modifies records, executes commands, or approves a plan.
 */
export function validateSelfDevelopmentAuditIntegrity(
  records: readonly SelfDevelopmentAuditRecord[],
): SelfDevelopmentAuditIntegrityIssue[] {
  const issues: SelfDevelopmentAuditIntegrityIssue[] = [];
  if (records.length > 20) {
    issues.push({ code: "too-many-records", index: 20, message: "Audit snapshot exceeds the gate's 20-record bound." });
  let previousTimestamp = Number.NEGATIVE_INFINITY;
  let knownPlanHash: string | undefined;
  let executionStarted = false;
  let executionBlocked = false;
  let validationSucceeded = false;
  let cleanupConfirmed = false;
  let cleanupFailed = false;

  records.forEach((record, index) => {
    const raw = record as unknown as Record<string, unknown>;
    if (!record || record.schemaVersion !== 1 || typeof record.event !== "string" ||
        typeof record.status !== "string" || !VALID_STATUSES.has(record.status) ||\n        !VALID_EVENTS.has(record.event) || typeof record.timestamp !== "string" ||
        !Number.isFinite(Date.parse(record.timestamp))) {
      issues.push({ code: "invalid-record", index, message: "Record is malformed or has an unsupported schema." });
      return;
    }
    const unknownKeys = Object.keys(raw).filter((key) => !ALLOWED_KEYS.has(key));
    if (unknownKeys.length) {
      issues.push({ code: "unknown-fields", index, message: "Record contains fields outside the audit schema." });
    }
    const timestamp = Date.parse(record.timestamp);
    if (timestamp < previousTimestamp) {
      issues.push({ code: "timestamp-order", index, message: "Audit timestamps are not monotonic." });
    }
    previousTimestamp = timestamp;

    if (record.planHash) {
      if (knownPlanHash && record.planHash !== knownPlanHash) {
        issues.push({ code: "plan-hash-mismatch", index, message: "Audit records refer to different plan hashes." });
      } else {
        knownPlanHash = record.planHash;
      }
    }
    if (record.event === "execution-started") executionStarted = true;
    if (record.event === "execution-blocked") executionBlocked = true;
    if (EXECUTION_EVENTS.has(record.event) && !executionStarted) {
      issues.push({ code: "execution-without-start", index, message: "Execution-related event appears before execution-started." });
    }
    if (EXECUTION_EVENTS.has(record.event) && executionBlocked) {
      issues.push({ code: "execution-after-block", index, message: "Execution-related event appears after execution-blocked." });
    }
    if (record.event === "validation-finished" && record.status === "executed") validationSucceeded = true;
    if (record.event === "sandbox-terminated" && record.status === "executed") cleanupConfirmed = true;
    if (record.event === "cleanup-unconfirmed" || (record.event === "sandbox-terminated" && record.status === "failed")) cleanupFailed = true;
    if (record.event === "review-ready") {\n      if (record.status !== "executed") {\n        issues.push({ code: "invalid-record", index, message: "Review-ready status must be executed." });\n      }
      if (!validationSucceeded) {
        issues.push({ code: "review-ready-before-validation", index, message: "Review-ready is recorded before successful validation." });
      }
      if (!cleanupConfirmed) {
        issues.push({ code: "review-ready-before-cleanup", index, message: "Review-ready is recorded before confirmed sandbox cleanup." });
      }
      if (cleanupFailed) {
        issues.push({ code: "review-ready-after-cleanup-failure", index, message: "Review-ready is recorded despite cleanup failure." });
      }
    }
  });
  return issues;
}
