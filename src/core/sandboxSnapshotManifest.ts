import { createHash } from "node:crypto";
import type { ImmutableRepositorySnapshot } from "./immutableGitRepositorySnapshot";

export const JARVIS_SANDBOX_MANIFEST_LIMITS = Object.freeze({
  maxFiles: 500,
  maxTotalBytes: 10_000_000,
  maxEncodedBytes: 14_000_000,
});

const ALLOWED_ANDROID_FILES = new Set([
  "android/build.gradle", "android/settings.gradle",
  "android/build.gradle.kts", "android/settings.gradle.kts",
  "android/app/build.gradle", "android/app/build.gradle.kts", "android/app/proguard-rules.pro",
  "android/variables.gradle", "android/gradlew", "android/gradlew.bat",
]);

function isAllowedSnapshotPath(path: string): boolean {
  if (!path || path.length > 512 || path.startsWith("/") || path.includes("\\") ||
      path.includes("\0") || path.split("/").some(part => !part || part === "." || part === "..")) return false;
  if (/(^|\/)\.env(?:$|[./])/i.test(path) ||
      /(^|\/)(?:\.git|node_modules|dist|build|\.gradle)(\/|$)/i.test(path) ||
      /(^|\/)(?:secrets?|credentials?)(?:[._-][^/]+)?$/i.test(path) ||
      /(^|\/)(?:id_rsa|id_ed25519|\.npmrc|\.netrc|\.pypirc)$/i.test(path) ||
      /\.(?:pem|key|p12|pfx|jks|keystore)$/i.test(path)) return false;
  return path.startsWith("src/") || path.startsWith("public/") ||
    path.startsWith("android/app/src/") || path.startsWith("android/gradle/wrapper/") ||
    ALLOWED_ANDROID_FILES.has(path) ||
    ["package.json", "package-lock.json", "tsconfig.json", "vite.config.ts",
      "index.html", "server.ts", "capacitor.config.ts", "postcss.config.js",
      "tailwind.config.ts", "tailwind.config.js", "eslint.config.js", "tsconfig.app.json",
      "tsconfig.node.json", "tsconfig.test.json", "vitest.config.ts", "vitest.workspace.ts",
      "jest.config.ts", "jest.config.js", "babel.config.js", "metro.config.js",
      "playwright.config.ts", "components.json", "build.gradle", "settings.gradle",
      "build.gradle.kts", "settings.gradle.kts"].includes(path);
}


function containsCredentialMaterial(bytes: Uint8Array): boolean {
  const sample = Buffer.from(bytes).toString("latin1");
  return /AIza[0-9A-Za-z_-]{30,}/.test(sample) ||
    /\bsk-[A-Za-z0-9]{20,}\b/.test(sample) ||
    /\bgh[pousr]_[A-Za-z0-9]{30,}\b/.test(sample) ||
    /\bgithub_pat_[A-Za-z0-9_]{30,}\b/.test(sample) ||
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/.test(sample) ||
    /\bAKIA[0-9A-Z]{16}\b/.test(sample) ||
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(sample);
}

export interface SandboxManifestFile {
  path: string;
  encoding: "base64";
  content: string;
  byteLength: number;
  sha256: string;
  gitBlobSha: string;
}

export interface SandboxSnapshotManifest {
  repository: string;
  commitSha: string;
  treeSha: string;
  files: SandboxManifestFile[];
  totalBytes: number;
  sourceManifestSha256: string;
  manifestSha256: string;
}

