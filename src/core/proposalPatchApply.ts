import type { CodingLabProposalReview, CodingLabSourceFile } from "./codingLabApproval";
import { validateCodingProposalDiff } from "./codingProposalDiffPolicy";

export interface AppliedProposalFile { path: string; content: string; }
export interface ProposalPatchApplyResult { ok: boolean; errors: string[]; files: AppliedProposalFile[]; changedPaths: string[]; }

const MAX_PATCH_CHARS = 50_000;
const MAX_FILES = 5;
const MAX_FILE_CHARS = 20_000;
const MAX_TOTAL_CHARS = 50_000;

function normalizePath(path: string): string {
  return path.replace(/^(a|b)\//, "").replace(/\\/g, "/");
}
function splitContent(content: string): { lines: string[]; trailingNewline: boolean } {
  const trailingNewline = content.endsWith("\n");
  const lines = content.split("\n");
  if (trailingNewline) lines.pop();
  return { lines, trailingNewline };
}
function parseHunkHeader(line: string): { oldStart: number; oldCount: number; newStart: number; newCount: number } | null {
  const match = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/);
  if (!match) return null;
  return { oldStart: Number(match[1]), oldCount: match[2] === undefined ? 1 : Number(match[2]),
    newStart: Number(match[3]), newCount: match[4] === undefined ? 1 : Number(match[4]) };
}

/** Applies a validated in-place unified diff to an isolated in-memory snapshot only. */
export function applyProposalDiffToSnapshot(proposal: CodingLabProposalReview, sourceFiles: CodingLabSourceFile[]): ProposalPatchApplyResult {
  const validation = validateCodingProposalDiff(proposal, sourceFiles);
  if (!validation.ok) return { ok: false, errors: [...validation.errors], files: [], changedPaths: [] };
  const diff = proposal.unifiedDiff ?? "";
  if (diff.length > MAX_PATCH_CHARS) return { ok: false, errors: ["Patch exceeds size limit."], files: [], changedPaths: [] };

  const source = new Map(sourceFiles.map(file => [file.path.replace(/\\/g, "/"), file.content]));
  const result = new Map<string, string>();
  const lines = diff.split(/\r?\n/);
  let i = 0;
  const errors: string[] = [];
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith("diff --git ") || /^index [0-9a-f]+\.\.[0-9a-f]+(?: [0-7]{6})?$/i.test(line)) { i++; continue; }
    if (!line.startsWith("--- a/") || !lines[i + 1]?.startsWith("+++ b/")) {
      errors.push("Unexpected diff content outside file header or hunk.");
      break;
    }
    const oldPath = normalizePath(line.slice(6).trim().split("\t")[0]);
    const newPath = normalizePath(lines[i + 1].slice(6).trim().split("\t")[0]);
    if (oldPath !== newPath || !source.has(oldPath) || result.has(oldPath)) {
      errors.push("Patch path must identify one existing source file without rename or duplicate.");
      break;
    }
    i += 2;
    const original = source.get(oldPath)!;
    const { lines: originalLines, trailingNewline } = splitContent(original);
    const output: string[] = [];
    let sourceCursor = 0;
    let sawHunk = false;
    while (i < lines.length && lines[i].startsWith("@@")) {
      const hunk = parseHunkHeader(lines[i]);
      if (!hunk) { errors.push("Malformed patch hunk header."); break; }
      sawHunk = true;
      i++;
      const expectedOldIndex = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart - 1;
      if (expectedOldIndex < sourceCursor || expectedOldIndex > originalLines.length) {
        errors.push("Patch hunk has invalid or overlapping source coordinates.");
        break;
      }
      output.push(...originalLines.slice(sourceCursor, expectedOldIndex));
      sourceCursor = expectedOldIndex;
      let oldSeen = 0, newSeen = 0;
      while (i < lines.length && (oldSeen < hunk.oldCount || newSeen < hunk.newCount)) {
        const patchLine = lines[i++];
        if (patchLine.startsWith("\\")) continue;
        if (patchLine.startsWith(" ")) {
          const context = patchLine.slice(1);
          if (originalLines[sourceCursor] !== context) { errors.push("Patch context does not match the exact source snapshot."); break; }
          output.push(context); sourceCursor++; oldSeen++; newSeen++;
        } else if (patchLine.startsWith("-")) {
          const removed = patchLine.slice(1);
          if (originalLines[sourceCursor] !== removed) { errors.push("Removed line does not match the exact source snapshot."); break; }
          sourceCursor++; oldSeen++;
        } else if (patchLine.startsWith("+")) {
          output.push(patchLine.slice(1)); newSeen++;
        } else {
          errors.push("Malformed hunk line.");
          break;
        }
      }
      if (errors.length) break;
      if (oldSeen !== hunk.oldCount || newSeen !== hunk.newCount) {
        errors.push("Patch hunk counts do not match its header.");
        break;
      }
      if (hunk.newStart > 0 && output.length !== hunk.newStart - 1 + newSeen) {
        // Coordinate consistency is checked using produced output, while the next hunk's
        // old coordinates are independently bound to the original source snapshot.
        errors.push("Patch hunk output coordinates are inconsistent.");
        break;
      }
    }
    if (errors.length) break;
    if (!sawHunk) { errors.push("File patch contains no hunk."); break; }
    output.push(...originalLines.slice(sourceCursor));
    const updated = output.join("\n") + (trailingNewline ? "\n" : "");
    if (updated.length > MAX_FILE_CHARS) { errors.push("Patched file exceeds the character limit."); break; }
    result.set(oldPath, updated);
  }
  const total = [...result.values()].reduce((sum, content) => sum + content.length, 0);
  if (!errors.length && (result.size === 0 || result.size > MAX_FILES || total > MAX_TOTAL_CHARS)) {
    errors.push("Applied patch exceeds file-count or aggregate-size limits.");
  }
  if (errors.length) return { ok: false, errors, files: [], changedPaths: [] };
  return { ok: true, errors: [], files: [...result.entries()].map(([path, content]) => ({ path, content })), changedPaths: [...result.keys()] };
}
