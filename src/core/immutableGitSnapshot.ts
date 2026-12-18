import { resolveImmutableGitRef } from "./resolveImmutableGitRef";

export interface ImmutableGitSnapshotFile {
  path: string;
  content: string;
}

export interface ImmutableGitSnapshotRequest {
  path: string;
  maxCharacters: number;
}

/** Resolve a mutable ref exactly once and fetch every requested file from that commit. */
export async function fetchImmutableGitSnapshot(
  repository: string,
  ref: string,
  requested: ImmutableGitSnapshotRequest[],
  fetchImpl: typeof fetch = fetch,
  resolveRef: typeof resolveImmutableGitRef = resolveImmutableGitRef,
): Promise<{ ref: string; files: ImmutableGitSnapshotFile[] }> {
  if (!Array.isArray(requested) || requested.length === 0 ||
      requested.some(item => !item || typeof item.path !== "string" ||
        !item.path.trim() || !Number.isInteger(item.maxCharacters) || item.maxCharacters < 1)) {
    throw new Error("A non-empty list of bounded snapshot paths is required.");
  }
  if (new Set(requested.map(item => item.path)).size !== requested.length) {
    throw new Error("Duplicate snapshot paths are not allowed.");
  }

  const snapshotSha = await resolveRef(repository, ref, fetchImpl);
  const files = await Promise.all(requested.map(async ({ path, maxCharacters }) => {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const url = `https://api.github.com/repos/${repository.split("/").map(encodeURIComponent).join("/")}/contents/${encodedPath}?ref=${encodeURIComponent(snapshotSha)}`;
    const response = await fetchImpl(url, {
      headers: { Accept: "application/vnd.github.raw+json", "User-Agent": "MRUNEEL-Coding-Lab" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Unable to retrieve ${path} from pinned source ref.`);
    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxCharacters) {
      throw new Error(`${path} exceeds its review size limit.`);
    }
    if (!response.body) throw new Error(`${path} returned an empty response body.`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let content = "";
    let receivedBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        receivedBytes += value.byteLength;
        if (receivedBytes > maxCharacters) {
          await reader.cancel();
          throw new Error(`${path} exceeds its review size limit.`);
        }
        content += decoder.decode(value, { stream: true });
      }
      content += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    if (!content.trim()) throw new Error(`${path} is empty or exceeds its review size limit.`);
    return { path, content };
  }));
  return { ref: snapshotSha, files };
}