/** Revalidates every encoded file and both inventory hashes before a plan can bind this manifest. */
export function verifySandboxSnapshotManifest(manifest: SandboxSnapshotManifest): boolean {
  try {
    if (!manifest || typeof manifest.repository !== "string" || !manifest.repository.trim() ||
        !/^[a-f0-9]{40}$/i.test(manifest.commitSha) || !/^[a-f0-9]{40}$/i.test(manifest.treeSha) ||
        !/^[a-f0-9]{64}$/i.test(manifest.sourceManifestSha256) ||
        !/^[a-f0-9]{64}$/i.test(manifest.manifestSha256) ||
        !Array.isArray(manifest.files) || manifest.files.length < 2 ||
        manifest.files.length > JARVIS_SANDBOX_MANIFEST_LIMITS.maxFiles) return false;
    const seen = new Set<string>();
    let totalBytes = 0;
    let encodedBytes = 0;
    const inventory: Array<{ path: string; gitBlobSha: string; byteLength: number; sha256: string }> = [];
    for (const file of manifest.files) {
      if (!file || !isAllowedSnapshotPath(file.path) || file.encoding !== "base64" ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.content) ||
          !Number.isInteger(file.byteLength) || file.byteLength < 0 ||
          !/^[a-f0-9]{40}$/i.test(file.gitBlobSha) || !/^[a-f0-9]{64}$/i.test(file.sha256) ||
          seen.has(file.path)) return false;
      seen.add(file.path);
      const bytes = Buffer.from(file.content, "base64");
      if (containsCredentialMaterial(bytes)) return false;
      if (bytes.toString("base64") !== file.content || bytes.byteLength !== file.byteLength ||
          createHash("sha256").update(bytes).digest("hex") !== file.sha256 ||
          createHash("sha1").update("blob " + bytes.byteLength + "\0", "utf8").update(bytes).digest("hex") !== file.gitBlobSha) return false;
      totalBytes += bytes.byteLength;
      encodedBytes += Buffer.byteLength(file.content, "utf8");
      inventory.push({ path: file.path, gitBlobSha: file.gitBlobSha, byteLength: file.byteLength, sha256: file.sha256 });
    }
    const packageJson = manifest.files.find(file => file.path === "package.json");
    const packageLock = manifest.files.find(file => file.path === "package-lock.json");
    if (!packageJson?.byteLength || !packageLock?.byteLength ||
        totalBytes !== manifest.totalBytes || totalBytes > JARVIS_SANDBOX_MANIFEST_LIMITS.maxTotalBytes ||
        encodedBytes > JARVIS_SANDBOX_MANIFEST_LIMITS.maxEncodedBytes) return false;
    const sourceCanonical = JSON.stringify({
      repository: manifest.repository, commitSha: manifest.commitSha, treeSha: manifest.treeSha,
      files: inventory,
    });
    const sourceHash = createHash("sha256").update(sourceCanonical, "utf8").digest("hex");
    if (sourceHash !== manifest.sourceManifestSha256) return false;
    const canonical = JSON.stringify({
      repository: manifest.repository, commitSha: manifest.commitSha, treeSha: manifest.treeSha,
      sourceManifestSha256: manifest.sourceManifestSha256, totalBytes: totalBytes,
      files: inventory.map(({ path, byteLength, sha256, gitBlobSha }) => ({ path, byteLength, sha256, gitBlobSha })),
    });
    return createHash("sha256").update(canonical, "utf8").digest("hex") === manifest.manifestSha256;
  } catch {
    return false;
  }
}

/**
 * Converts a verified immutable repository snapshot into a transport-safe manifest.
 * Binary data is base64 encoded (never UTF-8 coerced) and every payload is rehashed.
 * This prepares data only: it does not upload files or create/execute a sandbox.
 */
