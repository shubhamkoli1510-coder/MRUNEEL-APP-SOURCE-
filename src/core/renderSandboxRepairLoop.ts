import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { createRenderSandboxClient, createRenderSandboxDriver, getRenderSandboxReadiness, type RenderSandboxEnvironment } from "./renderSandboxAdapter";
import type { SandboxLifecycleDriver } from "./sandboxLifecycleExecutor";
import { runSandboxRepairLoop, type SandboxRepairLoopResult } from "./sandboxRepairLoop";

export interface RenderSandboxRepairLoopInput {
  task: string;
  initialProposal: CodingLabProposalReview;
  sourceFiles: CodingLabSourceFile[];
  commands: string[];
  requestApproval: Parameters<typeof runSandboxRepairLoop>[0]["requestApproval"];
  proposeRepair: Parameters<typeof runSandboxRepairLoop>[0]["proposeRepair"];
  maxRepairRounds?: number;
  timeoutSeconds?: number;
}
export interface RenderSandboxRepairLoopResult {
  status: "blocked" | SandboxRepairLoopResult["status"];
  readiness: ReturnType<typeof getRenderSandboxReadiness>;
  loop: SandboxRepairLoopResult | null;
  liveApplyEnabled: false;
}

/** Server-side composition. Fails closed when Render credentials are missing.
 * Constructing the SDK client is not a network operation; the loop calls the driver
 * only after a per-plan approval callback returns true. */
export async function runRenderSandboxRepairLoop(
  input: RenderSandboxRepairLoopInput,
  env: RenderSandboxEnvironment = process.env,
  driverFactory?: (env: RenderSandboxEnvironment) => SandboxLifecycleDriver,
): Promise<RenderSandboxRepairLoopResult> {
  const readiness = getRenderSandboxReadiness(env);
  if (!readiness.configured) return { status: "blocked", readiness, loop: null, liveApplyEnabled: false };
  const driver = driverFactory ? driverFactory(env) : createRenderSandboxDriver(createRenderSandboxClient(env));
  const loop = await runSandboxRepairLoop({ ...input, driver });
  return { status: loop.status, readiness, loop, liveApplyEnabled: false };
}
