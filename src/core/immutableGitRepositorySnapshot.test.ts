import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  fetchImmutableGitRepositorySnapshot,
  JARVIS_SOURCE_SNAPSHOT_LIMITS,
} from "./immutableGitRepositorySnapshot";

const commitSha = "a".repeat(40);
const treeSha = "b".repeat(40);

function gitBlobSha(bytes: Uint8Array): string {
  return createHash("sha1").update("blob " + bytes.byteLength + "\0", "utf8").update(bytes).digest("hex");
}

function makeFetch(entries: Array<{ path: string; bytes: Uint8Array; mode?: string; type?: string }>, options: {
  truncated?: boolean;
  corruptBlob?: boolean;
} = {}): typeof fetch {
  const blobs = new Map<string, Uint8Array>();
  const treeEntries = entries.map(entry => {
    const sha = gitBlobSha(entry.bytes);
    blobs.set(entry.path, entry.bytes);
    return {
      path: entry.path,
      mode: entry.mode ?? "100644",
      type: entry.type ?? "blob",
      sha,
      size: entry.bytes.byteLength,
    };
  });
  return async (input) => {
    const url = String(input);
    if (url.includes("/git/commits/")) {
      return new Response(JSON.stringify({ tree: { sha: treeSha } }), { status: 200 });
    }
    if (url.includes("/git/trees/")) {
      return new Response(JSON.stringify({ truncated: options.truncated ?? false, tree: treeEntries }), { status: 200 });
    }
    const rawMarker = "/" + commitSha + "/";
    const rawIndex = url.indexOf(rawMarker);
    const encodedPath = rawIndex >= 0 ? url.slice(rawIndex + rawMarker.length) : "";
    const path = encodedPath.split("/").map(decodeURIComponent).join("/");
    const bytes = blobs.get(path);
    if (!bytes) return new Response("missing", { status: 404 });
    if (options.corruptBlob) return new Response(Buffer.from([1, 2, 3]), { status: 200 });
    return new Response(Buffer.from(bytes), { status: 200 });
  };
}

const resolveRef = async () => commitSha;
const encoder = new TextEncoder();

test("captures complete allowlisted files as bytes and binds a deterministic manifest", async () => {
  const entries = [
    { path: "package.json", bytes: encoder.encode('{"name":"jarvis"}') },
    { path: "package-lock.json", bytes: encoder.encode('{"lockfileVersion":3}') },
    { path: "src/core/engine.ts", bytes: encoder.encode("export const ok = true;") },
    { path: "public/logo.png", bytes: new Uint8Array([0, 255, 1, 2, 3]) },
    { path: "README.md", bytes: encoder.encode("not part of the execution snapshot") },
  ];
  const first = await fetchImmutableGitRepositorySnapshot("owner/repo", "main", {
    fetchImpl: makeFetch(entries),
    resolveRef,
  });
  const second = await fetchImmutableGitRepositorySnapshot("owner/repo", "main", {
    fetchImpl: makeFetch(entries),
    resolveRef,
  });
  assert.equal(first.commitSha, commitSha);
  assert.equal(first.treeSha, treeSha);
  assert.equal(first.files.length, 4);
  assert.equal(first.totalBytes, entries.slice(0, 4).reduce((sum, item) => sum + item.bytes.byteLength, 0));
  assert.equal(first.manifestSha256, second.manifestSha256);
  assert.match(first.manifestSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual([...first.files.find(file => file.path === "public/logo.png")!.bytes], [0, 255, 1, 2, 3]);
});

test("rejects a truncated recursive tree rather than returning a partial project", async () => {
  const fetchImpl = makeFetch([
    { path: "package.json", bytes: encoder.encode("{}") },
    { path: "package-lock.json", bytes: encoder.encode('{"lockfileVersion":3}') },
  ], { truncated: true });
  await assert.rejects(fetchImmutableGitRepositorySnapshot("owner/repo", "main", {
    fetchImpl, resolveRef,
  }), /truncated/);
});

test("rejects symlinks, submodules, and invalid Git object modes in included paths", async () => {
  for (const entry of [
    { path: "src/link.ts", bytes: encoder.encode("target"), mode: "120000" },
    { path: "src/submodule", bytes: encoder.encode(""), type: "commit", mode: "160000" },
  ]) {
    const fetchImpl = makeFetch([
      { path: "package.json", bytes: encoder.encode("{}") },
      { path: "package-lock.json", bytes: encoder.encode('{"lockfileVersion":3}') },
      entry,
    ]);
    await assert.rejects(fetchImmutableGitRepositorySnapshot("owner/repo", "main", {
      fetchImpl, resolveRef,
    }), /Unsupported symlink, submodule/);
  }
});

test("rejects traversal, secret, and generated paths", async () => {
  for (const path of ["src/../secret.ts", "src/.env.production", "src/node_modules/pkg.js", "src/core/credentials.json", "src/core/secret.ts"]) {
    const fetchImpl = makeFetch([
      { path: "package.json", bytes: encoder.encode("{}") },
      { path: "package-lock.json", bytes: encoder.encode('{"lockfileVersion":3}') },
      { path, bytes: encoder.encode("blocked") },
    ]);
    await assert.rejects(fetchImmutableGitRepositorySnapshot("owner/repo", "main", {
      fetchImpl, resolveRef,
    }), /unsafe path|protected or generated path/i);
  }
});

test("rejects corrupted blob bytes and source trees without lockfiles", async () => {
  const entries = [
    { path: "package.json", bytes: encoder.encode("{}") },
    { path: "package-lock.json", bytes: encoder.encode('{"lockfileVersion":3}') },
  ];
  await assert.rejects(fetchImmutableGitRepositorySnapshot("owner/repo", "main", {
    fetchImpl: makeFetch(entries, { corruptBlob: true }), resolveRef,
  }), /response size limit|size mismatch|integrity check failed/);
  await assert.rejects(fetchImmutableGitRepositorySnapshot("owner/repo", "main", {
    fetchImpl: makeFetch([{ path: "package.json", bytes: encoder.encode("{}") }]), resolveRef,
  }), /requires package.json and package-lock.json/);
});

test("keeps snapshot limits explicit and bounded", () => {
  assert.equal(JARVIS_SOURCE_SNAPSHOT_LIMITS.maxFiles, 500);
  assert.equal(JARVIS_SOURCE_SNAPSHOT_LIMITS.maxTotalBytes, 10_000_000);
  assert.equal(JARVIS_SOURCE_SNAPSHOT_LIMITS.concurrency, 4);
});
