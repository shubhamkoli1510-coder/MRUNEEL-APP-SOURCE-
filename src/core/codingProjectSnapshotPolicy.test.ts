import test from "node:test";
import assert from "node:assert/strict";
import {
  validateCodingProjectSnapshot,
  CODING_PROJECT_SNAPSHOT_MAX_FILE_CHARACTERS,
  CODING_PROJECT_SNAPSHOT_MAX_TOTAL_CHARACTERS,
} from "./codingProjectSnapshotPolicy";

const paths = ["package.json", "package-lock.json"];
const files = [
  { path: "package.json", content: JSON.stringify({ name: "mruneel", scripts: { test: "node --test" } }) },
  { path: "package-lock.json", content: JSON.stringify({ name: "mruneel", lockfileVersion: 3, packages: {} }) },
];

test("accepts exact package and lockfile snapshots and returns SHA-256 digests", () => {
  const result = validateCodingProjectSnapshot(paths, files);
  assert.equal(result.valid, true, result.errors.join("; "));
  assert.equal(result.digests.length, 2);
  assert.match(result.digests[0].sha256, /^[a-f0-9]{64}$/);
});

test("rejects missing, duplicate, unrequested, and unsafe paths", () => {
  assert.equal(validateCodingProjectSnapshot(["package.json"], files.slice(0, 1)).valid, false);
  assert.equal(validateCodingProjectSnapshot([...paths, "package.json"], files).valid, false);
  assert.equal(validateCodingProjectSnapshot([...paths, "../.env"], files).valid, false);
  assert.equal(validateCodingProjectSnapshot(paths, [...files, files[0]]).valid, false);
});

test("rejects invalid JSON and lockfiles without a lockfileVersion", () => {
  assert.equal(validateCodingProjectSnapshot(paths, [
    { path: "package.json", content: "not json" }, files[1],
  ]).valid, false);
  assert.equal(validateCodingProjectSnapshot(paths, [
    files[0], { path: "package-lock.json", content: JSON.stringify({ packages: {} }) },
  ]).valid, false);
});

test("enforces per-file and aggregate size limits", () => {
  const tooLarge = validateCodingProjectSnapshot(paths, [
    files[0],
    { path: "package-lock.json", content: "x".repeat(CODING_PROJECT_SNAPSHOT_MAX_FILE_CHARACTERS + 1) },
  ]);
  assert.equal(tooLarge.valid, false);
  const aggregatePaths = ["package.json", "package-lock.json", "tsconfig.json"];
  const aggregate = validateCodingProjectSnapshot(aggregatePaths, [
    { path: "package.json", content: " ".repeat(100_000) },
    { path: "package-lock.json", content: " ".repeat(100_000) },
    { path: "tsconfig.json", content: " ".repeat(CODING_PROJECT_SNAPSHOT_MAX_TOTAL_CHARACTERS - 199_999) },
  ]);
  assert.equal(aggregate.valid, false);
});

test("rejects incomplete response sets and non-JSON optional files are allowed", () => {
  assert.equal(validateCodingProjectSnapshot(paths, files.slice(0, 1)).valid, false);
  const optional = validateCodingProjectSnapshot(
    [...paths, "vite.config.ts"],
    [...files, { path: "vite.config.ts", content: "export default {};" }],
  );
  assert.equal(optional.valid, true, optional.errors.join("; "));
});
