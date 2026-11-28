export type SelfDevelopmentAuditStatus = "plan-only" | "blocked" | "executed" | "failed";
export type SelfDevelopmentAuditEvent =
  | "plan-created" | "approval-checked" | "execution-started" | "sandbox-created"
  | "sandbox-ready" | "files-uploaded" | "validation-started" | "validation-finished"
  | "repair-proposed" | "repair-budget-exhausted" | "sandbox-terminated" | "cleanup-unconfirmed"
  | "review-ready" | "execution-blocked";

export interface SelfDevelopmentAuditInput {
  event: SelfDevelopmentAuditEvent;
  status: SelfDevelopmentAuditStatus;
  planHash?: string;
  sandboxId?: string;
  commandIndex?: number;
  exitCode?: number;
  reason?: string;
  timestamp?: string;
}
export interface SelfDevelopmentAuditRecord {
  schemaVersion: 1;
  event: SelfDevelopmentAuditEvent;
  status: SelfDevelopmentAuditStatus;
  timestamp: string;
  planHash?: string;
  sandboxId?: string;
  commandIndex?: number;
  exitCode?: number;
  reason?: string;
}

const EVENTS = new Set<SelfDevelopmentAuditEvent>([
  "plan-created", "approval-checked", "execution-started", "sandbox-created",
  "sandbox-ready", "files-uploaded", "validation-started", "validation-finished",
  "repair-proposed", "repair-budget-exhausted", "sandbox-terminated",
  "cleanup-unconfirmed", "review-ready", "execution-blocked",
]);
const STATUSES = new Set<SelfDevelopmentAuditStatus>(["plan-only", "blocked", "executed", "failed"]);
const SAFE_REASON = /^[a-zA-Z0-9 .,:;_()/-]{1,240}$/;
const SAFE_ID = /^[a-zA-Z0-9_-]{1,120}$/;
const HASH = /^[a-f0-9]{64}$/i;

/** Creates a minimal structured audit record. It intentionally never accepts output, source, credentials, or command text. */
export function createSelfDevelopmentAuditRecord(input: SelfDevelopmentAuditInput): SelfDevelopmentAuditRecord {
  if (!EVENTS.has(input.event) || !STATUSES.has(input.status)) throw new Error("Invalid audit event or status.");
  const timestamp = input.timestamp ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(timestamp))) throw new Error("Audit timestamp must be a valid ISO date.");
  const record: SelfDevelopmentAuditRecord = { schemaVersion: 1, event: input.event, status: input.status, timestamp };
  if (input.planHash !== undefined) {
    if (!HASH.test(input.planHash)) throw new Error("Audit plan hash must be a SHA-256 hex digest.");
    record.planHash = input.planHash.toLowerCase();
  }
  if (input.sandboxId !== undefined) {
    if (!SAFE_ID.test(input.sandboxId)) throw new Error("Audit Sandbox ID contains invalid characters.");
    record.sandboxId = input.sandboxId;
  }
  if (input.commandIndex !== undefined) {
    if (!Number.isInteger(input.commandIndex) || input.commandIndex < 0 || input.commandIndex > 20) throw new Error("Audit command index is outside the allowed range.");
    record.commandIndex = input.commandIndex;
  }
  if (input.exitCode !== undefined) {
    if (!Number.isInteger(input.exitCode) || input.exitCode < -255 || input.exitCode > 255) throw new Error("Audit exit code is invalid.");
    record.exitCode = input.exitCode;
  }
  if (input.reason !== undefined) {
    if (!SAFE_REASON.test(input.reason)) throw new Error("Audit reason contains unsafe characters or exceeds 240 characters.");
    record.reason = input.reason;
  }
  return record;
}
