import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createSandboxSnapshotManifest, verifySandboxSnapshotManifest } from "./sandboxSnapshotManifest";
import type { ImmutableRepositorySnapshot, ImmutableRepositorySnapshotFile } from "./immutableGitRepositorySnapshot";

function file(path: string, bytes: Uint8Array): ImmutableRepositorySnapshotFile {
  return {
    path,
    bytes,
    byteLength: bytes.byteLength,
    gitBlobSha: createHash("sha1").update("blob " + bytes.byteLength + "\0", "utf8").update(bytes).digest("hex"),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

function snapshot(files: ImmutableRepositorySnapshotFile[]): ImmutableRepositorySnapshot {
  const repository = "owner/repo";
  const commitSha = "a".repeat(40);
  const treeSha = "b".repeat(40);
  const manifestSha256 = createHash("sha256").update(JSON.stringify({
    repository, commitSha, treeSha,
    files: files.map(({ path, byteLength, sha256, gitBlobSha }) => ({
      path, gitBlobSha, byteLength, sha256,
    })),
  }), "utf8").digest("hex");
  return {
    repository, commitSha, treeSha, files,
    totalBytes: files.reduce((sum, item) => sum + item.byteLength, 0),
    manifestSha256,
  };
}

test("preserves binary bytes through base64 and creates a deterministic manifest hash", () => {
  const files = [
    file("package.json", new TextEncoder().encode('{"name":"jarvis"}')),
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
    file("public/icon.png", new Uint8Array([0, 255, 1, 128, 13])),
    file("src/core/main.ts", new TextEncoder().encode("export const ok = true;")),
  ];
  const input = snapshot(files);
  const first = createSandboxSnapshotManifest(input);
  const second = createSandboxSnapshotManifest(input);
  assert.equal(first.manifestSha256, second.manifestSha256);
  assert.match(first.manifestSha256, /^[a-f0-9]{64}$/);
  const image = first.files.find(item => item.path === "public/icon.png")!;
  assert.equal(image.encoding, "base64");
  assert.deepEqual([...Buffer.from(image.content, "base64")], [0, 255, 1, 128, 13]);
  assert.equal(first.totalBytes, input.totalBytes);
});

test("rejects altered file bytes even when supplied metadata is unchanged", () => {
  const good = file("package.json", new TextEncoder().encode("{}"));
  const changed = { ...good, bytes: new TextEncoder().encode('{"bad":true}') };
  const input = snapshot([
    changed,
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
  ]);
  assert.throws(() => createSandboxSnapshotManifest(input), /integrity check failed/);
});

test("rejects missing lockfiles, traversal paths, duplicate paths and oversized files", () => {
  assert.throws(() => createSandboxSnapshotManifest(snapshot([
    file("package.json", new TextEncoder().encode("{}")),
  ])), /package.json and package-lock.json/);
  assert.throws(() => createSandboxSnapshotManifest(snapshot([
    file("package.json", new TextEncoder().encode("{}")),
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
    file("src/../secret", new Uint8Array([1])),
  ])), /unsafe file path/);
  const duplicate = file("package.json", new TextEncoder().encode("{}"));
  assert.throws(() => createSandboxSnapshotManifest(snapshot([
    duplicate, duplicate,
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
  ])), /duplicate file paths/);
  assert.throws(() => createSandboxSnapshotManifest(snapshot([
    file("package.json", new Uint8Array(1_000_001)),
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
  ])), /per-file transfer limit/);
});

test("rejects snapshots exceeding the aggregate byte budget", () => {
  const files = [
    file("package.json", new Uint8Array(5_000_000)),
    file("package-lock.json", new Uint8Array(5_000_001)),
  ];
  assert.throws(() => createSandboxSnapshotManifest(snapshot(files)), /aggregate|transfer limits/);
});

test("rejects a source inventory hash that does not bind the complete file list", () => {
  const valid = snapshot([
    file("package.json", new TextEncoder().encode("{}")),
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
  ]);
  assert.throws(() => createSandboxSnapshotManifest({
    ...valid,
    manifestSha256: "f".repeat(64),
  }), /manifest hash does not match/);
});

test("rejects unapproved Android paths and protected files", () => {
  const base = [
    file("package.json", new TextEncoder().encode("{}")),
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
  ];
  for (const unsafe of [
    file("android/app/release/signing.keystore", new Uint8Array([1, 2])),
    file("public/.env.production", new TextEncoder().encode("SECRET=x")),
    file("android/unexpected.gradle", new TextEncoder().encode("unsafe")),
  ]) {
    assert.throws(() => createSandboxSnapshotManifest(snapshot([...base, unsafe])), /unsafe file path/);
  }
});

test("revalidates base64 payloads and rejects manifest tampering", () => {
  const valid = createSandboxSnapshotManifest(snapshot([
    file("package.json", new TextEncoder().encode("{}")),
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
  ]));
  assert.equal(verifySandboxSnapshotManifest(valid), true);
  assert.equal(verifySandboxSnapshotManifest({
    ...valid,
    files: valid.files.map((item, index) => index === 0 ? { ...item, content: "e30=" } : item),
  }), false);
  assert.equal(verifySandboxSnapshotManifest({
    ...valid,
    manifestSha256: "0".repeat(64),
  }), false);
});

test("rejects credential-like material and empty package metadata", () => {
  const files = [
    file("package.json", new TextEncoder().encode("{}")),
    file("package-lock.json", new TextEncoder().encode('{"lockfileVersion":3}')),
    file("src/core/credential.ts", new TextEncoder().encode('const key = "AIza' + "A".repeat(35) + '";')),
  ];
  assert.throws(() => createSandboxSnapshotManifest(snapshot(files)), /credential-like material/);
  const emptyLock = snapshot([
    file("package.json", new TextEncoder().encode("{}")),
    file("package-lock.json", new Uint8Array()),
  ]);
  assert.equal(verifySandboxSnapshotManifest(createSandboxSnapshotManifest({
    ...emptyLock,
    files: emptyLock.files.map(item => item.path === "package-lock.json"
      ? { ...item, bytes: new TextEncoder().encode("{}"), byteLength: 2,
          gitBlobSha: createHash("sha1").update("blob 2\\0", "utf8").update("{}").digest("hex"),
          sha256: createHash("sha256").update("{}").digest("hex") }
      : item),
  })), false);
});
