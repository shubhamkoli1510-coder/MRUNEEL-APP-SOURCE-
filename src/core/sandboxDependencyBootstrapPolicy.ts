import { createHash } from "node:crypto";

export const JARVIS_DEPENDENCY_BOOTSTRAP = Object.freeze({
  nodeVersion: "22.24.0",
  npmVersion: "10.9.9",
  command: "npm ci --legacy-peer-deps --no-audit --no-fund",
  timeoutSeconds: 600,
  registryHost: "registry.npmjs.org",
});

export interface SandboxDependencyBootstrapPlan {
  valid: boolean;
  approved: false;
  executionEnabled: false;
  status: "invalid" | "review-required";
  planHash: string | null;
  packageJsonSha256: string | null;
  packageLockSha256: string | null;
  dependencyFingerprint: string | null;
  nodeVersion: string;
  npmVersion: string;
  command: string;
  timeoutSeconds: number;
  networkPolicy: {
    type: "allow-list";
    rules: Array<{ domain: string }>;
  };
  afterInstallNetworkPolicy: { type: "deny-all" };
  captureFilesystemSnapshot: true;
  errors: string[];
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map(key =>
      JSON.stringify(key) + ":" + stableStringify(record[key]),
    ).join(",") + "}";
  }
  const encoded = JSON.stringify(value);
  return encoded === undefined ? "null" : encoded;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function registryOnlyLockfile(lock: any): string[] {
  const errors: string[] = [];
  if (!lock || typeof lock.packages !== "object" || !lock.packages) {
    return ["package-lock.json must contain a packages inventory."];
  }
  for (const [path, entry] of Object.entries(lock.packages as Record<string, any>)) {
    if (path === "") continue;
    if (!entry || typeof entry !== "object") {
      errors.push("Malformed lockfile package entry: " + path);
      continue;
    }
    if (entry.resolved === undefined) {
      if (entry.optional === true && entry.inBundle === true) continue;
      errors.push("Lockfile package has no registry resolution: " + path);
      continue;
    }
    if (typeof entry.resolved !== "string" ||
        !entry.resolved.startsWith("https://" + JARVIS_DEPENDENCY_BOOTSTRAP.registryHost + "/") ||
        /[?#]/.test(entry.resolved) ||
        !/^https:\/\/registry\.npmjs\.org\/.+/.test(entry.resolved)) {
      errors.push("Dependency source is outside the npm registry allowlist: " + path);
    }
    if (typeof entry.integrity !== "string" || !/^sha(?:256|384|512)-[A-Za-z0-9+/=]+$/.test(entry.integrity)) {
      errors.push("Lockfile package is missing a supported integrity digest: " + path);
    }
  }
  return errors;
}

/**
 * Builds a review-only dependency bootstrap contract.
 * It permits HTTPS only to the npm registry during installation, then requires
 * a filesystem snapshot to be restored later with deny-all egress.
 * This function does not create a sandbox, install packages, or capture a snapshot.
 */
export function buildSandboxDependencyBootstrapPlan(input: {
  packageJsonContent: string;
  packageLockContent: string;
}): SandboxDependencyBootstrapPlan {
  const errors: string[] = [];
  let packageJson: any;
  let lock: any;
  try {
    packageJson = JSON.parse(input.packageJsonContent);
  } catch {
    errors.push("package.json is not valid JSON.");
  }
  try {
    lock = JSON.parse(input.packageLockContent);
  } catch {
    errors.push("package-lock.json is not valid JSON.");
  }

  if (!errors.length) {
    if (!packageJson || typeof packageJson !== "object" ||
        typeof packageJson.name !== "string" || typeof packageJson.version !== "string") {
      errors.push("package.json must declare a package name and version.");
    }
    if (lock.lockfileVersion !== 3) errors.push("Only npm lockfileVersion 3 is supported.");
    const root = lock.packages?.[""];
    if (!root || root.name !== packageJson.name || root.version !== packageJson.version) {
      errors.push("package-lock root metadata does not match package.json.");
    }
    for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      const packageValues = packageJson[field] ?? {};
      const lockValues = root?.[field] ?? {};
      if (stableStringify(packageValues) !== stableStringify(lockValues)) {
        errors.push("package-lock root " + field + " does not match package.json.");
      }
    }
    errors.push(...registryOnlyLockfile(lock));
  }

  if (errors.length) {
    return {
      valid: false,
      approved: false,
      executionEnabled: false,
      status: "invalid",
      planHash: null,
      packageJsonSha256: null,
      packageLockSha256: null,
      dependencyFingerprint: null,
      nodeVersion: JARVIS_DEPENDENCY_BOOTSTRAP.nodeVersion,
      npmVersion: JARVIS_DEPENDENCY_BOOTSTRAP.npmVersion,
      command: JARVIS_DEPENDENCY_BOOTSTRAP.command,
      timeoutSeconds: JARVIS_DEPENDENCY_BOOTSTRAP.timeoutSeconds,
      networkPolicy: { type: "allow-list", rules: [{ domain: JARVIS_DEPENDENCY_BOOTSTRAP.registryHost }] },
      afterInstallNetworkPolicy: { type: "deny-all" },
      captureFilesystemSnapshot: true,
      errors: [...new Set(errors)],
    };
  }

  const packageJsonSha256 = sha256(input.packageJsonContent);
  const packageLockSha256 = sha256(input.packageLockContent);
  const dependencyFingerprint = sha256(stableStringify({
    packageJsonSha256,
    packageLockSha256,
    nodeVersion: JARVIS_DEPENDENCY_BOOTSTRAP.nodeVersion,
    npmVersion: JARVIS_DEPENDENCY_BOOTSTRAP.npmVersion,
    command: JARVIS_DEPENDENCY_BOOTSTRAP.command,
  }));
  const canonical = stableStringify({
    dependencyFingerprint,
    networkPolicy: { type: "allow-list", rules: [{ domain: JARVIS_DEPENDENCY_BOOTSTRAP.registryHost }] },
    afterInstallNetworkPolicy: { type: "deny-all" },
    captureFilesystemSnapshot: true,
    timeoutSeconds: JARVIS_DEPENDENCY_BOOTSTRAP.timeoutSeconds,
  });
  return {
    valid: true,
    approved: false,
    executionEnabled: false,
    status: "review-required",
    planHash: sha256(canonical),
    packageJsonSha256,
    packageLockSha256,
    dependencyFingerprint,
    nodeVersion: JARVIS_DEPENDENCY_BOOTSTRAP.nodeVersion,
    npmVersion: JARVIS_DEPENDENCY_BOOTSTRAP.npmVersion,
    command: JARVIS_DEPENDENCY_BOOTSTRAP.command,
    timeoutSeconds: JARVIS_DEPENDENCY_BOOTSTRAP.timeoutSeconds,
    networkPolicy: { type: "allow-list", rules: [{ domain: JARVIS_DEPENDENCY_BOOTSTRAP.registryHost }] },
    afterInstallNetworkPolicy: { type: "deny-all" },
    captureFilesystemSnapshot: true,
    errors: [],
  };
}
