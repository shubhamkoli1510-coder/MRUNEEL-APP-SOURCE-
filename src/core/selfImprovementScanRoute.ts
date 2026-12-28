import type { Request, Response } from "express";
import { SelfImprovementEngine } from "./selfImprovementEngine";
import { createGeminiSelfImprovementAdapters } from "./geminiSelfImprovementAdapters";
import { resolveImmutableGitRef } from "./resolveImmutableGitRef";

const REPOSITORY = "shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-";
const SOURCE_BRANCH = "feature/jarvis-self-improvement-autonomous-v1";

export interface SelfImprovementScanRouteConfig {
  githubToken: string;
  generateText(prompt: string): Promise<string>;
}

export interface SelfImprovementScanRouteDependencies {
  resolveRef?: typeof resolveImmutableGitRef;
  createAdapters?: typeof createGeminiSelfImprovementAdapters;
}

let scanInProgress = false;

/** Authenticated, read-only scan. It creates proposals only; it never executes or applies them. */
export function createSelfImprovementScanHandler(
  config: SelfImprovementScanRouteConfig,
  dependencies: SelfImprovementScanRouteDependencies = {},
) {
  const resolveRef = dependencies.resolveRef ?? resolveImmutableGitRef;
  const createAdapters = dependencies.createAdapters ?? createGeminiSelfImprovementAdapters;

  return async (_req: Request, res: Response): Promise<void> => {
    if (!config.githubToken?.trim()) {
      res.status(503).json({ available: false, reason: "GitHub source access is not configured.", executionEnabled: false });
      return;
    }
    if (scanInProgress) {
      res.status(409).json({ available: false, reason: "A JARVIS self-improvement scan is already running.", executionEnabled: false });
      return;
    }
    scanInProgress = true;
    try {
      const sourceRef = await resolveRef(REPOSITORY, SOURCE_BRANCH);
      const adapters = createAdapters({
        repository: REPOSITORY,
        sourceRef,
        githubToken: config.githubToken,
        generateText: config.generateText,
      });
      const report = await new SelfImprovementEngine(
        adapters.diagnostics,
        adapters.sources,
        adapters.proposer,
        adapters.validator,
      ).run();

      res.json({
        available: true,
        assistant: "JARVIS",
        source: { repository: REPOSITORY, branch: SOURCE_BRANCH, commitSha: sourceRef },
        report: {
          status: report.status,
          findingsScanned: report.findingsScanned,
          proposals: report.proposals.map(item => ({
            finding: item.finding,
            status: item.status,
            summary: item.proposal?.summary ?? null,
            filesToChange: item.proposal?.filesToChange ?? [],
            risks: item.proposal?.risks ?? [],
            testsToRun: item.proposal?.testsToRun ?? [],
            unifiedDiff: item.proposal?.unifiedDiff ?? null,
            sourceRef: item.sourceRef ?? sourceRef,
            errors: item.errors,
          })),
        },
        readOnly: true,
        executionEnabled: false,
        filesModified: false,
        commitsCreated: false,
        sandboxCreated: false,
        message: "JARVIS prepared reviewable proposals only. No code was changed and no sandbox was created.",
      });
    } catch (error) {
      res.status(502).json({
        available: false,
        reason: error instanceof Error ? error.message : "Self-improvement scan failed.",
        executionEnabled: false,
        filesModified: false,
        sandboxCreated: false,
      });
    } finally {
      scanInProgress = false;
    }
  };
}
