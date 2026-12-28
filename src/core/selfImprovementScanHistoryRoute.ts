import type { Request, Response } from "express";
import type { SelfImprovementScanHistoryStore } from "./supabaseSelfImprovementScanHistoryStore";

export interface SelfImprovementScanHistoryRouteConfig {
  projectUrl: string;
  publishableKey: string;
}

export function createSelfImprovementScanHistoryHandler(
  config: SelfImprovementScanHistoryRouteConfig,
  createStore: (input: { projectUrl: string; publishableKey: string; accessToken: string }) => SelfImprovementScanHistoryStore,
) {
  return async (req: Request, res: Response): Promise<void> => {
    const userId = res.locals.jarvisAuthUserId;
    const bearer = /^Bearer (\S+)$/i.exec(req.header("authorization") ?? "");
    if (typeof userId !== "string" || !bearer || bearer[1].length > 8192) {
      res.status(401).json({ available: false, reason: "Verified account context is required.", history: [] });
      return;
    }
    const rawLimit = req.query.limit;
    const limit = rawLimit === undefined ? 20 : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      res.status(400).json({ available: false, reason: "History limit must be between 1 and 50.", history: [] });
      return;
    }
    try {
      const store = createStore({
        projectUrl: config.projectUrl,
        publishableKey: config.publishableKey,
        accessToken: bearer[1],
      });
      if (!store.list) throw new Error("Scan history reader is unavailable.");
      const history = await store.list(limit);
      // RLS is the primary owner boundary; this check is a second defensive filter.
      res.json({
        available: true,
        history: history.filter(item => item.userId === userId).map(item => ({
          id: item.id,
          sourceCommitSha: item.sourceCommitSha,
          status: item.status,
          findingsScanned: item.findingsScanned,
          proposalCount: item.proposalCount,
          startedAt: item.startedAt,
          completedAt: item.completedAt,
        })),
      });
    } catch {
      res.status(503).json({ available: false, reason: "JARVIS scan history is temporarily unavailable.", history: [] });
    }
  };
}
