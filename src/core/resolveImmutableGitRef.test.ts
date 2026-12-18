import test from "node:test";
import assert from "node:assert/strict";
import { resolveImmutableGitRef } from "./resolveImmutableGitRef";

const sha = "a".repeat(40);

test("resolves a branch ref to a validated immutable commit SHA", async () => {
  let requested = "";
  const result = await resolveImmutableGitRef("owner/repo", "feature/test", async (input) => {
    requested = String(input);
    return new Response(JSON.stringify({ sha }), { status: 200 });
  });
  assert.equal(result, sha);
  assert.match(requested, /commits\/feature%2Ftest$/);
});

test("rejects provider errors and malformed commit responses", async () => {
  await assert.rejects(
    resolveImmutableGitRef("owner/repo", "main", async () => new Response("not found", { status: 404 })),
    /Unable to resolve/,
  );
  await assert.rejects(
    resolveImmutableGitRef("owner/repo", "main", async () => new Response(JSON.stringify({ sha: "main" }), { status: 200 })),
    /invalid immutable commit SHA/,
  );
});

test("rejects malformed repository and unsafe refs before making a request", async () => {
  let called = false;
  const fakeFetch: typeof fetch = async () => {
    called = true;
    return new Response(JSON.stringify({ sha }), { status: 200 });
  };
  await assert.rejects(resolveImmutableGitRef("../repo", "main", fakeFetch), /owner\/name/);
  await assert.rejects(resolveImmutableGitRef("owner/repo", "../main", fakeFetch), /ref is invalid/);
  assert.equal(called, false);
});
