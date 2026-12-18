import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { applyCodingProposalDiff } from "./applyCodingProposalDiff";
import { buildSandboxExecutionPlan, type SandboxExecutionPlan } from "./sandboxExecutionPlan";
import { verifySandboxSnapshotManifest, type SandboxSnapshotManifest } from "./sandboxSnapshotManifest";
import { buildSandboxDependencyBootstrapPlan, type SandboxDependencyBootstrapPlan } from "./sandboxDependencyBootstrapPolicy";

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
  /** Optional full-project snapshot; when present its inventory hash is approval-bound. */
  snapshotManifest?: SandboxSnapshotManifest;
}

export interface SelfImprovementSandboxPlanResult {
  appliedFiles: CodingLabSourceFile[];
  plan: SandboxExecutionPlan;
  /** Retained byte-preserving payload for a future separately approved sandbox adapter. */
  snapshotManifest: SandboxSnapshotManifest | null;
  dependencyBootstrapPlan: SandboxDependencyBootstrapPlan;
}

/**
 * Converts a reviewed proposal into a content-bound, review-required sandbox plan.
 * It applies the diff to in-memory source snapshots only; it never contacts Render,
 * writes repository files, or enables sandbox execution.
 */
export function buildSelfImprovementSandboxPlan(
  input: SelfImprovementSandboxPlanInput,
): SelfImprovementSandboxPlanResult {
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

  if (input.snapshotManifest) {
    if (input.snapshotManifest.repository !== input.repository ||
        input.snapshotManifest.commitSha !== input.sourceRef ||
        !verifySandboxSnapshotManifest(input.snapshotManifest)) {
      throw new Error("Full source snapshot must match the repository and pinned commit used by this proposal.");
    }
    const manifestFiles = new Map(input.snapshotManifest.files.map(file => [
      file.path,
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(file.content, "base64")),
    ]));
    for (const file of [...input.projectFiles, ...input.sourceFiles]) {
      if (!manifestFiles.has(file.path) || manifestFiles.get(file.path) !== file.content) {
        throw new Error("Proposal source does not match the immutable repository snapshot: " + file.path);
      }
    }
  }
  const packageJsonContent = input.projectFiles.find(file => file.path === "package.json")!.content;
  const packageLockContent = input.projectFiles.find(file => file.path === "package-lock.json")!.content;
  const dependencyBootstrapPlan = buildSandboxDependencyBootstrapPlan({
    packageJsonContent,
    packageLockContent,
  });
  if (!dependencyBootstrapPlan.valid || !dependencyBootstrapPlan.planHash) {
    throw new Error("Dependency bootstrap plan is invalid: " + dependencyBootstrapPlan.errors.join(" "));
  }

  const appliedFiles = applyCodingProposalDiff(input.proposal, input.sourceFiles);
  const allFiles = [...input.projectFiles, ...appliedFiles];
  const plan = buildSandboxExecutionPlan({
    commands: input.commands,
    files: allFiles,
    timeoutSeconds: input.timeoutSeconds,
    networkPolicy: "deny-all",
    sourceIdentity: { repository: input.repository, ref: input.sourceRef },
    snapshotManifestSha256: input.snapshotManifest?.manifestSha256,
    dependencyPlanHash: dependencyBootstrapPlan.planHash,
  });
  return {
    appliedFiles,
    plan,
    snapshotManifest: input.snapshotManifest ?? null,
    dependencyBootstrapPlan,
  };
}
