import { createHash } from "node:crypto";
import { resolveImmutableGitRef } from "./resolveImmutableGitRef";

export const JARVIS_SOURCE_SNAPSHOT_LIMITS = Object.freeze({
  maxFiles: 500,
  maxFileBytes: 1_000_000,
  maxTotalBytes: 10_000_000,
  maxTreeResponseBytes: 8_000_000,
  concurrency: 4,
});

export interface ImmutableRepositorySnapshotFile {
  path: string;
  gitBlobSha: string;
  bytes: Uint8Array;
  byteLength: number;
  sha256: string;
}

export interface ImmutableRepositorySnapshot {
  repository: string;
  commitSha: string;
  treeSha: string;
  files: ImmutableRepositorySnapshotFile[];
  manifestSha256: string;
  totalBytes: number;
}

interface GitTreeEntry {
  path?: unknown;
  mode?: unknown;
  type?: unknown;
  sha?: unknown;
  size?: unknown;
}

interface SnapshotOptions {
  fetchImpl?: typeof fetch;
  resolveRef?: typeof resolveImmutableGitRef;
  token?: string;
}

const ROOT_FILES = new Set([
  "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts",
  "index.html", "server.ts", "capacitor.config.ts", "postcss.config.js",
  "tailwind.config.ts", "tailwind.config.js", "eslint.config.js",
  "tsconfig.app.json", "tsconfig.node.json", "tsconfig.test.json", "vitest.config.ts",
  "vitest.workspace.ts", "jest.config.ts", "jest.config.js", "babel.config.js",
  "metro.config.js", "playwright.config.ts", "components.json", "build.gradle",
  "settings.gradle", "build.gradle.kts", "settings.gradle.kts",
]);
const ANDROID_FILES = new Set([
  "android/build.gradle", "android/settings.gradle",
  "android/build.gradle.kts", "android/settings.gradle.kts",
  "android/app/build.gradle", "android/app/build.gradle.kts", "android/app/proguard-rules.pro",
  "android/variables.gradle", "android/gradlew", "android/gradlew.bat",
]);

function includedPath(path: string): boolean {
  return ROOT_FILES.has(path) || ANDROID_FILES.has(path) ||
    path.startsWith("src/") || path.startsWith("public/") ||
    path.startsWith("android/app/src/") || path.startsWith("android/gradle/wrapper/");
}

function validateRepositoryPath(path: string): void {
  if (!path || path.length > 512 || path.startsWith("/") || path.includes("\\") ||
      path.includes("\0") || path.split("/").some(part => !part || part === "." || part === "..")) {
    throw new Error("Repository tree contains an unsafe path.");
  }
  if (/(^|\/)\.env(?:$|[./])/i.test(path) ||
      /(^|\/)(?:\.git|node_modules|dist|build|\.gradle)(\/|$)/i.test(path) ||
      /(^|\/)(?:secrets?|credentials?)(?:[._-][^/]+)?$/i.test(path) ||
      /(^|\/)(?:id_rsa|id_ed25519|\.npmrc|\.netrc|\.pypirc)$/i.test(path) ||
      /\.(?:pem|key|p12|pfx|jks|keystore)$/i.test(path)) {
    throw new Error("Repository snapshot contains a protected or generated path: " + path.slice(0, 160));
  }
}

async function readBounded(response: Response, maxBytes: number, label: string): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error(label + " exceeds its response size limit.");
  if (!response.body) throw new Error(label + " returned no response body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(label + " exceeds its response size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function apiHeaders(token?: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    "User-Agent": "JARVIS-Full-Project-Snapshot",
    ...(token?.trim() ? { Authorization: "Bearer " + token.trim() } : {}),
  };
}

