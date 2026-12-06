import type { CodingLabSourceFile } from "./codingLabApproval";
import type { ImprovementEvidence } from "./selfImprovementEngine";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";
import { createAutonomousProposalProvider, type ProposalTextGenerator } from "./autonomousProposalProvider";
import { runAutonomousImprovementProposal } from "./autonomousImprovementProposalRunner";
import { runSandboxRepairLoop, type SandboxRepairLoopResult } from "./sandboxRepairLoop";

export interface AutonomousCodingCycleInput {
  evidence: ImprovementEvidence[];
  sourceFiles: CodingLabSourceFile[];
  /** Non-secret manifests/config; dependencies must already exist in the sandbox image. */
  workspaceFiles?: CodingLabSourceFile[];
  generateText: ProposalTextGenerator;
  driver: SandboxLifecycleDriver;
  generatedAt?: string;
  maxRepairRounds?: number;
  timeoutSeconds?: number;
}

export interface AutonomousCodingCycleResult {
  status: "no-candidate" | "proposal-failed" | "sandbox-not-run" | SandboxRepairLoopResult["status"];
  proposalStatus: "no-candidate" | "blocked" | "failed" | "proposal-ready";
  proposalReason: string;
  proposalAttempts: number;
  proposalValidationErrors: string[];
  sandbox: SandboxRepairLoopResult | null;
  sourceFilesChanged: false;
  liveApplyEnabled: false;
  repositoryMutated: false;
  deploymentPerformed: false;
}

/**
 * Composes evidence selection, AI proposal generation, structural diff validation,
 * and the bounded deny-network sandbox repair loop. The caller supplies the
 * generator and driver; this module does not send source remotely, create a
 * sandbox, write repository files, deploy, or apply a live update by itself.
 */
export async function runAutonomousCodingCycle(
  input: AutonomousCodingCycleInput,
): Promise<AutonomousCodingCycleResult> {
  const provider = createAutonomousProposalProvider(input.generateText);
  const proposalRun = await runAutonomousImprovementProposal({
    evidence: input.evidence,
    files: input.sourceFiles,
    provider,
    generatedAt: input.generatedAt,
  });

  const base = {
    proposalStatus: proposalRun.status,
    proposalReason: proposalRun.reason,
    proposalAttempts: proposalRun.attempts,
    proposalValidationErrors: [...(proposalRun.validation?.errors ?? [])],
    sourceFilesChanged: false as const,
    liveApplyEnabled: false as const,
    repositoryMutated: false as const,
    deploymentPerformed: false as const,
  };

  if (proposalRun.status === "no-candidate") {
    return { ...base, status: "no-candidate", sandbox: null };
  }
  if (proposalRun.status !== "proposal-ready" || !proposalRun.proposal || !proposalRun.selectedTask) {
    return { ...base, status: "proposal-failed", sandbox: null };
  }

  const commands = proposalRun.proposal.testsToRun ?? [];
  const packageManifest = input.workspaceFiles?.find(file => file.path === "package.json");
  let manifestScripts: Record<string, unknown> = {};
  if (packageManifest) {
    try {
      const parsed = JSON.parse(packageManifest.content) as { scripts?: unknown };
      if (parsed.scripts && typeof parsed.scripts === "object" && !Array.isArray(parsed.scripts)) {
        manifestScripts = parsed.scripts as Record<string, unknown>;
      }
    } catch {
      manifestScripts = {};
    }
  }
  const missingScripts = commands.filter(command => {
    const match = /^npm run ([a-z0-9:-]+)$/.exec(command);
    return !match || typeof manifestScripts[match[1]] !== "string" || !(manifestScripts[match[1]] as string).trim();
  });
  if (!packageManifest || missingScripts.length > 0) {
    return { ...base, status: "sandbox-not-run", sandbox: null,
      proposalReason: !packageManifest
        ? "Sandbox was not started: an explicit package.json workspace manifest is required."
        : "Sandbox was not started: package.json does not define the proposed command(s): " + missingScripts.join(", ") };
  }
  if (commands.length === 0) {
    return { ...base, status: "sandbox-not-run", sandbox: null,
      proposalReason: "Proposal has no test commands; sandbox execution was refused." };
  }

  let repairAttempt = 1;
  const sandbox = await runSandboxRepairLoop({
    task: proposalRun.selectedTask,
    initialProposal: proposalRun.proposal,
    sourceFiles: input.sourceFiles,
    workspaceFiles: input.workspaceFiles,
    commands,
    driver: input.driver,
    autoApproveSafePlans: true,
    maxRepairRounds: input.maxRepairRounds,
    timeoutSeconds: input.timeoutSeconds,
    proposeRepair: async ({ failureContext }) => {
      repairAttempt = Math.min(3, repairAttempt + 1);
      try {
        return await provider({
          task: proposalRun.selectedTask!,
          files: input.sourceFiles.map(file => ({ ...file })),
          attempt: repairAttempt,
          previousErrors: [failureContext.slice(0, 1000)],
        });
      } catch {
        return null;
      }
    },
  });

  return { ...base, status: sandbox.status, sandbox };
}
