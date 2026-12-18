import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { runtimeDiagnostics } from '../core/runtimeDiagnostics';
import type { SelfImprovementFinding } from '../core/selfImprovementEngine';

interface DiagnosticsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  language: string;
}

/**
 * Read-only diagnostics viewer. It reports registered checks and runtime
 * failures; it does not generate patches or change application files.
 */
export function DiagnosticsPanel({ isOpen, onClose, language }: DiagnosticsPanelProps) {
  const [findings, setFindings] = useState<SelfImprovementFinding[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  const [error, setError] = useState('');

  const isMarathi = language === 'mr-IN';
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await runtimeDiagnostics.collect();
      setFindings(result);
      setLastChecked(Date.now());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Diagnostic scan failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) void refresh();
  }, [isOpen, refresh]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-3">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="jarvis-diagnostics-title"
        className="w-full max-w-lg max-h-[85vh] overflow-hidden rounded-2xl border border-sky-500/40 bg-[#061326] shadow-[0_0_40px_rgba(14,165,233,0.18)]"
      >
        <header className="flex items-center justify-between border-b border-sky-500/20 px-4 py-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-sky-400" />
            <div>
              <h2 id="jarvis-diagnostics-title" className="font-mono text-sm tracking-wider text-sky-200">
                {isMarathi ? 'JARVIS सिस्टम तपासणी' : 'JARVIS SYSTEM DIAGNOSTICS'}
              </h2>
              <p className="text-[10px] text-slate-400">
                {isMarathi ? 'फक्त वाचन • कोणताही बदल लागू होत नाही' : 'READ ONLY • NO CHANGES APPLIED'}
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close diagnostics" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="max-h-[calc(85vh-64px)] space-y-3 overflow-y-auto p-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/20 bg-slate-950/60 p-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-sky-100">
                {findings.length === 0
                  ? (isMarathi ? 'सध्या नोंदवलेली समस्या नाही' : 'No active findings reported')
                  : (isMarathi ? `${findings.length} समस्या आढळल्या` : `${findings.length} finding(s) detected`)}
              </p>
              <p className="mt-1 text-[10px] text-slate-400">
                {lastChecked
                  ? (isMarathi ? `शेवटची तपासणी: ${new Date(lastChecked).toLocaleTimeString()}` : `Last scan: ${new Date(lastChecked).toLocaleTimeString()}`)
                  : (isMarathi ? 'तपासणी बाकी' : 'Scan pending')}
              </p>
            </div>
            <button
              onClick={() => void refresh()}
              disabled={loading}
              className="flex shrink-0 items-center gap-2 rounded-lg border border-sky-400/40 px-3 py-2 text-xs text-sky-200 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {isMarathi ? 'पुन्हा तपासा' : 'Rescan'}
            </button>
          </div>

          {loading && <p className="text-center text-xs text-sky-300">{isMarathi ? 'तपासणी सुरू आहे…' : 'Running read-only checks…'}</p>}
          {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">{error}</p>}

          {!loading && !error && findings.length === 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <p className="text-xs leading-relaxed text-emerald-100">
                {isMarathi
                  ? 'नोंदवलेल्या तपासण्यांमध्ये सध्या समस्या आढळली नाही. याचा अर्थ प्रत्येक फोन सुविधा पूर्णपणे तपासली गेली आहे असा नाही.'
                  : 'No issue was reported by the currently registered checks. This does not mean every phone feature has been fully tested.'}
              </p>
            </div>
          )}

          {findings.map(finding => (
            <article key={finding.id} className="rounded-xl border border-amber-500/25 bg-slate-950/70 p-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-amber-100">{finding.title}</h3>
                    <span className="rounded bg-amber-500/10 px-2 py-0.5 text-[9px] uppercase tracking-wider text-amber-300">{finding.severity}</span>
                  </div>
                  <p className="mt-2 break-words text-xs leading-relaxed text-slate-300">{finding.evidence}</p>
                  <p className="mt-2 text-[10px] text-sky-300/80">{finding.affectedFiles.join(' • ')}</p>
                </div>
              </div>
            </article>
          ))}

          <p className="border-t border-slate-700/60 pt-3 text-[10px] leading-relaxed text-slate-500">
            {isMarathi
              ? 'सुरक्षा: ही स्क्रीन फक्त तपासणी दाखवते. AI दुरुस्ती, फाइल बदल, commit किंवा deployment येथे होत नाही.'
              : 'Safety: this screen only displays diagnostics. AI fixes, file edits, commits, and deployments are not performed here.'}
          </p>
        </div>
      </section>
    </div>
  );
}
