import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";
import { isSafeAutonomousCodingTask } from "./autonomousCodingLoop";
import { validateCodingAgentProposal } from "./codingAgentPolicy";
import { runSandboxRepairLoop, type SandboxRepairLoopResult } from "./sandboxRepairLoop";

export interface StandingSelfModificationInput {
  authorizationMode: "standing-safe-self-modification";
  task: string;
  initialProposal: CodingLabProposalReview;
  sourceFiles: CodingLabSourceFile[];
  commands: string[];
  driver: SandboxLifecycleDriver;
  proposeRepair: (input: { task: string; failureContext: string; round: number; previousProposal: CodingLabProposalReview }) => Promise<CodingLabProposalReview | null>;
  maxRepairRounds?: number;
  timeoutSeconds?: number;
}

export interface StandingSelfModificationResult {
  status: "blocked" | SandboxRepairLoopResult["status"];
  reason: string | null;
  sandbox: SandboxRepairLoopResult | null;
  liveApplyEnabled: false;
}

const MAX_SOURCE_FILES = 5;
const MAX_FILE_CHARS = 20_000;
const MAX_TOTAL_CHARS = 50_000;

function safeCorePath(path: string): boolean {
  const normalized = path.trim().replace(/\\\\/g, "/");
  return normalized.startsWith("src/core/") &&
    !normalized.split("/").some((part) => !part || part === "." || part === "..") &&
    !/(^|\\/)(security|auth|permissions?|devicebridge|offlineengine|speechservice|memorymanager|lockscreen)(\\.|$)/i.test(normalized) &&
    !/(^|\\/)\\.env(?:$|[./])/i.test(normalized);
}

function validateCoreSnapshot(task: string, files: CodingLabSourceFile[]): string | null {
  if (!isSafeAutonomousCodingTask(task)) return "Task is outside the standing autonomous-coding scope.";
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_SOURCE_FILES) return "Source snapshot must contain 1–5 files.";
  let total = 0;
  const seen = new Set<string>();
  for (const file of files) {
    if (!file || typeof file.path !== "string" || !safeCorePath(file.path)) return "Only safe src/core source paths are eligible.";
    if (seen.has(file.path)) return "Duplicate source paths are not allowed.";
    seen.add(file.path);
    if (typeof file.content !== "string" || !file.content.trim() || file.content.length > MAX_FILE_CHARS) return "Source file is empty or exceeds the per-file limit.";
    total += file.content.length;
  }
  if (total > MAX_TOTAL_CHARS) return "Source snapshot exceeds the aggregate size limit.";
  return null;
}

/**
 * Runs a bounded, standing-authorized self-modification cycle in an isolated
 * deny-network sandbox. Authorization is limited to src/core; no Git writes,
 * source replacement, merge, deployment, or release occurs here.
 */
export async function runStandingSelfModification(
  input: StandingSelfModificationInput,
): Promise<StandingSelfModificationResult> {
  if (input.authorizationMode !== "standing-safe-self-modification") {
    return { status: "blocked", reason: "Standing authorization mode is required.", sandbox: null, liveApplyEnabled: false };
  }
  const snapshotError = validateCoreSnapshot(input.task, input.sourceFiles);
  if (snapshotError) return { status: "blocked", reason: snapshotError, sandbox: null, liveApplyEnabled: false };

  const initialChangedPaths = input.initialProposal.filesToChange ?? [];
  const initialPolicy = validateCodingAgentProposal({
    task: input.task,
    authorizationMode: input.authorizationMode,
    files: initialChangedPaths.map((path) => ({ path, content: "validated by exact source snapshot and unified diff" })),
  });
  if (!initialPolicy.allowed) {
    return { status: "blocked", reason: initialPolicy.errors.join(" "), sandbox: null, liveApplyEnabled: false };
  }
  if (initialChangedPaths.some((path) => !safeCorePath(path))) {
    return { status: "blocked", reason: "Initial proposal changes a path outside src/core.", sandbox: null, liveApplyEnabled: false };
  }

  const result = await runSandboxRepairLoop({
    task: input.task,
    initialProposal: input.initialProposal,
    sourceFiles: input.sourceFiles,
    commands: input.commands,
    driver: input.driver,
    maxRepairRounds: Math.min(2, Math.max(0, input.maxRepairRounds ?? 2)),
    timeoutSeconds: input.timeoutSeconds,
    // The standing authorization covers only the exact bounded sandbox plan.
    // Each generated repair is rechecked before the loop can accept it.
    requestApproval: async (request) => request.planHash.length === 64 &&
      request.changedPaths.length > 0 && request.changedPaths.every(safeCorePath),
    proposeRepair: async (repairInput) => {
      const candidate = await input.proposeRepair(repairInput);
      if (!candidate) return null;
      const paths = candidate.filesToChange ?? [];
      if (!paths.length || paths.some((path) => !safeCorePath(path))) return null;
      const policy = validateCodingAgentProposal({
        task: input.task,
        authorizationMode: input.authorizationMode,
        files: paths.map((path) => ({ path, content: "validated by exact source snapshot and unified diff" })),
      });
      return policy.allowed ? candidate : null;
    },
  });

  return { status: result.status, reason: null, sandbox: result, liveApplyEnabled: false };
}
