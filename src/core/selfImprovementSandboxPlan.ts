import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { applyCodingProposalDiff } from "./applyCodingProposalDiff";
import { buildSandboxExecutionPlan, type SandboxExecutionPlan } from "./sandboxExecutionPlan";

export interface SelfImprovementSandboxPlanInput {
  proposal: CodingLabProposalReview;
  sourceFiles: CodingLabSourceFile[];
  /** Exact lockfile and project configuration snapshots needed by the test runner. */
  projectFiles: CodingLabSourceFile[];
  commands: string[];
  timeoutSeconds: number;
  /** Exact repository and immutable branch/commit used for every fetched snapshot. */
  repository: string;
  sourceRef: string;
}

export interface SelfImprovementSandboxPlanResult {
  appliedFiles: CodingLabSourceFile[];
  plan: SandboxExecutionPlan;
}

/**
 * Converts a reviewed proposal into a content-bound, review-required sandbox plan.
 * It applies the diff to in-memory source snapshots only; it never contacts Render,
 * writes repository files, or enables sandbox execution.
 */
export function buildSelfImprovementSandboxPlan(
  input: SelfImprovementSandboxPlanInput,
): SelfImprovementSandboxPlanResult {
  const appliedFiles = applyCodingProposalDiff(input.proposal, input.sourceFiles);
  const projectPaths = new Set<string>();
  for (const file of input.projectFiles) {
    if (!["package.json", "package-lock.json", "tsconfig.json", "vite.config.ts"].includes(file.path)) {
      throw new Error("Unsupported sandbox project file: " + file.path);
    }
    if (projectPaths.has(file.path)) throw new Error("Duplicate sandbox project file: " + file.path);
    if (!file.content.trim()) throw new Error("Sandbox project file is empty: " + file.path);
    projectPaths.add(file.path);
  }
  if (!projectPaths.has("package.json") || !projectPaths.has("package-lock.json")) {
    throw new Error("Exact package.json and package-lock.json snapshots are required.");
  }

  const allFiles = [...input.projectFiles, ...appliedFiles];
  const plan = buildSandboxExecutionPlan({
    commands: input.commands,
    files: allFiles,
    timeoutSeconds: input.timeoutSeconds,
    networkPolicy: "deny-all",
    sourceIdentity: { repository: input.repository, ref: input.sourceRef },
  });
  return { appliedFiles, plan };
}
