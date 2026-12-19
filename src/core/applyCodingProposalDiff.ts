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
 * Hunk line counts, exact source context, and file paths are checked.
 * No fuzz, offsets, file creation/deletion/rename, binary patches, or writes.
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
    const newHeader = lines[i++];
    if (!newHeader?.startsWith("+++ ")) throw new Error("Paired +++ file header is missing.");
    const newPath = parseHeaderPath(newHeader);
    if (oldPath !== newPath) throw new Error("Only in-place file edits are supported.");
    const original = sourceByPath.get(oldPath);
    if (original === undefined) throw new Error("Diff source is missing: " + oldPath);

    const hadTrailingNewline = original.endsWith("\n");
    const source = original.replace(/\r\n/g, "\n").split("\n");
    if (hadTrailingNewline) source.pop();
    const result: string[] = [];
    let cursor = 0;
    let sawHunk = false;

    while (i < lines.length && lines[i].startsWith("@@ ")) {
      const header = lines[i].match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (!header) throw new Error("Malformed unified diff hunk header.");
      sawHunk = true;
      const oldStart = Number(header[1]);
      const oldCount = header[2] === undefined ? 1 : Number(header[2]);
      const newCount = header[4] === undefined ? 1 : Number(header[4]);
      const target = oldCount === 0 ? oldStart : oldStart - 1;
      if (target < cursor || target > source.length) throw new Error("Hunk position is invalid or overlaps a previous hunk.");
      result.push(...source.slice(cursor, target));
      cursor = target;
      i++;

      let consumedOld = 0;
      let producedNew = 0;
      while (consumedOld < oldCount || producedNew < newCount) {
        const line = lines[i];
        if (line === undefined || line.startsWith("@@ ") || line.startsWith("--- ")) {
          throw new Error("Hunk ended before its declared line counts were satisfied.");
        }
        i++;
        if (line.startsWith("\\")) {
          throw new Error("No-newline markers are not supported; regenerate the proposal with normal line endings.");
        }
        const kind = line[0];
        const value = line.slice(1);
        if (kind === " ") {
          if (consumedOld >= oldCount || producedNew >= newCount || source[cursor] !== value) {
            throw new Error("Hunk context mismatch; source changed or hunk counts are invalid.");
          }
          result.push(value); cursor++; consumedOld++; producedNew++;
        } else if (kind === "-") {
          if (consumedOld >= oldCount || source[cursor] !== value) {
            throw new Error("Removed line mismatch; source changed or hunk counts are invalid.");
          }
          cursor++; consumedOld++;
        } else if (kind === "+") {
          if (producedNew >= newCount) throw new Error("Hunk adds more lines than its header declares.");
          result.push(value); producedNew++;
        } else {
          throw new Error("Malformed hunk line.");
        }
      }
    }

    if (!sawHunk) throw new Error("File patch contains no hunks.");
    result.push(...source.slice(cursor));
    output.set(oldPath, result.join("\n") + (hadTrailingNewline ? "\n" : ""));
    if (i < lines.length && lines[i].trim() && !lines[i].startsWith("--- ")) {
      throw new Error("Unexpected content between unified diff file sections.");
    }
  }

  if (output.size !== checked.changedPaths.length) throw new Error("Not every changed file produced an output.");
  return [...output.entries()].map(([path, content]) => ({ path, content }));
}
