import { SelfDiagnosticsRegistry } from "./selfDiagnostics";

export const runtimeDiagnostics = new SelfDiagnosticsRegistry();

export interface RuntimeErrorTarget {
  addEventListener(type: "error" | "unhandledrejection", listener: (event: any) => void): void;
  removeEventListener(type: "error" | "unhandledrejection", listener: (event: any) => void): void;
}

function safeMessage(value: unknown): string {
  const raw = value instanceof Error ? value.message : typeof value === "string" ? value : "Unknown runtime error";
  // Avoid storing URLs, query strings, tokens, or long payloads in diagnostics.
  return raw.replace(/https?:\/\/\S+/gi, "[url]").replace(/[?&](?:token|key|password|secret)=[^&\s]*/gi, "[redacted]").slice(0, 240);
}

/** Captures uncaught frontend errors in memory only; it does not upload or auto-fix them. */
export function installRuntimeDiagnostics(target: RuntimeErrorTarget): () => void {
  const onError = (event: any) => {
    runtimeDiagnostics.reportFailure({
      id: "frontend-runtime-error",
      title: "Frontend runtime error",
      severity: "high",
      evidence: safeMessage(event?.error ?? event?.message),
      affectedFiles: ["src/App.tsx"],
    });
  };
  const onRejection = (event: any) => {
    runtimeDiagnostics.reportFailure({
      id: "frontend-unhandled-rejection",
      title: "Unhandled asynchronous error",
      severity: "medium",
      evidence: safeMessage(event?.reason),
      affectedFiles: ["src/App.tsx"],
    });
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  return () => {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  };
}
