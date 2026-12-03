import test from "node:test";
import assert from "node:assert/strict";
import { isCloudMemoryConfigured } from "./supabaseCloudMemory";

test("cloud memory config remains disabled unless both public settings exist", () => {
  assert.equal(isCloudMemoryConfigured(), false);
});
