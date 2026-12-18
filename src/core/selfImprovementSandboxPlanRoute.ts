import type { NextFunction, Request, Response } from "express";
import { fetchImmutableGitSnapshot } from "./immutableGitSnapshot";
import { validateCodingProjectSnapshot } from "./codingProjectSnapshotPolicy";
import { buildSelfImprovementSandboxPlan } from "./selfImprovementSandboxPlan";
import { validateSelfImprovementSandboxProposal } from "./selfImprovementSandboxRequestPolicy";

const REPOSITORY = "shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-";

export interface SelfImprovementSandboxPlanRouteDependencies {
  fetchSnapshot?: typeof fetchImmutableGitSnapshot;
  validateProposal?: typeof validateSelfImprovementSandboxProposal;
  validateProjectSnapshot?: typeof validateCodingProjectSnapshot;
  buildPlan?: typeof buildSelfImprovementSandboxPlan;
}

/** Express handler factory: external boundaries are injectable for route-level tests. */
export function createSelfImprovementSandboxPlanHandler(
  dependencies: SelfImprovementSandboxPlanRouteDependencies,
) {
  const fetchSnapshot = dependencies.fetchSnapshot ?? fetchImmutableGitSnapshot;
  const validateProposal = dependencies.validateProposal ?? validateSelfImprovementSandboxProposal;
  const validateProjectSnapshot = dependencies.validateProjectSnapshot ?? validateCodingProjectSnapshot;
  const buildPlan = dependencies.buildPlan ?? buildSelfImprovementSandboxPlan;

  return async (req: Request, res: Response, _next?: NextFunction): Promise<void> => {
    const sourceRef = req.body?.sourceRef;
    if (typeof sourceRef !== "string" || !/^[a-f0-9]{40}$/i.test(sourceRef)) {
      res.status(400).json({ error: "The exact immutable source commit SHA from proposal generation is required.", readOnly: true, executionEnabled: false });
      return;
    }
    const proposal = req.body?.proposal;
    if (!validateProposal(proposal)) {
      res.status(400).json({ error: "A valid proposal with 1–5 unique allowlisted src/ files is required.", executionEnabled: false });
      return;
    }
    try {
      const paths = proposal.filesToChange;
      const snapshot = await fetchSnapshot(REPOSITORY, sourceRef, [
        ...paths.map(path => ({ path, maxCharacters: 20000 })),
        { path: "package.json", maxCharacters: 200000 },
        { path: "package-lock.json", maxCharacters: 200000 },
      ]);
      if (typeof snapshot.ref !== "string" || !/^[a-f0-9]{40}$/i.test(snapshot.ref) ||
          snapshot.ref.toLowerCase() !== sourceRef.toLowerCase() || !Array.isArray(snapshot.files) ||
          snapshot.files.length !== paths.length + 2) {
        res.status(502).json({ error: "Source provider returned a different commit than the proposal snapshot.", readOnly: true, executionEnabled: false });
        return;
      }
      const sourceFiles = snapshot.files.slice(0, paths.length);
      if (sourceFiles.some((file, index) => !file || file.path !== paths[index] ||
          typeof file.content !== "string" || !file.content.trim())) {
        res.status(502).json({ error: "Source provider returned unexpected or incomplete source files.", readOnly: true, executionEnabled: false });
        return;
      }
      if (sourceFiles.reduce((sum, file) => sum + file.content.length, 0) > 50000) {
        res.status(413).json({ error: "Source snapshot exceeds the 50,000-character review limit.", executionEnabled: false });
        return;
      }
      const projectFiles = snapshot.files.slice(paths.length);
      const projectCheck = validateProjectSnapshot(["package.json", "package-lock.json"], projectFiles);
      if (!projectCheck.valid) {
        res.status(413).json({ error: projectCheck.errors.join(" "), executionEnabled: false });
        return;
      }
      const built = buildPlan({
        proposal, sourceFiles, projectFiles,
        commands: ["npm run test", "npm run lint", "npm run build"],
        timeoutSeconds: 600, repository: REPOSITORY, sourceRef: snapshot.ref,
      });
      if (!built.plan.valid || !built.plan.planHash || !built.plan.request) {
        res.status(400).json({ error: built.plan.errors.join(" "), executionEnabled: false, readOnly: true });
        return;
      }
      res.json({
        valid: true, approved: false, status: "review-required",
        planHash: built.plan.planHash,
        commands: built.plan.request.commands,
        timeoutSeconds: built.plan.request.timeoutSeconds,
        networkPolicy: built.plan.request.networkPolicy,
        inputPaths: built.plan.request.inputPaths,
        sourceRef: snapshot.ref, repo: REPOSITORY,
        readOnly: true, executionEnabled: false,
        sandboxCreated: false, commandsExecuted: false, filesModified: false,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "Sandbox plan could not be prepared.",
        readOnly: true, executionEnabled: false,
      });
    }
  };
}
