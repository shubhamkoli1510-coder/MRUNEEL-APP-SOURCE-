import type { Request, Response } from "express";
import {
  createSelfImprovementApproval,
  consumeSelfImprovementApproval,
  type SelfImprovementApprovalStore,
} from "./selfImprovementApprovalChallenge";
import {
  createSupabaseSelfImprovementApprovalStore,
} from "./supabaseSelfImprovementApprovalStore";

export interface SelfImprovementApprovalRouteDependencies {
  createStore?: (input: { projectUrl: string; publishableKey: string; accessToken: string }) => SelfImprovementApprovalStore;
  now?: () => number;
}

/** Auth middleware must run first; identity is taken only from verified res.locals. */
export function createSelfImprovementApprovalHandlers(
  config: { projectUrl: string; publishableKey: string; configured: boolean },
  dependencies: SelfImprovementApprovalRouteDependencies = {},
) {
  const createStore = dependencies.createStore ?? createSupabaseSelfImprovementApprovalStore;
  const now = dependencies.now ?? Date.now;

  function context(req: Request, res: Response) {
    const userId = res.locals.jarvisAuthUserId;
    const match = /^Bearer ([^\\s]+)$/i.exec(req.header("authorization") ?? "");
    if (!config.configured || typeof userId !== "string" || !match || match[1].length > 8192) {
      return null;
    }
    try {
      return {
        userId,
        store: createStore({
          projectUrl: config.projectUrl,
          publishableKey: config.publishableKey,
          accessToken: match[1],
        }),
      };
    } catch {
      return null;
    }
  }

  async function create(req: Request, res: Response): Promise<void> {
    const auth = context(req, res);
    if (!auth) {
      res.status(503).json({ error: "Verified JARVIS approval storage is unavailable.", executionEnabled: false });
      return;
    }
    const body = req.body ?? {};
    // Sandbox billing is not connected. Only zero-cost approval challenges are permitted.
    if (body.spendConsentMinorUnits !== 0) {
      res.status(400).json({ error: "Paid sandbox execution is not enabled; spend consent must be zero.", executionEnabled: false });
      return;
    }
    try {
      const challenge = await createSelfImprovementApproval({
        userId: auth.userId,
        phase: body.phase,
        sourceCommitSha: body.sourceCommitSha,
        dependencyPlanHash: body.dependencyPlanHash,
        executionPlanHash: body.executionPlanHash,
        spendConsentMinorUnits: 0,
        ttlSeconds: body.ttlSeconds,
      }, auth.store, now());
      res.status(201).json({
        id: challenge.id,
        token: challenge.token,
        expiresAt: challenge.expiresAt,
        phase: body.phase,
        sourceCommitSha: body.sourceCommitSha.toLowerCase(),
        dependencyPlanHash: body.dependencyPlanHash.toLowerCase(),
        executionPlanHash: body.executionPlanHash.toLowerCase(),
        spendConsentMinorUnits: 0,
        executionEnabled: false,
        sandboxCreated: false,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "Approval challenge could not be created.",
        executionEnabled: false,
      });
    }
  }

  async function consume(req: Request, res: Response): Promise<void> {
    const auth = context(req, res);
    if (!auth) {
      res.status(503).json({ error: "Verified JARVIS approval storage is unavailable.", executionEnabled: false });
      return;
    }
    const body = req.body ?? {};
    try {
      const record = await consumeSelfImprovementApproval({
        id: body.id,
        userId: auth.userId,
        token: body.token,
      }, auth.store, now());
      // A mismatch burns the one-time token and can never authorize execution.
      if (record.phase !== body.phase ||
          record.sourceCommitSha !== String(body.sourceCommitSha ?? "").toLowerCase() ||
          record.dependencyPlanHash !== String(body.dependencyPlanHash ?? "").toLowerCase() ||
          record.executionPlanHash !== String(body.executionPlanHash ?? "").toLowerCase()) {
        res.status(409).json({ error: "Approval challenge does not match this exact source and plan.", executionEnabled: false });
        return;
      }
      res.json({
        approved: true,
        phase: record.phase,
        sourceCommitSha: record.sourceCommitSha,
        dependencyPlanHash: record.dependencyPlanHash,
        executionPlanHash: record.executionPlanHash,
        spendConsentMinorUnits: record.spendConsentMinorUnits,
        consumedAt: record.consumedAt,
        executionEnabled: false,
        sandboxCreated: false,
        message: "Approval verified and consumed. This endpoint does not create or execute a sandbox.",
      });
    } catch (error) {
      res.status(401).json({
        error: error instanceof Error ? error.message : "Approval challenge could not be consumed.",
        executionEnabled: false,
      });
    }
  }

  return { create, consume };
}
