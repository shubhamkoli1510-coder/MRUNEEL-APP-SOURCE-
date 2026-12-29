import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { validateCodingProposalDiff } from "./codingProposalDiffPolicy";

export type SelfImprovementSeverity = "low" | "medium" | "high" | "critical";

export interface SelfImprovementFinding {
  id: string;
  title: string;
  severity: SelfImprovementSeverity;
  evidence: string;
  affectedFiles: string[];
}

export interface SelfImprovementDiagnostics {
  collect(): Promise<SelfImprovementFinding[]>;
}

export interface SelfImprovementSourceSnapshot {
  ref: string;
  files: CodingLabSourceFile[];
}

export interface SelfImprovementSourceReader {
  read(paths: string[]): Promise<SelfImprovementSourceSnapshot>;
}

export interface SelfImprovementProposer {
  propose(input: {
    finding: SelfImprovementFinding;
    sourceFiles: CodingLabSourceFile[];
    previousValidationErrors: string[];
    revision: number;
  }): Promise<CodingLabProposalReview>;
}

/**
 * A validator must independently rebuild the exact content-bound plan and
 * compare its hash with approvedPlanHash before creating any sandbox.
 */
export interface SelfImprovementValidation {
  passed: boolean;
  sandboxed: boolean;
  networkDisabled: boolean;
  cleanupConfirmed: boolean;
  planHash: string;
  summary: string;
  logs?: string;
}

export interface SelfImprovementValidator {
  validate(input: {
    proposal: CodingLabProposalReview;
    sourceFiles: CodingLabSourceFile[];
    sourceRef: string;
    approvedPlanHash: string;
  }): Promise<SelfImprovementValidation>;
}

export interface SelfImprovementProposal {
  finding: SelfImprovementFinding;
  status: "awaiting_sandbox_approval" | "awaiting_approval" | "blocked" | "no_safe_proposal";
  proposal?: CodingLabProposalReview;
  sourceFiles?: CodingLabSourceFile[];
  sourceRef?: string;
  validation?: SelfImprovementValidation;
  errors: string[];
}

export interface SelfImprovementReport {
  status: "proposals_ready" | "healthy" | "attention_required";
  findingsScanned: number;
  proposals: SelfImprovementProposal[];
}

const MAX_FILES = 5;
const MAX_FINDINGS = 25;
const MAX_FINDING_ID_CHARS = 100;
const MAX_FINDING_TITLE_CHARS = 300;
const MAX_FINDING_EVIDENCE_CHARS = 4_000;
const MAX_SOURCE_PATH_CHARS = 240;
const MAX_SOURCE_CHARS = 50_000;
const MAX_REVISIONS = 2;
const SEVERITY_PRIORITY: Record<SelfImprovementSeverity, number> = { critical: 4, high: 3, medium: 2, low: 1 };
const PLAN_HASH_PATTERN = /^[a-f0-9]{64}$/;

function freezeFinding(finding: SelfImprovementFinding): SelfImprovementFinding {
  const copy: SelfImprovementFinding = {
    ...finding,
    affectedFiles: [...finding.affectedFiles],
  };
  Object.freeze(copy.affectedFiles);
  return Object.freeze(copy);
}

function freezeSourceFiles(files: CodingLabSourceFile[]): CodingLabSourceFile[] {
  const copy = files.map(file => Object.freeze({ path: file.path, content: file.content }));
  return Object.freeze(copy) as unknown as CodingLabSourceFile[];
}

function validSourcePath(path: string): boolean {
  return typeof path === "string" &&
    path.startsWith("src/") &&
    !path.includes("\\") &&
    !path.split("/").some(part => part === "." || part === ".." || part === "") &&
    !/(^|\/)\.env(\.|$)/i.test(path) &&
    !/(secret|credential|keystore|\.jks|\.p12)/i.test(path);
}

/**
 * Two-phase self-improvement:
 * 1) run() only diagnoses, reads source and prepares a structurally valid proposal.
 * 2) validateApprovedProposal() may run tests only after the caller supplies
 *    explicit approval for the exact content-bound sandbox plan hash.
 *
 * This engine never writes files, commits, pushes, deploys, or approves a patch.
 */
export class SelfImprovementEngine {
  /** Only unchanged proposal objects emitted by this engine instance may enter validation. */
  private readonly preparedProposals = new WeakMap<SelfImprovementProposal, string>();

  private snapshotPreparedProposal(proposal: SelfImprovementProposal): string | undefined {
    try {
      return JSON.stringify([
        proposal.finding,
        proposal.proposal,
        proposal.sourceFiles,
        proposal.sourceRef,
      ]);
    } catch {
      return undefined;
    }
  }

