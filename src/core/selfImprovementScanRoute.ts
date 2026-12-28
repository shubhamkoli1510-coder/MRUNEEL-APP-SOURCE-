import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import type { SelfImprovementScanHistoryStore } from "./supabaseSelfImprovementScanHistoryStore";
import { SelfImprovementEngine } from "./selfImprovementEngine";
import { createGeminiSelfImprovementAdapters } from "./geminiSelfImprovementAdapters";
import { resolveImmutableGitRef } from "./resolveImmutableGitRef";

const REPOSITORY = "shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-";
const SOURCE_BRANCH = "feature/jarvis-self-improvement-autonomous-v1";

export interface SelfImprovementScanRouteConfig {
  githubToken: string;
  generateText(prompt: string): Promise<string>;
  projectUrl?: string;
  publishableKey?: string;
}

export interface SelfImprovementScanRouteDependencies {
  resolveRef?: typeof resolveImmutableGitRef;
  createAdapters?: typeof createGeminiSelfImprovementAdapters;
  createHistoryStore?: (input: { projectUrl: string; publishableKey: string; accessToken: string }) => SelfImprovementScanHistoryStore;
  now?: () => number;
}

let scanInProgress = false;

/** Authenticated, read-only scan. It creates proposals only; it never executes or applies them. */
export function createSelfImprovementScanHandler(
  config: SelfImprovementScanRouteConfig,
  dependencies: SelfImprovementScanRouteDependencies = {},
) {
  const resolveRef = dependencies.resolveRef ?? resolveImmutableGitRef;
  const createAdapters = dependencies.createAdapters ?? createGeminiSelfImprovementAdapters;
  const now = dependencies.now ?? Date.now;

  return async (_req: Request, res: Response): Promise<void> => {
    if (!config.githubToken?.trim()) {
      res.status(503).json({ available: false, reason: "GitHub source access is not configured.", executionEnabled: false });
      return;
    }
    const verifiedUserId = res.locals.jarvisAuthUserId;
    const bearer = /^Bearer (\\S+)$/i.exec(_req.header("authorization") ?? "");
    if (typeof verifiedUserId !== "string" || !bearer || bearer[1].length > 8192) {
      res.status(401).json({ available: false, reason: "Verified account context is required.", executionEnabled: false });
      return;
    }
    if (scanInProgress) {
      res.status(409).json({ available: false, reason: "A JARVIS self-improvement scan is already running.", executionEnabled: false });
      return;
    }
    let historyStore: SelfImprovementScanHistoryStore | undefined;
    const startedAt = now();
    if (dependencies.createHistoryStore) {
      const userId = res.locals.jarvisAuthUserId;
            const bearer = /^Bearer (\S+)$/i.exec(_req.header("authorization") ?? "");
      if (typeof userId !== "string" || !bearer || bearer[1].length > 8192) {
        res.status(401).json({ available: false, reason: "Verified account context is required for durable scan history.", executionEnabled: false });
        return;
      }
      try {
        historyStore = dependencies.createHistoryStore({
          projectUrl: config.projectUrl || "",
          publishableKey: config.publishableKey || "",
          accessToken: bearer[1],
        });
      } catch {
        res.status(503).json({ available: false, reason: "Durable scan history is not configured.", executionEnabled: false });
        return;
      }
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

      if (historyStore) {
        try {
          await historyStore.create({
            id: randomUUID(),
            userId: String(res.locals.jarvisAuthUserId),
            sourceCommitSha: sourceRef,
            status: report.status,
            findingsScanned: report.findingsScanned,
            proposalCount: report.proposals.length,
            startedAt,
            completedAt: now(),
          });
        } catch {
          res.status(503).json({ available: false, reason: "Scan finished, but durable history could not be saved; result withheld to avoid claiming an audited run.", executionEnabled: false, filesModified: false, sandboxCreated: false });
          return;
        }
      }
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
        historyPersisted: Boolean(historyStore),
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
