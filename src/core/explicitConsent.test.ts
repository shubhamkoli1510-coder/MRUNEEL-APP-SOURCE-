import test from "node:test";
import assert from "node:assert/strict";
import { formatCloudConsentPrompt, requestExplicitCloudConsent } from "./explicitConsent";

test("denial blocks cloud request and does not persist approval", () => {
  let calls = 0;
  const decide = () => { calls += 1; return false; };
  assert.equal(requestExplicitCloudConsent({ provider: "Gemini", purpose: "answer", endpoint: "/chat", categories: ["user_message"], preview: "hello" }, decide), false);
  assert.equal(requestExplicitCloudConsent({ provider: "Gemini", purpose: "answer", endpoint: "/chat", categories: ["user_message"], preview: "again" }, decide), false);
  assert.equal(calls, 2);
});

test("approval applies only to the current request", () => {
  const seen: string[] = [];
  const allowed = requestExplicitCloudConsent({ provider: "Gemini", purpose: "research", endpoint: "/research", categories: ["user_message", "device_telemetry", "user_message"], preview: "weather" }, request => { seen.push(...request.categories); return true; });
  assert.equal(allowed, true);
  assert.deepEqual(seen, ["user_message", "device_telemetry"]);
});

test("invalid request fails closed", () => {
  assert.equal(requestExplicitCloudConsent({ provider: "", purpose: "x", endpoint: "/x", categories: ["user_message"], preview: "" }, () => true), false);
  assert.equal(requestExplicitCloudConsent({ provider: "Gemini", purpose: "x", endpoint: "/x", categories: [], preview: "" }, () => true), false);
});

test("prompt names the data categories and one-request scope", () => {
  const prompt = formatCloudConsentPrompt({ provider: "Gemini", purpose: "answer", endpoint: "/chat", categories: ["user_message", "personal_memory"], preview: "test" });
  assert.match(prompt, /तुझा सध्याचा प्रश्न/);
  assert.match(prompt, /वैयक्तिक memory/);
  assert.match(prompt, /एका request/);
});

test("consent preview shows the exact personal-memory payload", () => {
  const prompt = formatCloudConsentPrompt({
    provider: "MRUNEEL Core",
    purpose: "answer",
    endpoint: "/chat",
    categories: ["user_message", "personal_memory"],
    preview: JSON.stringify({ personalMemories: "- favourite language: Marathi" }),
  });
  assert.match(prompt, /favourite language: Marathi/);
  assert.doesNotMatch(prompt, /personalMemoryIncluded/);
});

test("long consent preview is explicitly marked as truncated", () => {
  const prompt = formatCloudConsentPrompt({
    provider: "MRUNEEL Core",
    purpose: "answer",
    endpoint: "/chat",
    categories: ["user_message"],
    preview: "x".repeat(3600),
  });
  assert.match(prompt, /Preview truncated/);
});