  constructor(
    private readonly diagnostics: SelfImprovementDiagnostics,
    private readonly sources: SelfImprovementSourceReader,
    private readonly proposer: SelfImprovementProposer,
    private readonly validator: SelfImprovementValidator,
  ) {}

  async run(): Promise<SelfImprovementReport> {
    const findings = await this.diagnostics.collect();
    if (!Array.isArray(findings)) {
      throw new Error("Diagnostics provider returned an invalid result.");
    }
    if (findings.length === 0) {
      return { status: "healthy", findingsScanned: 0, proposals: [] };
    }

    // Bound work per run so a faulty diagnostics adapter cannot trigger an
    // unbounded sequence of AI proposal requests.
    // Do not let a long tail of low-impact findings hide a critical regression.
    // Preserve original order within equal severity for deterministic review.
    const boundedFindings = findings
      .map((finding, index) => ({ finding, index }))
      .sort((left, right) => {
        const leftPriority = left.finding && SEVERITY_PRIORITY[left.finding.severity] ? SEVERITY_PRIORITY[left.finding.severity] : 0;
        const rightPriority = right.finding && SEVERITY_PRIORITY[right.finding.severity] ? SEVERITY_PRIORITY[right.finding.severity] : 0;
        return rightPriority - leftPriority || left.index - right.index;
      })
      .slice(0, MAX_FINDINGS)
      .map(item => item.finding);
    const proposals: SelfImprovementProposal[] = [];
    for (const finding of boundedFindings) {
      if (!finding || typeof finding !== "object" ||
          typeof finding.id !== "string" || !finding.id.trim() ||
          finding.id.length > MAX_FINDING_ID_CHARS ||
          typeof finding.title !== "string" || !finding.title.trim() ||
          finding.title.length > MAX_FINDING_TITLE_CHARS ||
          !["low", "medium", "high", "critical"].includes(finding.severity) ||
          typeof finding.evidence !== "string" || !finding.evidence.trim() ||
          finding.evidence.length > MAX_FINDING_EVIDENCE_CHARS ||
          !Array.isArray(finding.affectedFiles) ||
          finding.affectedFiles.length === 0 || finding.affectedFiles.length > MAX_FILES ||
          finding.affectedFiles.some(path => typeof path !== "string" ||
            path.length > MAX_SOURCE_PATH_CHARS || !validSourcePath(path))) {
        proposals.push({
          finding,
          status: "blocked",
          errors: ["Finding is incomplete or references a protected/out-of-scope source path."],
        });
        continue;
      }

      const paths = [...new Set(finding.affectedFiles)];
      if (paths.length !== finding.affectedFiles.length) {
        proposals.push({ finding, status: "blocked", errors: ["Finding contains duplicate source paths."] });
        continue;
      }

      let sourceFiles: CodingLabSourceFile[];
      let sourceRef: string;
      try {
        const snapshot = await this.sources.read(paths);
        sourceFiles = snapshot?.files;
        sourceRef = snapshot?.ref;
      } catch (error) {
        proposals.push({
          finding,
          status: "blocked",
          errors: [error instanceof Error ? error.message : "Unable to read source files."],
        });
        continue;
      }

      const validSourceArray = Array.isArray(sourceFiles);
      if (!/^[a-f0-9]{40}$/i.test(sourceRef || "")) {
        proposals.push({ finding, status: "blocked", errors: ["Source reader did not provide an immutable 40-character commit SHA."] });
        continue;
      }
      const sourceChars = validSourceArray
        ? sourceFiles.reduce((sum, file) =>
            sum + (file && typeof file.content === "string" ? file.content.length : 0), 0)
        : MAX_SOURCE_CHARS + 1;
      if (!validSourceArray || sourceFiles.length !== paths.length ||
          sourceFiles.some((file, index) => !file || file.path !== paths[index] ||
            typeof file.content !== "string" || !file.content.trim()) ||
          sourceChars > MAX_SOURCE_CHARS) {
        proposals.push({
          finding,
          status: "blocked",
          errors: ["Source snapshot is incomplete, unexpected, empty, or exceeds the 50 KB review limit."],
        });
        continue;
      }

      const protectedFinding = freezeFinding(finding);
      const protectedSourceFiles = freezeSourceFiles(sourceFiles);
      let proposal: CodingLabProposalReview | undefined;
      let proposalErrors: string[] = [];
      for (let revision = 0; revision <= MAX_REVISIONS; revision++) {
        try {
          const candidate = await this.proposer.propose({
            finding: protectedFinding,
            sourceFiles: protectedSourceFiles,
            previousValidationErrors: Object.freeze([...proposalErrors]) as unknown as string[],
            revision,
          });
          const diffCheck = validateCodingProposalDiff(candidate, protectedSourceFiles);
          if (diffCheck.ok) {
            proposal = candidate;
            break;
          }
          proposalErrors = diffCheck.errors;
        } catch (error) {
          proposalErrors = [error instanceof Error ? error.message : "AI proposal generation failed."];
          break;
        }
      }

      if (!proposal) {
        proposals.push({
          finding,
          status: "no_safe_proposal",
          errors: proposalErrors.length ? proposalErrors : ["No structurally valid proposal was produced."],
        });
        continue;
      }

      const preparedProposal: SelfImprovementProposal = {
        finding: protectedFinding,
        status: "awaiting_sandbox_approval",
        proposal,
        sourceFiles: protectedSourceFiles,
        sourceRef,
        errors: [],
      };
      const preparedSnapshot = this.snapshotPreparedProposal(preparedProposal);
      if (preparedSnapshot === undefined) {
        proposals.push({
          finding,
          status: "blocked",
          errors: ["Prepared proposal could not be safely fingerprinted."],
        });
        continue;
      }
      this.preparedProposals.set(preparedProposal, preparedSnapshot);
      proposals.push(preparedProposal);
    }

    const ready = proposals.some(item => item.status === "awaiting_sandbox_approval" ||
      item.status === "awaiting_approval");
    return {
      status: ready ? "proposals_ready" : "attention_required",
      findingsScanned: boundedFindings.length,
      proposals,
    };
  }