async function fetchJson(
  url: string,
  fetchImpl: typeof fetch,
  token: string | undefined,
  maxBytes: number,
  label: string,
): Promise<any> {
  const response = await fetchImpl(url, {
    headers: apiHeaders(token),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(label + " request failed with HTTP " + response.status + ".");
  const bytes = await readBounded(response, maxBytes, label);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error(label + " returned invalid JSON.");
  }
}

/**
 * Captures the complete allowlisted project tree at one immutable commit.
 * Files remain bytes so Android resources and other binary assets are preserved.
 * This function performs bounded GitHub reads only; it does not create a sandbox.
 */
export async function fetchImmutableGitRepositorySnapshot(
  repository: string,
  ref: string,
  options: SnapshotOptions = {},
): Promise<ImmutableRepositorySnapshot> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const commitSha = await (options.resolveRef ?? resolveImmutableGitRef)(repository, ref, fetchImpl);
  const repoPath = repository.split("/").map(encodeURIComponent).join("/");
  const commit = await fetchJson(
    "https://api.github.com/repos/" + repoPath + "/git/commits/" + encodeURIComponent(commitSha),
    fetchImpl, options.token, 1_000_000, "Commit metadata",
  );
  const treeSha = commit?.tree?.sha;
  if (typeof treeSha !== "string" || !/^[a-f0-9]{40}$/i.test(treeSha)) {
    throw new Error("Git provider returned an invalid source tree SHA.");
  }

  const tree = await fetchJson(
    "https://api.github.com/repos/" + repoPath + "/git/trees/" + encodeURIComponent(treeSha) + "?recursive=1",
    fetchImpl, options.token, JARVIS_SOURCE_SNAPSHOT_LIMITS.maxTreeResponseBytes, "Recursive source tree",
  );
  if (tree?.truncated === true) throw new Error("Git provider truncated the recursive tree; refusing an incomplete snapshot.");
  if (!Array.isArray(tree?.tree)) throw new Error("Git provider returned an invalid recursive source tree.");

  const seen = new Set<string>();
  const selected: Array<{ path: string; sha: string; size: number }> = [];
  for (const entry of tree.tree as GitTreeEntry[]) {
    if (typeof entry.path !== "string") throw new Error("Git tree contains an entry without a path.");
    validateRepositoryPath(entry.path);
    if (!includedPath(entry.path)) continue;
    if (seen.has(entry.path)) throw new Error("Git tree contains a duplicate path: " + entry.path);
    seen.add(entry.path);
    if (entry.type === "tree" && entry.mode === "040000") continue;
    if (entry.type !== "blob" || (entry.mode !== "100644" && entry.mode !== "100755")) {
      throw new Error("Unsupported symlink, submodule, or non-regular source entry: " + entry.path);
    }
    if (typeof entry.sha !== "string" || !/^[a-f0-9]{40}$/i.test(entry.sha) ||
        !Number.isInteger(entry.size) || Number(entry.size) < 0 ||
        Number(entry.size) > JARVIS_SOURCE_SNAPSHOT_LIMITS.maxFileBytes) {
      throw new Error("Source entry has invalid identity or exceeds the per-file limit: " + entry.path);
    }
    selected.push({ path: entry.path, sha: entry.sha, size: Number(entry.size) });
  }

  if (!selected.some(file => file.path === "package.json") ||
      !selected.some(file => file.path === "package-lock.json")) {
    throw new Error("Complete project snapshot requires package.json and package-lock.json.");
  }
  if (!selected.length || selected.length > JARVIS_SOURCE_SNAPSHOT_LIMITS.maxFiles) {
    throw new Error("Project source file count is outside the configured snapshot limit.");
  }
  const declaredTotal = selected.reduce((sum, file) => sum + file.size, 0);
  if (declaredTotal > JARVIS_SOURCE_SNAPSHOT_LIMITS.maxTotalBytes) {
    throw new Error("Project source tree exceeds the aggregate snapshot byte limit.");
  }

  const files: ImmutableRepositorySnapshotFile[] = new Array(selected.length);
  let cursor = 0;
  async function worker(): Promise<void> {
    while (true) {
      const index = cursor++;
      if (index >= selected.length) return;
      const entry = selected[index];
      const rawPath = entry.path.split("/").map(encodeURIComponent).join("/");
      const response = await fetchImpl(
        "https://raw.githubusercontent.com/" + repoPath + "/" + encodeURIComponent(commitSha) + "/" + rawPath,
        {
          headers: {
            "User-Agent": "JARVIS-Full-Project-Snapshot",
            ...(options.token?.trim() ? { Authorization: "Bearer " + options.token.trim() } : {}),
          },
          signal: AbortSignal.timeout(20_000),
        },
      );
      if (!response.ok) throw new Error("Unable to fetch source blob: " + entry.path);
      const bytes = await readBounded(response, Math.min(entry.size, JARVIS_SOURCE_SNAPSHOT_LIMITS.maxFileBytes), entry.path);
      if (bytes.byteLength !== entry.size) throw new Error("Source blob size mismatch: " + entry.path);
      const gitSha = createHash("sha1")
        .update("blob " + bytes.byteLength + "\0", "utf8")
        .update(bytes)
        .digest("hex");
      if (gitSha !== entry.sha) throw new Error("Source blob integrity check failed: " + entry.path);
      files[index] = {
        path: entry.path,
        gitBlobSha: entry.sha,
        bytes,
        byteLength: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    }
  }
  await Promise.all(Array.from(
    { length: Math.min(JARVIS_SOURCE_SNAPSHOT_LIMITS.concurrency, selected.length) },
    () => worker(),
  ));

  const manifest = files.map(file => ({
    path: file.path,
    gitBlobSha: file.gitBlobSha,
    byteLength: file.byteLength,
    sha256: file.sha256,
  }));
  const manifestSha256 = createHash("sha256")
    .update(JSON.stringify({ repository, commitSha, treeSha, files: manifest }), "utf8")
    .digest("hex");
  return { repository, commitSha, treeSha, files, manifestSha256, totalBytes: declaredTotal };
}
