/** Resolve a mutable Git ref once so every snapshot fetch can use an immutable commit SHA. */
export async function resolveImmutableGitRef(
  repository: string,
  ref: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const [owner, repoName, ...extraParts] = repository.split("/");
  if (extraParts.length > 0 || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner ?? "") ||
      !/^[A-Za-z0-9_.-]+$/.test(repoName ?? "") || repoName === "." || repoName === "..") {
    throw new Error("Repository must be an explicit owner/name pair.");
  }
  if (!ref.trim() || ref.length > 120 || !/^[A-Za-z0-9._/-]+$/.test(ref) ||
      ref.startsWith("/") || ref.endsWith("/") ||
      ref.split("/").some(part => !part || part === "." || part === "..")) {
    throw new Error("Git source ref is invalid.");
  }
  const url = `https://api.github.com/repos/${repository.split("/").map(encodeURIComponent).join("/")}/commits/${encodeURIComponent(ref)}`;
  const response = await fetchImpl(url, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "MRUNEEL-Coding-Lab" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Unable to resolve the configured source ref to an immutable commit.");
  const data: unknown = await response.json();
  const sha = (data as { sha?: unknown } | null)?.sha;
  if (typeof sha !== "string" || !/^[a-f0-9]{40}$/i.test(sha)) {
    throw new Error("Git provider returned an invalid immutable commit SHA.");
  }
  return sha;
}
