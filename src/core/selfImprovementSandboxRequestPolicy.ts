export interface SelfImprovementSandboxProposal {
  filesToChange: string[];
  unifiedDiff: string;
}

const MAX_PROPOSAL_FILES = 5;
const MAX_UNIFIED_DIFF_CHARACTERS = 100_000;

/** Validate untrusted proposal metadata before any repository source is fetched. */
export function validateSelfImprovementSandboxProposal(
  value: unknown,
): value is SelfImprovementSandboxProposal {
  if (!value || typeof value !== "object") return false;
  const proposal = value as Record<string, unknown>;
  const paths = proposal.filesToChange;
  if (
    typeof proposal.unifiedDiff !== "string" ||
    !proposal.unifiedDiff.trim() ||
    proposal.unifiedDiff.length > MAX_UNIFIED_DIFF_CHARACTERS ||
    !Array.isArray(paths) ||
    paths.length < 1 ||
    paths.length > MAX_PROPOSAL_FILES ||
    paths.some((item: unknown) => {
      if (typeof item !== "string" || !item.startsWith("src/") || item.includes("\\")) return true;
      const parts = item.split("/");
      return parts.some(part => !part || part === "." || part === ".." ||
        part.toLowerCase() === ".env" || part.toLowerCase().startsWith(".env.")) ||
        /secret|credential|keystore/i.test(item);
    }) ||
    new Set(paths).size !== paths.length
  ) return false;
  return true;
}
