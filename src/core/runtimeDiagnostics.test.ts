import test from "node:test";
import assert from "node:assert/strict";
import { installRuntimeDiagnostics, runtimeDiagnostics } from "./runtimeDiagnostics";

test("captures uncaught runtime errors without uploading them", async () => {
  const listeners = new Map<string, (event: any) => void>();
  const target = {
    addEventListener(type: string, listener: (event: any) => void) { listeners.set(type, listener); },
    removeEventListener(type: string) { listeners.delete(type); },
  };
  const uninstall = installRuntimeDiagnostics(target);
  listeners.get("error")?.({ message: "UI crashed https://example.test/path?token=abc" });
  const findings = await runtimeDiagnostics.collect();
  assert.equal(findings[0].id, "frontend-runtime-error");
  assert.match(findings[0].evidence, /\[url\]/);
  assert.doesNotMatch(findings[0].evidence, /abc/);
  uninstall();
  assert.equal(listeners.size, 0);
});

test("captures unhandled promise rejections", async () => {
  const listeners = new Map<string, (event: any) => void>();
  const target = {
    addEventListener(type: string, listener: (event: any) => void) { listeners.set(type, listener); },
    removeEventListener(type: string) { listeners.delete(type); },
  };
  const uninstall = installRuntimeDiagnostics(target);
  listeners.get("unhandledrejection")?.({ reason: new Error("async failure") });
  const findings = await runtimeDiagnostics.collect();
  assert.ok(findings.some(item => item.id === "frontend-unhandled-rejection"));
  uninstall();
});
