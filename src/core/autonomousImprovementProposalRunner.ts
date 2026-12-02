import {
  prepareAutonomousImprovement,
} from "./selfImprovementHandoff";
import {
  MAX_REVISIONS,
  MAX_VALIDATION_ATTEMPTS,
  initialCodingLoopState,
  transitionCodingLoop,
  type CodingLoopState,
} from "./autonomousCodingLoop";
import {
  createMultiFileProposalReviewSnapshot,
  type CodingLabProposalReview,
  type CodingLabSourceFile,
} from "./codingLabApproval";
import { validateCodingProposalDiff, type ProposalDiffValidation } from "./codingProposalDiffPolicy";
import type { ImprovementEvidence } from "./selfImprovementEngine";

export type AutonomousProposalProvider = (input: {
  task: string;
  files: CodingLabSourceFile[];
  attempt: number;
  previousErrors: string[];
}) => Promise<CodingLabProposalReview>;

export interface AutonomousProposalRunInput {
  evidence: ImprovementEvidence[];
  files: CodingLabSourceFile[];
  provider: AutonomousProposalProvider;
  generatedAt?: string;
}

export interface AutonomousProposalRunResult {
  status: "proposal-ready" | "no-candidate" | "blocked" | "failed";
  selectedTask: string | null;
  proposal: CodingLabProposalReview | null;
  validation: ProposalDiffValidation | null;
  reviewSnapshot: string | null;
  loopState: CodingLoopState;
  attempts: number;
  reason: string;
  codeExecuted: false;
  testsExecuted: false;
  repositoryMutated: false;
  deploymentPerformed: false;
}

const MAX_FILES = 5;
const MAX_FILE_CHARS = 20_000;
const MAX_TOTAL_CHARS = 50_000;

function validSourceFiles(files: CodingLabSourceFile[]): string | null {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) {
    return "Provide 1–5 exact source files before autonomous proposal generation.";
  }
  const seen = new Set<string>();
  let total = 0;
  for (const file of files) {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string" ||
        !file.path.trim() || !file.content.trim()) return "Every source file needs a path and non-empty content.";
    const path = file.path.trim().replace(/\\/g, "/");
    const segments = path.split("/");
    if (path.startsWith("/") || segments.some(part => !part || part === "." || part === "..") ||
        /[\u0000-\u001f\u007f\s"'<>:|?*]/.test(path) ||
        !(path.startsWith("src/") || path.startsWith("android/app/src/") || path === "package.json" || path === "server.ts")) {
      return "Source file path is outside the allowed canonical source scope.";
    }
    if (seen.has(path)) return "Duplicate source file paths are not allowed.";
    seen.add(path);
    if (file.content.length > MAX_FILE_CHARS) return "A source file exceeds the 20,000-character limit.";
    total += file.content.length;
  }
  if (total > MAX_TOTAL_CHARS) return "Source files exceed the 50,000-character total limit.";
  return null;
}

/**
 * Runs evidence selection, bounded proposal generation and structural diff validation.
 * This deliberately does not execute commands, tests, repository writes, or deployments.
 */
export async function runAutonomousImprovementProposal(
  input: AutonomousProposalRunInput,
): Promise<AutonomousProposalRunResult> {
  const handoff = prepareAutonomousImprovement(input.evidence, input.generatedAt);
  const base = {
    selectedTask: handoff.selected?.task ?? null,
    codeExecuted: false as const,
    testsExecuted: false as const,
    repositoryMutated: false as const,
    deploymentPerformed: false as const,
  };

  if (!handoff.selected) {
    return {
      ...base, status: "no-candidate", proposal: null, validation: null,
      reviewSnapshot: null, loopState: handoff.loopState, attempts: 0, reason: handoff.reason,
    };
  }

  const sourceError = validSourceFiles(input.files);
  if (sourceError) {
    return {
      ...base, status: "blocked", proposal: null, validation: null,
      reviewSnapshot: null,
      loopState: transitionCodingLoop(handoff.loopState, { type: "unsafe_request", reason: sourceError }),
      attempts: 0, reason: sourceError,
    };
  }

  let loopState = transitionCodingLoop(handoff.loopState, { type: "plan_ready" });
  let previousErrors: string[] = [];
  let lastProposal: CodingLabProposalReview | null = null;
  let lastValidation: ProposalDiffValidation | null = null;

  for (let attempt = 1; attempt <= MAX_VALIDATION_ATTEMPTS; attempt++) {
    try {
      lastProposal = await input.provider({
        task: handoff.selected.task,
        files: input.files.map(file => ({ ...file })),
        attempt,
        previousErrors: [...previousErrors],
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Proposal provider failed.";
      loopState = { ...loopState, stage: "failed", approved: false, lastError: message };
      return {
        ...base, status: "failed", proposal: null, validation: null,
        reviewSnapshot: null, loopState, attempts: attempt,
        reason: "Proposal generation failed; no code or tests were executed.",
      };
    }

    loopState = transitionCodingLoop(loopState, { type: "proposal_ready" });
    lastValidation = validateCodingProposalDiff(lastProposal, input.files);
    if (lastValidation.ok) {
      loopState = transitionCodingLoop(loopState, { type: "validation_passed" });
      return {
        ...base, status: "proposal-ready", proposal: lastProposal, validation: lastValidation,
        reviewSnapshot: createMultiFileProposalReviewSnapshot(handoff.selected.task, input.files, lastProposal),
        loopState, attempts: attempt,
        reason: "A structurally valid proposal is ready for review/export. No source was changed and no test command was run.",
      };
    }

    previousErrors = [...lastValidation.errors];
    loopState = transitionCodingLoop(loopState, {
      type: "validation_failed",
      reason: previousErrors.join(" "),
    });
    if (loopState.stage !== "revising") {
      return {
        ...base, status: "failed", proposal: lastProposal, validation: lastValidation,
        reviewSnapshot: null, loopState, attempts: attempt,
        reason: "Validation budget exhausted or proposal rejected. Escalate for human review.",
      };
    }
    loopState = transitionCodingLoop(loopState, { type: "revision_ready" });
  }

  return {
    ...base, status: "failed", proposal: lastProposal, validation: lastValidation,
    reviewSnapshot: null, loopState: {
      ...loopState, stage: "failed", approved: false,
      lastError: `Bounded proposal budget exhausted (max ${MAX_VALIDATION_ATTEMPTS} validations, ${MAX_REVISIONS} revisions).`,
    }, attempts: MAX_VALIDATION_ATTEMPTS,
    reason: "Bounded proposal budget exhausted; no patch was approved.",
  };
}