  /**
   * Runs sandbox validation only after explicit approval of the exact plan hash.
   * The trusted validator must rebuild the plan and reject any hash mismatch.
   */
  async validateApprovedProposal(input: {
    prepared: SelfImprovementProposal;
    approvedPlanHash: string;
  }): Promise<SelfImprovementProposal> {
    const { prepared, approvedPlanHash } = input;
    const storedSnapshot = prepared ? this.preparedProposals.get(prepared) : undefined;
    const currentSnapshot = prepared ? this.snapshotPreparedProposal(prepared) : undefined;
    if (!prepared || storedSnapshot === undefined || currentSnapshot !== storedSnapshot ||
        prepared.status !== "awaiting_sandbox_approval" ||
        !prepared.finding || !prepared.proposal || !Array.isArray(prepared.sourceFiles) ||
        !/^[a-f0-9]{40}$/i.test(prepared.sourceRef || "")) {
      return {
        finding: prepared?.finding,
        status: "blocked",
        errors: ["A complete, unchanged proposal from the preparation phase is required."],
      };
    }
    const { finding, proposal, sourceFiles, sourceRef } = prepared;
    if (!PLAN_HASH_PATTERN.test(approvedPlanHash)) {
      return {
        finding,
        status: "blocked",
        errors: ["A valid SHA-256 approval hash for the exact sandbox plan is required."],
      };
    }
    const diffCheck = validateCodingProposalDiff(proposal, sourceFiles);
    if (!diffCheck.ok) {
      return { finding, status: "blocked", errors: diffCheck.errors };
    }

    // Consume this engine-issued proposal before crossing the validator boundary.
    // A failed attempt requires generating a fresh proposal rather than replaying approval.
    this.preparedProposals.delete(prepared);

    try {
      const validation = await this.validator.validate({
        proposal,
        sourceFiles,
        sourceRef,
        approvedPlanHash,
      });
      // Treat the validator response as untrusted runtime data even though its
      // TypeScript interface is strict: JavaScript adapters and remote bridges
      // can still return malformed values.
      if (!validation || typeof validation !== "object" ||
          typeof validation.planHash !== "string" ||
          typeof validation.summary !== "string" ||
          typeof validation.passed !== "boolean" ||
          typeof validation.sandboxed !== "boolean" ||
          typeof validation.networkDisabled !== "boolean" ||
          typeof validation.cleanupConfirmed !== "boolean") {
        return {
          finding,
          status: "blocked",
          errors: ["Sandbox validator returned a malformed validation result."],
        };
      }
      if (validation.planHash !== approvedPlanHash) {
        return {
          finding,
          status: "blocked",
          validation,
          errors: ["Sandbox plan hash did not match the user's approved plan."],
        };
      }
      if (validation.sandboxed !== true || validation.networkDisabled !== true ||
          validation.cleanupConfirmed !== true) {
        return {
          finding,
          status: "blocked",
          validation,
          errors: ["Validation environment did not confirm sandbox isolation, network denial, and cleanup."],
        };
      }
      if (validation.passed !== true) {
        return {
          finding,
          status: "no_safe_proposal",
          validation,
          errors: [validation.summary || "Proposed tests failed."],
        };
      }
      return {
        finding,
        status: "awaiting_approval",
        proposal,
        sourceFiles,
        sourceRef,
        validation,
        errors: [],
      };
    } catch (error) {
      return {
        finding,
        status: "blocked",
        errors: [error instanceof Error ? error.message : "Sandbox validation failed."],
      };
    }
  }
}
