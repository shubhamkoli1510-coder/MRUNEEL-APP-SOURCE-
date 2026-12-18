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
    if (url.includes("/contents/src/core/engine.ts")) return new Response("export const engine = true;", { status: 200 });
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


test("stops reading a source response as soon as its byte limit is exceeded", async () => {
  const shaResolver = async () => sha;
  await assert.rejects(fetchImmutableGitSnapshot("owner/repo", "main", [
    { path: "a.ts", maxCharacters: 3 },
  ], async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("1234"));
      controller.enqueue(new TextEncoder().encode("this chunk must not be needed"));
    },
  })), shaResolver), /exceeds its review size limit/);
});

test("rejects an oversized declared content length before consuming the body", async () => {
  const shaResolver = async () => sha;
  let consumed = false;
  const oversizedResponse = {
    ok: true,
    headers: { get: (name: string) => name.toLowerCase() === "content-length" ? "4" : null },
    body: {
      getReader: () => ({
        read: async () => { consumed = true; return { done: true, value: undefined }; },
        cancel: async () => undefined,
        releaseLock: () => undefined,
      }),
    },
  } as unknown as Response;
  await assert.rejects(fetchImmutableGitSnapshot("owner/repo", "main", [
    { path: "a.ts", maxCharacters: 3 },
  ], async () => oversizedResponse, shaResolver), /exceeds its review size limit/);
  assert.equal(consumed, false);
});
