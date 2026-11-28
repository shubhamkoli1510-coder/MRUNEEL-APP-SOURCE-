import { createSelfDevelopmentAuditRecord, type SelfDevelopmentAuditInput, type SelfDevelopmentAuditRecord } from "./selfDevelopmentAudit";

export interface SelfDevelopmentAuditLedgerOptions { maxRecords?: number; now?: () => string }
const DEFAULT_MAX_RECORDS = 200;
const MAX_RECORDS_LIMIT = 1000;

/** In-memory bounded ledger. Persistence and external reporting are deliberately not included. */
export class SelfDevelopmentAuditLedger {
  private records: SelfDevelopmentAuditRecord[] = [];
  private readonly maxRecords: number;
  private readonly now: () => string;

  constructor(options: SelfDevelopmentAuditLedgerOptions = {}) {
    const max = options.maxRecords ?? DEFAULT_MAX_RECORDS;
    if (!Number.isInteger(max) || max < 1 || max > MAX_RECORDS_LIMIT) throw new Error("Ledger size must be between 1 and 1000.");
    this.maxRecords = max;
    this.now = options.now ?? (() => new Date().toISOString());
  }

  append(input: SelfDevelopmentAuditInput): SelfDevelopmentAuditRecord {
    const record = createSelfDevelopmentAuditRecord({ ...input, timestamp: input.timestamp ?? this.now() });
    this.records.push(record);
    if (this.records.length > this.maxRecords) this.records.splice(0, this.records.length - this.maxRecords);
    return { ...record };
  }

  snapshot(): SelfDevelopmentAuditRecord[] {
    return this.records.map((record) => ({ ...record }));
  }

  get size(): number { return this.records.length; }
}