export function createSandboxSnapshotManifest(
  snapshot: ImmutableRepositorySnapshot,
): SandboxSnapshotManifest {
  if (!snapshot || typeof snapshot.repository !== "string" || !snapshot.repository.trim() ||
      !/^[a-f0-9]{40}$/i.test(snapshot.commitSha) || !/^[a-f0-9]{40}$/i.test(snapshot.treeSha) ||
      !/^[a-f0-9]{64}$/i.test(snapshot.manifestSha256) || !Array.isArray(snapshot.files) ||
      snapshot.files.length < 1 || snapshot.files.length > JARVIS_SANDBOX_MANIFEST_LIMITS.maxFiles) {
    throw new Error("A complete, immutable, integrity-checked repository snapshot is required.");
  }

  const seen = new Set<string>();
  let totalBytes = 0;
  let encodedBytes = 0;
  const files = snapshot.files.map(file => {
    if (!file || typeof file.path !== "string" || !isAllowedSnapshotPath(file.path)) {
      throw new Error("Snapshot contains an unsupported or unsafe file path.");
    }
    if (seen.has(file.path)) throw new Error("Snapshot contains duplicate file paths.");
    seen.add(file.path);
    if (!(file.bytes instanceof Uint8Array) || file.bytes.byteLength !== file.byteLength ||
        !Number.isInteger(file.byteLength) || file.byteLength < 0 ||
        !/^[a-f0-9]{40}$/i.test(file.gitBlobSha) || !/^[a-f0-9]{64}$/i.test(file.sha256)) {
      throw new Error("Snapshot file metadata is malformed: " + file.path);
    }
    if (containsCredentialMaterial(file.bytes)) {
      throw new Error("Snapshot contains credential-like material and cannot be transferred: " + file.path);
    }
    const actualSha256 = createHash("sha256").update(file.bytes).digest("hex");
    const actualGitSha = createHash("sha1")
      .update("blob " + file.byteLength + "\0", "utf8")
      .update(file.bytes)
      .digest("hex");
    if (actualSha256 !== file.sha256 || actualGitSha !== file.gitBlobSha) {
      throw new Error("Snapshot file integrity check failed: " + file.path);
    }
    totalBytes += file.byteLength;
    const encoded = Buffer.from(file.bytes).toString("base64");
    encodedBytes += Buffer.byteLength(encoded, "utf8");
    if (file.byteLength > 1_000_000) throw new Error("Snapshot file exceeds the per-file transfer limit.");
    return {
      path: file.path,
      encoding: "base64" as const,
      content: encoded,
      byteLength: file.byteLength,
      sha256: file.sha256,
      gitBlobSha: file.gitBlobSha,
    };
  });

  const sourceCanonical = JSON.stringify({
    repository: snapshot.repository,
    commitSha: snapshot.commitSha,
    treeSha: snapshot.treeSha,
    files: files.map(({ path, byteLength, sha256, gitBlobSha }) => ({
      path, gitBlobSha, byteLength, sha256,
    })),
  });
  const sourceManifestSha256 = createHash("sha256").update(sourceCanonical, "utf8").digest("hex");
  if (sourceManifestSha256 !== snapshot.manifestSha256) {
    throw new Error("Source snapshot manifest hash does not match its file inventory.");
  }

  if (totalBytes !== snapshot.totalBytes || totalBytes > JARVIS_SANDBOX_MANIFEST_LIMITS.maxTotalBytes ||
      encodedBytes > JARVIS_SANDBOX_MANIFEST_LIMITS.maxEncodedBytes) {
    throw new Error("Snapshot exceeds the bounded sandbox manifest transfer limits.");
  }
  if (!seen.has("package.json") || !seen.has("package-lock.json")) {
    throw new Error("Sandbox manifest must include package.json and package-lock.json.");
  }

  const canonical = JSON.stringify({
    repository: snapshot.repository,
    commitSha: snapshot.commitSha,
    treeSha: snapshot.treeSha,
    sourceManifestSha256: snapshot.manifestSha256,
    totalBytes,
    files: files.map(({ path, byteLength, sha256, gitBlobSha }) => ({
      path, byteLength, sha256, gitBlobSha,
    })),
  });
  const manifestSha256 = createHash("sha256").update(canonical, "utf8").digest("hex");
  return {
    repository: snapshot.repository,
    commitSha: snapshot.commitSha,
    treeSha: snapshot.treeSha,
    files,
    totalBytes,
    sourceManifestSha256: snapshot.manifestSha256,
    manifestSha256,
  };
}
