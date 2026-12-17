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

export interface SelfImprovementSourceReader {
  read(paths: string[]): Promise<CodingLabSourceFile[]>;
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
 * The validator must run the proposed tests in an isolated, network-denied
 * sandbox and confirm cleanup. The engine never executes model-supplied shell
 * commands itself.
 */
export interface SelfImprovementValidation {
  passed: boolean;
  sandboxed: boolean;
  networkDisabled: boolean;
  cleanupConfirmed: boolean;
  summary: string;
  logs?: string;
}

export interface SelfImprovementValidator {
  validate(input: {
    proposal: CodingLabProposalReview;
    sourceFiles: CodingLabSourceFile[];
  }): Promise<SelfImprovementValidation>;
}

export interface SelfImprovementProposal {
  finding: SelfImprovementFinding;
  status: "awaiting_approval" | "blocked" | "no_safe_proposal";
  proposal?: CodingLabProposalReview;
  sourceFiles?: CodingLabSourceFile[];
  validation?: SelfImprovementValidation;
  errors: string[];
}

export interface SelfImprovementReport {
  status: "proposals_ready" | "healthy" | "attention_required";
  findingsScanned: number;
  proposals: SelfImprovementProposal[];
}

const MAX_FINDINGS = 5;
const MAX_FILES = 5;
const MAX_SOURCE_CHARS = 50_000;
const MAX_REVISIONS = 2;

function validSourcePath(path: string): boolean {
  return typeof path === "string" &&
    path.startsWith("src/") &&
    !path.includes("\\") &&
    !path.split("/").some(part => part === "." || part === ".." || part === "") &&
    !/(^|\/)\.env(\.|$)/i.test(path);
}

/**
 * Runs a read-only diagnostic -> source review -> patch proposal -> sandbox
 * validation cycle. It cannot write files, commit, push, deploy, or approve.
 */
export class SelfImprovementEngine {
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

    const proposals: SelfImprovementProposal[] = [];
    for (const finding of findings.slice(0, MAX_FINDINGS)) {
      if (!finding || !finding.id?.trim() || !finding.title?.trim() ||
          !finding.evidence?.trim() || !Array.isArray(finding.affectedFiles) ||
          finding.affectedFiles.length === 0 || finding.affectedFiles.length > MAX_FILES ||
          finding.affectedFiles.some(path => !validSourcePath(path))) {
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
      try {
        sourceFiles = await this.sources.read(paths);
      } catch (error) {
        proposals.push({
          finding,
          status: "blocked",
          errors: [error instanceof Error ? error.message : "Unable to read source files."],
        });
        continue;
      }

      const sourceChars = sourceFiles.reduce((sum, file) => sum + file.content.length, 0);
      if (sourceFiles.length !== paths.length ||
          sourceFiles.some(file => !paths.includes(file.path) || !file.content.trim()) ||
          sourceChars > MAX_SOURCE_CHARS) {
        proposals.push({
          finding,
          status: "blocked",
          errors: ["Source snapshot is incomplete, unexpected, empty, or exceeds the 50 KB review limit."],
        });
        continue;
      }

      let validationErrors: string[] = [];
      let accepted = false;
      let lastProposal: CodingLabProposalReview | undefined;
      let lastValidation: SelfImprovementValidation | undefined;

      for (let revision = 0; revision <= MAX_REVISIONS; revision++) {
        try {
          const proposal = await this.proposer.propose({
            finding,
            sourceFiles,
            previousValidationErrors: validationErrors,
            revision,
          });
          lastProposal = proposal;
          const diffCheck = validateCodingProposalDiff(proposal, sourceFiles);
          if (!diffCheck.ok) {
            validationErrors = diffCheck.errors;
            continue;
          }

          lastValidation = await this.validator.validate({ proposal, sourceFiles });
          if (!lastValidation.sandboxed || !lastValidation.networkDisabled ||
              !lastValidation.cleanupConfirmed) {
            validationErrors = ["Validation environment did not confirm sandbox isolation, network denial, and cleanup."];
            break;
          }
          if (lastValidation.passed) {
            accepted = true;
            break;
          }
          validationErrors = [lastValidation.summary || "Proposed tests failed."];
        } catch (error) {
          validationErrors = [error instanceof Error ? error.message : "Proposal or validation failed."];
          break;
        }
      }

      proposals.push({
        finding,
        status: accepted ? "awaiting_approval" : lastProposal ? "no_safe_proposal" : "blocked",
        ...(accepted && lastProposal ? { proposal: lastProposal, sourceFiles, validation: lastValidation } : {}),
        ...(lastValidation ? { validation: lastValidation } : {}),
        errors: accepted ? [] : validationErrors,
      });
    }

    const ready = proposals.some(item => item.status === "awaiting_approval");
    return {
      status: ready ? "proposals_ready" : "attention_required",
      findingsScanned: Math.min(findings.length, MAX_FINDINGS),
      proposals,
    };
  }
}
