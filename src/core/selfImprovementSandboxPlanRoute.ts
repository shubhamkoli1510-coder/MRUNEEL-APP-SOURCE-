import type { NextFunction, Request, Response } from "express";
import { fetchImmutableGitSnapshot } from "./immutableGitSnapshot";
import { fetchImmutableGitRepositorySnapshot } from "./immutableGitRepositorySnapshot";
import { createSandboxSnapshotManifest } from "./sandboxSnapshotManifest";
import { validateCodingProjectSnapshot } from "./codingProjectSnapshotPolicy";
import { buildSelfImprovementSandboxPlan } from "./selfImprovementSandboxPlan";
import { validateSelfImprovementSandboxProposal } from "./selfImprovementSandboxRequestPolicy";

const REPOSITORY = "shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-";

export interface SelfImprovementSandboxPlanRouteDependencies {
  fetchSnapshot?: typeof fetchImmutableGitSnapshot;
  fetchRepositorySnapshot?: typeof fetchImmutableGitRepositorySnapshot;
  validateProposal?: typeof validateSelfImprovementSandboxProposal;
  validateProjectSnapshot?: typeof validateCodingProjectSnapshot;
  buildPlan?: typeof buildSelfImprovementSandboxPlan;
}

/** Express handler factory: external boundaries are injectable for route-level tests. */
export function createSelfImprovementSandboxPlanHandler(
  dependencies: SelfImprovementSandboxPlanRouteDependencies,
) {
  const fetchSnapshot = dependencies.fetchSnapshot ?? fetchImmutableGitSnapshot;
  const fetchRepositorySnapshot = dependencies.fetchRepositorySnapshot ?? fetchImmutableGitRepositorySnapshot;
  const useFullSnapshot = dependencies.fetchRepositorySnapshot !== undefined || dependencies.fetchSnapshot === undefined;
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
      let sourceFiles: Array<{ path: string; content: string }>;
      let projectFiles: Array<{ path: string; content: string }>;
      let pinnedRef = sourceRef;
      let snapshotManifest: ReturnType<typeof createSandboxSnapshotManifest> | undefined;

      if (useFullSnapshot) {
        const immutableSnapshot = await fetchRepositorySnapshot(REPOSITORY, sourceRef, {
          token: process.env.GITHUB_TOKEN,
        });
        if (immutableSnapshot.repository !== REPOSITORY ||
            immutableSnapshot.commitSha.toLowerCase() !== sourceRef.toLowerCase()) {
          res.status(502).json({ error: "Full source snapshot does not match the proposal's immutable commit.", readOnly: true, executionEnabled: false });
          return;
        }
        snapshotManifest = createSandboxSnapshotManifest(immutableSnapshot);
        pinnedRef = immutableSnapshot.commitSha;
        const byPath = new Map(snapshotManifest.files.map(file => [file.path, file]));
        const decodeText = (path: string, maxBytes: number) => {
          const file = byPath.get(path);
          if (!file || file.byteLength < 1 || file.byteLength > maxBytes) {
            throw new Error("Required source file is missing, empty, or exceeds its review size limit: " + path);
          }
          return { path, content: new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(file.content, "base64")) };
        };
        sourceFiles = paths.map(path => decodeText(path, 20000));
        projectFiles = [
          decodeText("package.json", 200000),
          decodeText("package-lock.json", 200000),
        ];
      } else {
        // Test-only compatibility path; production uses the full byte-preserving snapshot.
        const snapshot = await fetchSnapshot(REPOSITORY, sourceRef, [
          ...paths.map(path => ({ path, maxBytes: 20000 })),
          { path: "package.json", maxBytes: 200000 },
          { path: "package-lock.json", maxBytes: 200000 },
        ]);
        if (typeof snapshot.ref !== "string" || !/^[a-f0-9]{40}$/i.test(snapshot.ref) ||
            snapshot.ref.toLowerCase() !== sourceRef.toLowerCase() || !Array.isArray(snapshot.files) ||
            snapshot.files.length !== paths.length + 2) {
          res.status(502).json({ error: "Source provider returned a different commit than the proposal snapshot.", readOnly: true, executionEnabled: false });
          return;
        }
        sourceFiles = snapshot.files.slice(0, paths.length);
        projectFiles = snapshot.files.slice(paths.length);
        if (sourceFiles.some((file, index) => !file || file.path !== paths[index] ||
            typeof file.content !== "string" || !file.content.trim())) {
          res.status(502).json({ error: "Source provider returned unexpected or incomplete source files.", readOnly: true, executionEnabled: false });
          return;
        }
      }

      if (sourceFiles.some((file, index) => file.path !== paths[index] || !file.content.trim())) {
        res.status(502).json({ error: "Source provider returned unexpected or incomplete source files.", readOnly: true, executionEnabled: false });
        return;
      }
      if (sourceFiles.reduce((sum, file) => sum + file.content.length, 0) > 50000) {
        res.status(413).json({ error: "Source snapshot exceeds the 50,000-character review limit.", executionEnabled: false });
        return;
      }
      const projectCheck = validateProjectSnapshot(["package.json", "package-lock.json"], projectFiles);
      if (!projectCheck.valid) {
        res.status(413).json({ error: projectCheck.errors.join(" "), executionEnabled: false });
        return;
      }
      const built = buildPlan({
        proposal, sourceFiles, projectFiles,
        commands: ["npm run test", "npm run lint", "npm run build"],
        timeoutSeconds: 600, repository: REPOSITORY, sourceRef: pinnedRef,
        ...(snapshotManifest ? { snapshotManifest } : {}),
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
        sourceRef: pinnedRef, repo: REPOSITORY,
        snapshotManifestSha256: built.plan.snapshotManifestSha256,
        dependencyPlanHash: built.plan.dependencyPlanHash,
        dependencyFingerprint: built.dependencyBootstrapPlan.dependencyFingerprint,
        dependencyBootstrapCommand: built.dependencyBootstrapPlan.command,
        dependencyBootstrapNetworkPolicy: built.dependencyBootstrapPlan.networkPolicy,
        snapshotFileCount: snapshotManifest?.files.length ?? null,
        snapshotTotalBytes: snapshotManifest?.totalBytes ?? null,
        readOnly: true, executionEnabled: false,
        sandboxCreated: false, commandsExecuted: false, filesModified: false,
      });
    } catch {
      // Provider and parser failures can include URLs, response fragments or
      // other internals. Keep the public planning endpoint fail-closed.
      res.status(502).json({
        error: "Sandbox plan could not be prepared from the pinned source snapshot.",
        readOnly: true, executionEnabled: false, sandboxCreated: false,
        commandsExecuted: false, filesModified: false,
      });
    }
  };
}
