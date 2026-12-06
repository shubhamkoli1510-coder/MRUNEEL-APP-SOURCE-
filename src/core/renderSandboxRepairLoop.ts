import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { createRenderSandboxClient, createRenderSandboxDriver, getRenderSandboxReadiness, type RenderSandboxEnvironment } from "./renderSandboxAdapter";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";
import { runSandboxRepairLoop, type SandboxRepairLoopResult } from "./sandboxRepairLoop";

export interface RenderSandboxRepairLoopInput {
  task: string;
  initialProposal: CodingLabProposalReview;
  sourceFiles: CodingLabSourceFile[];
  workspaceFiles?: CodingLabSourceFile[];
  commands: string[];
  requestApproval?: Parameters<typeof runSandboxRepairLoop>[0]["requestApproval"];
  autoApproveSafePlans?: boolean;
  proposeRepair: Parameters<typeof runSandboxRepairLoop>[0]["proposeRepair"];
  maxRepairRounds?: number;
  timeoutSeconds?: number;
}
export type RenderSandboxRepairLoopFailure = "driver-initialization-failed";
export interface RenderSandboxRepairLoopResult {
  status: "blocked" | SandboxRepairLoopResult["status"];
  readiness: ReturnType<typeof getRenderSandboxReadiness>;
  loop: SandboxRepairLoopResult | null;
  failure: RenderSandboxRepairLoopFailure | null;
  liveApplyEnabled: false;
}

/** Server-side composition. Fails closed when credentials or driver initialization are unavailable.
 * Client/driver construction performs no API request. The loop invokes driver operations only
 * after its explicit per-plan approval callback returns true. */
export async function runRenderSandboxRepairLoop(
  input: RenderSandboxRepairLoopInput,
  env: RenderSandboxEnvironment = process.env,
  driverFactory?: (env: RenderSandboxEnvironment) => SandboxLifecycleDriver,
): Promise<RenderSandboxRepairLoopResult> {
  const readiness = getRenderSandboxReadiness(env);
  if (!readiness.configured) {
    return { status: "blocked", readiness, loop: null, failure: null, liveApplyEnabled: false };
  }

  let driver: SandboxLifecycleDriver;
  try {
    driver = driverFactory ? driverFactory(env) : createRenderSandboxDriver(createRenderSandboxClient(env), env);
  } catch {
    // Do not expose adapter exceptions, which may contain configuration details.
    // No driver operation has started at this point.
    return { status: "blocked", readiness, loop: null, failure: "driver-initialization-failed", liveApplyEnabled: false };
  }

  const loop = await runSandboxRepairLoop({ ...input, driver });
  return { status: loop.status, readiness, loop, failure: null, liveApplyEnabled: false };
}
