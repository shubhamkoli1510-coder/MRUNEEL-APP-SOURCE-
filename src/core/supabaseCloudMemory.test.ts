import test from "node:test";
import assert from "node:assert/strict";
import { isCloudMemoryConfigured } from "./supabaseCloudMemory";

test("cloud memory config remains disabled unless both public settings exist", () => {
  assert.equal(isCloudMemoryConfigured(), false);
});


test("cloud memory parser accepts only preference/routine rows and splits key/value safely", async () => {
  const { parseCloudMemoryRows } = await import("./supabaseCloudMemory");
  const parsed = parseCloudMemoryRows([
    { id: "1", memory_text: "language: Marathi: Kolhapuri", category: "preference" },
    { id: "2", memory_text: "morning: walk", category: "routine" },
    { id: "3", memory_text: "phone: 123", category: "personal" },
    { id: "4", memory_text: "invalid", category: "routine" },
    null,
  ]);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].memory_text, "language: Marathi: Kolhapuri");
  assert.equal(parsed[1].category, "routine");
});
