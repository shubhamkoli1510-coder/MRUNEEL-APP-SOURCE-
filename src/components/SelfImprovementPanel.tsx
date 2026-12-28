import React, { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, ShieldCheck, X } from 'lucide-react';

interface Readiness {
  assistant: string;
  engine: string;
  planningRoute: boolean;
  planningRouteRequiresAuthentication?: boolean;
  authenticationConfigured?: boolean;
  sourceSnapshot: boolean;
  sandboxConfigured: boolean;
  sandboxExecutionEnabled: boolean;
  automaticCodeApplication: boolean;
  approvalRequired: boolean;
  limitations: string[];
}

interface SelfImprovementPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

const API_BASE_URL = 'https://mruneel-core-api.onrender.com';

export function SelfImprovementPanel({ isOpen, onClose }: SelfImprovementPanelProps) {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/self-improvement/readiness`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}. The updated API may not be deployed yet.`);
      const data = await response.json() as Readiness;
      if (data.assistant !== 'JARVIS' || data.engine !== 'guarded-self-improvement') {
        throw new Error('Unexpected readiness response; refusing to show an unverified status.');
      }
      setReadiness(data);
    } catch (cause) {
      setReadiness(null);
      setError(cause instanceof Error ? cause.message : 'Could not read JARVIS self-improvement status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) void refresh();
  }, [isOpen, refresh]);

  if (!isOpen) return null;

  const status = (value: boolean) => value ? 'Configured' : 'Not connected';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="self-improvement-title">
      <section className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-sky-400/30 bg-slate-950 p-5 text-slate-100 shadow-2xl">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Activity className="h-6 w-6 text-sky-300" />
            <div>
              <h2 id="self-improvement-title" className="text-lg font-semibold tracking-wide">JARVIS SELF-IMPROVEMENT</h2>
              <p className="text-xs text-slate-400">Diagnostics • Proposals • Safe validation</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close self-improvement panel" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"><X size={18} /></button>
        </header>

        <div className="mb-4 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-sm text-amber-100">
          This panel reports backend readiness only. It does not claim that JARVIS is autonomously learning, editing its code, or applying changes.
        </div>

        <div className="mb-4 flex items-center justify-between">
          <span className="text-sm text-slate-300">Backend readiness</span>
          <button onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-sky-400/30 px-3 py-2 text-xs text-sky-200 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {loading && <p className="py-4 text-sm text-slate-400">Checking the JARVIS backend…</p>}
        {error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/5 p-3 text-sm text-rose-200">{error}</p>}

        {readiness && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {[
                ['Planning API', readiness.planningRoute],
                ['Supabase auth configured', Boolean(readiness.authenticationConfigured)],
                ['Planning requires sign-in', Boolean(readiness.planningRouteRequiresAuthentication)],
                ['Immutable source access', readiness.sourceSnapshot],
                ['Sandbox configured', readiness.sandboxConfigured],
                ['Sandbox execution', readiness.sandboxExecutionEnabled],
                ['Automatic code application', readiness.automaticCodeApplication],
                ['Approval required', readiness.approvalRequired],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg border border-slate-700 bg-slate-900/80 p-3">
                  <div className="mb-1 text-xs text-slate-400">{label}</div>
                  <div className={`text-sm font-medium ${value ? 'text-emerald-300' : 'text-amber-300'}`}>{status(Boolean(value))}</div>
                </div>
              ))}
            </div>
            {readiness.limitations?.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-2 text-sm font-semibold text-slate-200">Remaining integration work</h3>
                <ul className="list-disc space-y-1 pl-5 text-xs text-slate-400">
                  {readiness.limitations.map((item, index) => <li key={index}>{item}</li>)}
                </ul>
              </div>
            )}
            <p className="mt-4 flex items-center gap-2 text-xs text-slate-400"><ShieldCheck size={14} className="text-emerald-300" /> Sensitive actions and code application remain approval-gated.</p>
          </>
        )}

        <button onClick={onClose} className="mt-5 w-full rounded-xl bg-sky-500/15 px-4 py-3 text-sm font-semibold text-sky-100 hover:bg-sky-500/25">Close</button>
      </section>
    </div>
  );
}
