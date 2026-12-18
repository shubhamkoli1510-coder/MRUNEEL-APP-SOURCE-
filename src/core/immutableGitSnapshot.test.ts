import test from "node:test";
import assert from "node:assert/strict";
import { fetchImmutableGitSnapshot } from "./immutableGitSnapshot";

const sha = "b".repeat(40);

test("resolves a mutable ref once and fetches every requested file at the same immutable SHA", async () => {
  const requestedUrls: string[] = [];
  let resolutionCalls = 0;
  const fakeFetch: typeof fetch = async input => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.includes("/commits/")) {
      resolutionCalls += 1;
      return new Response(JSON.stringify({ sha }), { status: 200 });
    }
    if (url.includes("/contents/src%2Fcore%2Fengine.ts")) return new Response("export const engine = true;", { status: 200 });
    if (url.includes("/contents/package.json")) return new Response('{"name":"mruneel"}', { status: 200 });
    if (url.includes("/contents/package-lock.json")) return new Response('{"lockfileVersion":3}', { status: 200 });
    return new Response("not found", { status: 404 });
  };
  const result = await fetchImmutableGitSnapshot("owner/repo", "feature/work", [
    { path: "src/core/engine.ts", maxCharacters: 20000 },
    { path: "package.json", maxCharacters: 200000 },
    { path: "package-lock.json", maxCharacters: 200000 },
  ], fakeFetch);
  assert.equal(resolutionCalls, 1);
  assert.equal(result.ref, sha);
  assert.equal(result.files.length, 3);
  const contentRequests = requestedUrls.filter(url => url.includes("/contents/"));
  assert.equal(contentRequests.length, 3);
  for (const url of contentRequests) assert.ok(url.endsWith(`?ref=${sha}`), url);
});

test("rejects duplicate paths before resolving or fetching", async () => {
  let called = false;
  const fakeFetch: typeof fetch = async () => { called = true; return new Response("", { status: 200 }); };
  await assert.rejects(fetchImmutableGitSnapshot("owner/repo", "main", [
    { path: "package.json", maxCharacters: 100 },
    { path: "package.json", maxCharacters: 100 },
  ], fakeFetch), /Duplicate/);
  assert.equal(called, false);
});

test("rejects missing, oversized, and failed source files", async () => {
  const shaResolver = async () => sha;
  await assert.rejects(fetchImmutableGitSnapshot("owner/repo", "main", [
    { path: "a.ts", maxCharacters: 2 },
  ], async () => new Response("long", { status: 200 }), shaResolver), /exceeds/);
  await assert.rejects(fetchImmutableGitSnapshot("owner/repo", "main", [
    { path: "a.ts", maxCharacters: 20 },
  ], async () => new Response("missing", { status: 404 }), shaResolver), /Unable to retrieve/);
});
