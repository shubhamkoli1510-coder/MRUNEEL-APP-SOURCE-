import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { validateCodingProposalDiff } from "./codingProposalDiffPolicy";

export interface AppliedProposalFile {
  path: string;
  content: string;
}

function parseHeaderPath(line: string): string {
  return line.slice(4).trim().split("\t")[0].replace(/^(a|b)\//, "");
}

/**
 * Applies a validated unified diff in memory only.
 * Exact context matching is required: no fuzz, offsets, file creation,
 * deletion, rename, binary patches, or filesystem writes are supported.
 */
export function applyCodingProposalDiff(
  proposal: CodingLabProposalReview,
  sourceFiles: CodingLabSourceFile[],
): AppliedProposalFile[] {
  const checked = validateCodingProposalDiff(proposal, sourceFiles);
  if (!checked.ok) throw new Error("Proposal diff rejected: " + checked.errors.join(" "));
  const sourceByPath = new Map(sourceFiles.map(file => [file.path, file.content]));
  const lines = proposal.unifiedDiff.split(/\r?\n/);
  const output = new Map<string, string>();

  let i = 0;
  while (i < lines.length) {
    if (!lines[i].startsWith("--- ")) { i++; continue; }
    const oldPath = parseHeaderPath(lines[i++]);
    const newPath = parseHeaderPath(lines[i++]);
    if (oldPath !== newPath) throw new Error("Only in-place file edits are supported.");
    const original = sourceByPath.get(oldPath);
    if (original === undefined) throw new Error("Diff source is missing: " + oldPath);
    const hadTrailingNewline = original.endsWith("\n");
    const source = original.replace(/\r\n/g, "\n").split("\n");
    if (hadTrailingNewline) source.pop();
    const result: string[] = [];
    let cursor = 0;
    let sawHunk = false;

    while (i < lines.length && !lines[i].startsWith("--- ")) {
      const header = lines[i].match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (!header) { i++; continue; }
      sawHunk = true;
      const oldStart = Number(header[1]);
      const oldCount = header[2] === undefined ? 1 : Number(header[2]);
      const target = oldCount === 0 ? oldStart : oldStart - 1;
      if (target < cursor || target > source.length) throw new Error("Hunk position is invalid or overlaps a previous hunk.");
      result.push(...source.slice(cursor, target));
      cursor = target;
      i++;
      let consumedOld = 0;
      let producedNew = 0;
      while (i < lines.length && !lines[i].startsWith("--- ") && !lines[i].startsWith("@@ ")) {
        const line = lines[i++];
        if (line.startsWith("\\")) {
          throw new Error("No-newline markers are not supported; regenerate the proposal with normal line endings.");
        }
        const kind = line[0];
        const value = line.slice(1);
        if (kind === " ") {
          if (source[cursor] !== value) throw new Error("Hunk context mismatch; source changed since proposal review.");
          result.push(value); cursor++; consumedOld++; producedNew++;
        } else if (kind === "-") {
          if (source[cursor] !== value) throw new Error("Removed line mismatch; source changed since proposal review.");
          cursor++; consumedOld++;
        } else if (kind === "+") {
          result.push(value); producedNew++;
        } else {
          throw new Error("Malformed hunk line.");
        }
      }
      if (consumedOld !== oldCount || producedNew !== (header[4] === undefined ? 1 : Number(header[4]))) {
        throw new Error("Hunk line counts do not match its header.");
      }
    }
    if (!sawHunk) throw new Error("File patch contains no hunks.");
    result.push(...source.slice(cursor));
    output.set(oldPath, result.join("\n") + (hadTrailingNewline ? "\n" : ""));
  }
  if (output.size !== checked.changedPaths.length) throw new Error("Not every changed file produced an output.");
  return [...output.entries()].map(([path, content]) => ({ path, content }));
}
