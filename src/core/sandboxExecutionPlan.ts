import { createHash } from "node:crypto";
import { validateSandboxJobRequest, type SandboxJobRequest } from "./sandboxJobPolicy";

const MAX_FILE_CHARACTERS = 200_000;
const MAX_TOTAL_CHARACTERS = 250_000;

export interface SandboxInputFile {
  path: string;
  content: string;
}

export interface SandboxExecutionPlanInput {
  commands: string[];
  files: SandboxInputFile[];
  timeoutSeconds: number;
  networkPolicy: "deny-all";
  /** Must equal the hash returned by a prior review of this exact plan. */
  approvedPlanHash?: string;
  /** Repository and immutable branch/commit identity used to fetch these snapshots. */
  sourceIdentity?: { repository: string; ref: string };
  /** Hash of the complete immutable repository manifest, when one is attached. */
  snapshotManifestSha256?: string;
  /** Hash of the reviewed lockfile-bound dependency bootstrap contract. */
  dependencyPlanHash?: string;
}

export interface SandboxExecutionPlan {
  valid: boolean;
  approved: boolean;
  executionEnabled: false;
  status: "invalid" | "review-required" | "approved-plan-only";
  planHash: string | null;
  snapshotManifestSha256: string | null;
  dependencyPlanHash: string | null;
  errors: string[];
  request: SandboxJobRequest | null;
  files: SandboxInputFile[];
}

const issuedPlanHashes = new WeakMap<SandboxExecutionPlan, string>();

function deepFreezePlan(plan: SandboxExecutionPlan): SandboxExecutionPlan {
  if (plan.request) {
    Object.freeze(plan.request.commands);
    Object.freeze(plan.request.inputPaths);
    Object.freeze(plan.request);
  }
  for (const file of plan.files) Object.freeze(file);
  Object.freeze(plan.files);
  Object.freeze(plan.errors);
  return Object.freeze(plan);
}

/** Returns an unchanged, module-issued plan; plan objects are deeply frozen at creation. */
export function getVerifiedSandboxExecutionPlan(plan: SandboxExecutionPlan): SandboxExecutionPlan | null {
  const issuedHash = issuedPlanHashes.get(plan);
  if (!issuedHash || issuedHash !== plan.planHash || !plan.valid || !plan.approved ||
      plan.status !== "approved-plan-only" || plan.executionEnabled !== false) return null;
  return plan;
}

/**
 * Builds a deterministic, content-bound plan for human review.
 * This module never creates a Render Sandbox, uploads files, or runs commands.
 */
export function buildSandboxExecutionPlan(
  input: Partial<SandboxExecutionPlanInput>,
): SandboxExecutionPlan {
  const files = Array.isArray(input.files) ? input.files : [];
  const errors: string[] = [];

  if (!files.length) errors.push("At least one explicit source file is required.");
  if (files.some((file) => !file || typeof file.path !== "string" || typeof file.content !== "string")) {
    errors.push("Every sandbox input must contain a string path and string content.");
  }

  const safeFiles = files.filter(
    (file): file is SandboxInputFile =>
      !!file && typeof file.path === "string" && typeof file.content === "string",
  );

  for (const file of safeFiles) {
    if (!file.content.trim()) errors.push(`Sandbox input file is empty: ${file.path.slice(0, 160)}`);
    if (file.content.length > MAX_FILE_CHARACTERS) {
      errors.push(`Sandbox input file exceeds ${MAX_FILE_CHARACTERS} characters: ${file.path.slice(0, 160)}`);
    }
  }

  const totalCharacters = safeFiles.reduce((total, file) => total + file.content.length, 0);
  if (totalCharacters > MAX_TOTAL_CHARACTERS) {
    errors.push(`Sandbox input exceeds the ${MAX_TOTAL_CHARACTERS}-character aggregate limit.`);
  }

  const sourceIdentity = input.sourceIdentity;
  const snapshotManifestSha256 = input.snapshotManifestSha256;
  if (snapshotManifestSha256 !== undefined && !/^[a-f0-9]{64}$/i.test(snapshotManifestSha256)) {
    errors.push("Sandbox snapshot manifest hash must be a SHA-256 digest.");
  }
  const dependencyPlanHash = input.dependencyPlanHash;
  if (dependencyPlanHash !== undefined && !/^[a-f0-9]{64}$/i.test(dependencyPlanHash)) {
    errors.push("Sandbox dependency plan hash must be a SHA-256 digest.");
  }

  if (sourceIdentity !== undefined && (
    !sourceIdentity || typeof sourceIdentity.repository !== "string" || !sourceIdentity.repository.trim() ||
    typeof sourceIdentity.ref !== "string" || !sourceIdentity.ref.trim() ||
    sourceIdentity.repository.length > 200 || sourceIdentity.ref.length > 120
  )) errors.push("Sandbox source identity must include a valid repository and pinned ref.");

  const requestResult = validateSandboxJobRequest({
    commands: input.commands,
    inputPaths: safeFiles.map((file) => file.path),
    timeoutSeconds: input.timeoutSeconds,
    networkPolicy: input.networkPolicy,
  });

  errors.push(...requestResult.errors);
  if (new Set(safeFiles.map((file) => file.path)).size !== safeFiles.length) {
    errors.push("Duplicate sandbox input file paths are not allowed.");
  }

  if (errors.length) {
    const invalidPlan: SandboxExecutionPlan = {
      valid: false,
      approved: false,
      executionEnabled: false,
      status: "invalid",
      planHash: null,
      snapshotManifestSha256: null,
      dependencyPlanHash: null,
      errors: [...new Set(errors)],
      request: null,
      files: [],
    };
    deepFreezePlan(invalidPlan);
    return invalidPlan;
  }

  // The hash binds approval to exact commands, limits, paths, and source contents.
  const canonicalPlan = JSON.stringify({
    commands: requestResult.request.commands,
    timeoutSeconds: requestResult.request.timeoutSeconds,
    networkPolicy: requestResult.request.networkPolicy,
    sourceIdentity: sourceIdentity ? { repository: sourceIdentity.repository, ref: sourceIdentity.ref } : null,
    snapshotManifestSha256: snapshotManifestSha256 ?? null,
    dependencyPlanHash: dependencyPlanHash ?? null,
    files: safeFiles.map((file) => ({ path: file.path, content: file.content })),
  });
  const planHash = createHash("sha256").update(canonicalPlan).digest("hex");
  const approved = typeof input.approvedPlanHash === "string" &&
    input.approvedPlanHash.length === 64 &&
    input.approvedPlanHash === planHash;

  const result: SandboxExecutionPlan = {
    valid: true,
    approved,
    executionEnabled: false,
    status: approved ? "approved-plan-only" : "review-required",
    planHash,
    snapshotManifestSha256: snapshotManifestSha256 ?? null,
    dependencyPlanHash: dependencyPlanHash ?? null,
    errors: [],
    request: requestResult.request,
    files: safeFiles.map((file) => ({ path: file.path, content: file.content })),
  };
  issuedPlanHashes.set(result, planHash);
  return deepFreezePlan(result);
}
