import { createHash } from "node:crypto";

export const CODING_PROJECT_SNAPSHOT_PATHS = [
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
] as const;

export const CODING_PROJECT_SNAPSHOT_MAX_FILE_CHARACTERS = 200_000;
export const CODING_PROJECT_SNAPSHOT_MAX_TOTAL_CHARACTERS = 250_000;

export interface CodingProjectSnapshotFile {
  path: string;
  content: string;
}

export interface CodingProjectSnapshotValidation {
  valid: boolean;
  errors: string[];
  digests: Array<{ path: string; sha256: string }>;
}

/** Validate exact allowlisted project files; no arbitrary paths or partial lockfiles. */
export function validateCodingProjectSnapshot(
  requested: unknown,
  files: CodingProjectSnapshotFile[],
): CodingProjectSnapshotValidation {
  const errors: string[] = [];
  const digests: Array<{ path: string; sha256: string }> = [];
  if (!Array.isArray(requested) || requested.length < 2 || requested.length > 4) {
    errors.push("Request exactly 2–4 project snapshot paths.");
  }
  const paths = Array.isArray(requested) ? requested : [];
  if (paths.some(path => typeof path !== "string" || !CODING_PROJECT_SNAPSHOT_PATHS.includes(path as typeof CODING_PROJECT_SNAPSHOT_PATHS[number]))) {
    errors.push("Project snapshot contains a path outside the strict allowlist.");
  }
  if (new Set(paths).size !== paths.length) errors.push("Duplicate project snapshot paths are not allowed.");
  if (!paths.includes("package.json") || !paths.includes("package-lock.json")) {
    errors.push("Exact package.json and package-lock.json snapshots are required.");
  }
  if (!Array.isArray(files) || files.length !== paths.length) {
    errors.push("Every requested project snapshot file must be returned exactly once.");
  }
  const seen = new Set<string>();
  for (const file of Array.isArray(files) ? files : []) {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string") {
      errors.push("Project snapshot entries must contain string paths and contents.");
      continue;
    }
    if (!paths.includes(file.path)) errors.push("Returned project snapshot contains an unrequested path.");
    if (seen.has(file.path)) errors.push("Duplicate returned project snapshot paths are not allowed.");
    seen.add(file.path);
    if (!file.content.trim()) errors.push("Project snapshot files cannot be empty.");
    if (file.content.length > CODING_PROJECT_SNAPSHOT_MAX_FILE_CHARACTERS) {
      errors.push(`${file.path} exceeds ${CODING_PROJECT_SNAPSHOT_MAX_FILE_CHARACTERS} characters.`);
    }
    try {
      const parsed = JSON.parse(file.content);
      if (file.path === "package.json" && (!parsed || typeof parsed !== "object" || Array.isArray(parsed))) {
        errors.push("package.json must contain a JSON object.");
      }
      if (file.path === "package-lock.json" &&
          (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
           !Number.isInteger(parsed.lockfileVersion) || parsed.lockfileVersion < 1)) {
        errors.push("package-lock.json must contain a valid lockfileVersion.");
      }
    } catch {
      if (file.path === "package.json" || file.path === "package-lock.json") {
        errors.push(`${file.path} is not valid JSON.`);
      }
    }
    digests.push({ path: file.path, sha256: createHash("sha256").update(file.content, "utf8").digest("hex") });
  }
  const total = (Array.isArray(files) ? files : []).reduce(
    (sum, file) => sum + (typeof file?.content === "string" ? file.content.length : 0), 0,
  );
  if (total > CODING_PROJECT_SNAPSHOT_MAX_TOTAL_CHARACTERS) {
    errors.push(`Project snapshot exceeds ${CODING_PROJECT_SNAPSHOT_MAX_TOTAL_CHARACTERS} characters in total.`);
  }
  if (seen.size !== paths.length) errors.push("Project snapshot is missing one or more requested files.");
  return { valid: errors.length === 0, errors: [...new Set(errors)], digests };
}
