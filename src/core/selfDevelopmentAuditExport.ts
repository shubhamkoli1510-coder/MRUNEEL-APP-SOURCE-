import type { SelfDevelopmentAuditRecord } from "./selfDevelopmentAudit";

/** Serialize only validated audit records; this is a data-format helper, not persistence or upload. */
export function serializeSelfDevelopmentAudit(records: readonly SelfDevelopmentAuditRecord[]): string {
  for (const record of records) {
    if (!record || record.schemaVersion !== 1 || typeof record.event !== "string" ||
        typeof record.status !== "string" || typeof record.timestamp !== "string") {
      throw new Error("Audit export contains an invalid record.");
    }
    const allowed = new Set(["schemaVersion","event","status","timestamp","planHash","sandboxId","commandIndex","exitCode","reason"]);
    if (Object.keys(record).some((key) => !allowed.has(key))) {
      throw new Error("Audit export contains an unsupported field.");
    }
  }
  return JSON.stringify({ schemaVersion: 1, records }, null, 2);
}
