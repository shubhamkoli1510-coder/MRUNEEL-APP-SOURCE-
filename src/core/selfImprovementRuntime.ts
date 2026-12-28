import {
  SelfImprovementEngine,
  type SelfImprovementDiagnostics,
  type SelfImprovementProposer,
  type SelfImprovementSourceReader,
  type SelfImprovementValidator,
  type SelfImprovementReport,
} from "./selfImprovementEngine";

export interface SelfImprovementAdapters {
  diagnostics: SelfImprovementDiagnostics;
  sources: SelfImprovementSourceReader;
  proposer: SelfImprovementProposer;
  validator: SelfImprovementValidator;
}

export type SelfImprovementRunResult =
  | { available: true; report: SelfImprovementReport }
  | { available: false; reason: string };

let adapters: SelfImprovementAdapters | null = null;

/**
 * Runtime composition point for the self-improvement engine.
 * The app remains fail-closed until all four trusted adapters are supplied.
 * This module never applies a proposal or changes repository files.
 */
export function configureSelfImprovement(adaptersToUse: SelfImprovementAdapters): () => void {
  if (!adaptersToUse?.diagnostics || !adaptersToUse?.sources ||
      !adaptersToUse?.proposer || !adaptersToUse?.validator) {
    throw new Error("All self-improvement adapters are required.");
  }
  adapters = adaptersToUse;
  return () => {
    if (adapters === adaptersToUse) adapters = null;
  };
}

export async function runSelfImprovement(): Promise<SelfImprovementRunResult> {
  const current = adapters;
  if (!current) {
    return {
      available: false,
      reason: "Self-improvement adapters are not configured. No source files were read and no AI proposal or sandbox test was started.",
    };
  }
  const engine = new SelfImprovementEngine(
    current.diagnostics,
    current.sources,
    current.proposer,
    current.validator,
  );
  return { available: true, report: await engine.run() };
}

/** Test isolation only; production callers should use configureSelfImprovement's disposer. */
export function resetSelfImprovementForTests(): void {
  adapters = null;
}
