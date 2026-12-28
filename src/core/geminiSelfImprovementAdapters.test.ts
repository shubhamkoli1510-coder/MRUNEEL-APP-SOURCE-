import test from "node:test";
import assert from "node:assert/strict";
import { createGeminiSelfImprovementAdapters } from "./geminiSelfImprovementAdapters";
import type { ImmutableRepositorySnapshot } from "./immutableGitRepositorySnapshot";

const commitSha = "a".repeat(40);
const blobSha = "b".repeat(40);
const filePath = "src/core/example.ts";
const source = "export const value = 1;";

function snapshot(): ImmutableRepositorySnapshot {
  const bytes = new TextEncoder().encode(source);
  return {
    repository: "owner/repo",
    commitSha,
    treeSha: "c".repeat(40),
    files: [{
      path: filePath,
      gitBlobSha: blobSha,
      bytes,
      byteLength: bytes.byteLength,
      sha256: "d".repeat(64),
    }],
    manifestSha256: "e".repeat(64),
    totalBytes: bytes.byteLength,
  };
}

test("pins one immutable snapshot and uses the supplied AI for bounded diagnostics", async () => {
  let fetchCount = 0;
  let suppliedToken = "";
  const adapter = createGeminiSelfImprovementAdapters({
    repository: "owner/repo",
    sourceRef: commitSha,
    githubToken: "github-token",
    async generateText(prompt) {
      assert.match(prompt, /untrusted source excerpts/);
      return JSON.stringify({ findings: [{
        id: "finding-1", title: "Example issue", severity: "low",
        evidence: "The sample is deliberately simple.", affectedFiles: [filePath],
      }] });
    },
    async fetchSnapshot(repository, ref, options) {
      fetchCount++;
      suppliedToken = options?.token ?? "";
      assert.equal(repository, "owner/repo");
      assert.equal(ref, commitSha);
      return snapshot();
    },
  });
  const findings = await adapter.diagnostics.collect();
  const read = await adapter.sources.read([filePath]);
  assert.equal(fetchCount, 1);
  assert.equal(suppliedToken, "github-token");
  assert.equal(findings.length, 1);
  assert.equal(findings[0].affectedFiles[0], filePath);
  assert.equal(read.ref, commitSha);
  assert.equal(read.files[0].content, source);
});

test("rejects AI diagnostic responses that are not valid JSON", async () => {
  const adapter = createGeminiSelfImprovementAdapters({
    repository: "owner/repo",
    sourceRef: commitSha,
    githubToken: "github-token",
    async generateText() { return "not json"; },
    async fetchSnapshot() { return snapshot(); },
  });
  await assert.rejects(adapter.diagnostics.collect(), /not valid JSON/);
});

test("proposer output is parsed as a proposal object and never executes a validator", async () => {
  const adapter = createGeminiSelfImprovementAdapters({
    repository: "owner/repo",
    sourceRef: commitSha,
    githubToken: "github-token",
    async generateText(prompt) {
      if (prompt.includes("read-only code diagnostics")) return '{"findings":[]}';
      return JSON.stringify({
        summary: "Review only",
        filesToChange: [filePath],
        risks: [],
        testsToRun: ["npm run test"],
        unifiedDiff: "",
      });
    },
    async fetchSnapshot() { return snapshot(); },
  });
  const proposal = await adapter.proposer.propose({
    finding: {
      id: "finding-1", title: "Example issue", severity: "low",
      evidence: "Evidence", affectedFiles: [filePath],
    },
    sourceFiles: [{ path: filePath, content: source }],
    previousValidationErrors: [],
    revision: 0,
  });
  assert.equal(proposal.summary, "Review only");
  await assert.rejects(adapter.validator.validate({
    proposal,
    sourceFiles: [{ path: filePath, content: source }],
    sourceRef: commitSha,
    approvedPlanHash: "f".repeat(64),
  }), /No sandbox was created/);
});
