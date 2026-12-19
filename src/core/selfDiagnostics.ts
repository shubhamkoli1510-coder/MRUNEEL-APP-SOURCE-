import type {
  SelfImprovementDiagnostics,
  SelfImprovementFinding,
  SelfImprovementSeverity,
} from "./selfImprovementEngine";

export interface SelfDiagnosticCheck {
  id: string;
  title: string;
  severity: SelfImprovementSeverity;
  affectedFiles: string[];
  run(): Promise<{ healthy: boolean; evidence?: string }>;
}

/**
 * In-process diagnostic registry.
 * Checks are read-only; reported failures are keyed so repeated errors update
 * the existing finding instead of growing an unbounded event log.
 */
export class SelfDiagnosticsRegistry implements SelfImprovementDiagnostics {
  private readonly checks = new Map<string, SelfDiagnosticCheck>();
  private readonly reported = new Map<string, SelfImprovementFinding>();

  register(check: SelfDiagnosticCheck): () => void {
    if (!check.id.trim() || !check.title.trim() || !check.affectedFiles.length) {
      throw new Error("Diagnostic check requires an id, title and affected source file.");
    }
    this.checks.set(check.id, check);
    return () => this.checks.delete(check.id);
  }

  reportFailure(input: {
    id: string;
    title: string;
    severity: SelfImprovementSeverity;
    evidence: string;
    affectedFiles: string[];
  }): void {
    this.reported.set(input.id, { ...input });
  }

  clearFailure(id: string): void {
    this.reported.delete(id);
  }

  async collect(): Promise<SelfImprovementFinding[]> {
    const findings = new Map(this.reported);
    // Use one stable snapshot so registrations changing during async checks
    // cannot mismatch a result with a different check.
    const checks = [...this.checks.values()];
    const results = await Promise.allSettled(
      checks.map(async check => ({
        check,
        result: await check.run(),
      })),
    );
    for (let index = 0; index < results.length; index++) {
      const check = checks[index];
      const outcome = results[index];
      if (outcome.status === "rejected") {
        findings.set(check.id, {
          id: check.id,
          title: check.title,
          severity: check.severity,
          evidence: outcome.reason instanceof Error ? outcome.reason.message : "Diagnostic check failed.",
          affectedFiles: [...check.affectedFiles],
        });
      } else if (!outcome.value.result.healthy) {
        findings.set(check.id, {
          id: check.id,
          title: check.title,
          severity: check.severity,
          evidence: outcome.value.result.evidence?.trim() || "Diagnostic check reported an unhealthy state.",
          affectedFiles: [...check.affectedFiles],
        });
      } else {
        findings.delete(check.id);
      }
    }

    return [...findings.values()];
  }
}
