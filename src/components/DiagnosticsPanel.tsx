import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, X, BrainCircuit, ShieldAlert } from 'lucide-react';
import { runtimeDiagnostics } from '../core/runtimeDiagnostics';
import {
  type SelfImprovementFinding,
  type SelfImprovementReport,
  type SelfImprovementValidator,
} from '../core/selfImprovementEngine';
import { configureSelfImprovement, runSelfImprovement } from '../core/selfImprovementRuntime';
import type { CodingLabProposalReview, CodingLabSourceFile } from '../core/codingLabApproval';

interface DiagnosticsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  language: string;
}

const API_BASE_URL = 'https://mruneel-core-api.onrender.com';

/**
 * Diagnostics and proposal-only self-improvement review.
 * This panel never executes tests, applies patches, or changes repository files.
 */
export function DiagnosticsPanel({ isOpen, onClose, language }: DiagnosticsPanelProps) {
  const [findings, setFindings] = useState<SelfImprovementFinding[]>([]);
  const [loading, setLoading] = useState(false);
  const [improving, setImproving] = useState(false);
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [report, setReport] = useState<SelfImprovementReport | null>(null);
  const [sandboxPlans, setSandboxPlans] = useState<Record<string, { planHash?: string; sourceRef?: string; error?: string }>>({});

  const isMarathi = language === 'mr-IN';
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    setReport(null);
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

  const prepareImprovements = useCallback(async () => {
    setImproving(true);
    setError('');
    setReport(null);
    setSandboxPlans({});
    const validator: SelfImprovementValidator = {
      validate: async () => {
        throw new Error('Sandbox validator is not connected. No tests were executed.');
      },
    };
    const dispose = configureSelfImprovement({
      diagnostics: runtimeDiagnostics,
      sources: {
        read: async (paths: string[]): Promise<{ ref: string; files: CodingLabSourceFile[] }> => {
          const response = await fetch(`${API_BASE_URL}/api/coding/repo-files`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(60000),
            body: JSON.stringify({ paths }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Reviewed repository source could not be read.');
          if (!Array.isArray(data.files) || data.readOnly !== true || typeof data.ref !== 'string') {
            throw new Error('Repository source response was incomplete or not marked read-only.');
          }
          return { ref: data.ref, files: data.files as CodingLabSourceFile[] };
        },
      },
      proposer: {
        propose: async ({ finding, sourceFiles, previousValidationErrors, revision }) => {
          const task = [
            'Prepare a minimal, review-only code proposal for this MRUNEEL diagnostic finding.',
            'Do not claim to execute tests or apply changes. Return a valid unified diff only for supplied files.',
            `Finding: ${finding.title}`,
            `Severity: ${finding.severity}`,
            `Evidence: ${finding.evidence}`,
            `Revision: ${revision}`,
            previousValidationErrors.length ? `Previous structural errors: ${previousValidationErrors.join('; ')}` : '',
          ].filter(Boolean).join('\n');
          const response = await fetch(`${API_BASE_URL}/api/coding/plan`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(60000),
            body: JSON.stringify({ task, files: sourceFiles }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'AI proposal service failed.');
          if (!data.proposal || typeof data.proposal !== 'object') throw new Error('AI returned no structured proposal.');
          return data.proposal as CodingLabProposalReview;
        },
      },
      validator,
    });
    try {
      const result = await runSelfImprovement();
      if (result.available === false) throw new Error(result.reason);
      setReport(result.report);
      const planCandidates = result.report.proposals
        .filter(item => item.status === 'awaiting_sandbox_approval' && item.proposal)
        .slice(0, 5);
      const planResults = await Promise.all(planCandidates.map(async item => {
        try {
          const response = await fetch(API_BASE_URL + '/api/coding/sandbox-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(60000),
            body: JSON.stringify({ proposal: item.proposal, sourceRef: item.sourceRef }),
          });
          const data = await response.json();
          if (!response.ok || data.valid !== true || typeof data.planHash !== 'string' || data.executionEnabled !== false || data.readOnly !== true) {
            throw new Error(data.error || 'Exact sandbox review plan is not available.');
          }
          return [item.finding.id, { planHash: data.planHash, sourceRef: data.sourceRef }] as const;
        } catch (cause) {
          return [item.finding.id, { error: cause instanceof Error ? cause.message : 'Sandbox plan review failed.' }] as const;
        }
      }));
      setSandboxPlans(Object.fromEntries(planResults));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Self-improvement proposal failed.');
    } finally {
      dispose();
      setImproving(false);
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
                {isMarathi ? 'तपासणी • AI प्रस्ताव • मंजुरीशिवाय बदल नाही' : 'DIAGNOSTICS • AI PROPOSALS • NO UNAPPROVED CHANGES'}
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
            <button onClick={() => void refresh()} disabled={loading || improving} className="flex shrink-0 items-center gap-2 rounded-lg border border-sky-400/40 px-3 py-2 text-xs text-sky-200 disabled:opacity-50">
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

          <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-slate-950/70 p-3">
            <div className="flex items-center gap-2 text-cyan-200"><BrainCircuit className="h-4 w-4"/><p className="text-xs font-semibold">{isMarathi ? 'स्वतःमध्ये सुधारणा' : 'SELF-IMPROVEMENT'}</p></div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              {isMarathi
                ? 'AI उपलब्ध समस्यांसाठी source वाचून सुरक्षित code proposal तयार करेल. या टप्प्यात फक्त प्रस्ताव तयार होतो; Sandbox tests, file बदल, commit किंवा deploy होत नाही.'
                : 'AI can read affected source files and prepare a structurally checked code proposal. This step does not run Sandbox tests, edit files, commit, or deploy.'}
            </p>
            <button onClick={() => void prepareImprovements()} disabled={improving || loading || findings.length === 0} className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-400/50 bg-cyan-950/40 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-40">
              {improving ? <RefreshCw className="h-4 w-4 animate-spin"/> : <BrainCircuit className="h-4 w-4"/>}
              {improving ? (isMarathi ? 'AI प्रस्ताव तयार करत आहे…' : 'Preparing AI proposals…') : (isMarathi ? 'AI कडून सुधारणा प्रस्ताव तयार कर' : 'Generate AI improvement proposals')}
            </button>
            {report && <div className="space-y-2 border-t border-slate-700 pt-2">
              <p className="text-xs font-semibold text-cyan-100">{isMarathi ? `${report.findingsScanned} तपासण्या • ${report.proposals.length} प्रस्ताव` : `${report.findingsScanned} findings scanned • ${report.proposals.length} proposals`}</p>
              {report.proposals.map((item, index) => (
                <article key={item.finding.id + index} className="rounded-lg border border-slate-700 bg-black/30 p-2">
                  <p className="text-xs font-semibold text-amber-100">{item.finding.title}</p>
                  <p className="mt-1 text-[10px] text-cyan-200">{item.status.replaceAll('_', ' ')}</p>
                  {item.proposal?.summary && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-300">{item.proposal.summary}</p>}
                  {!!item.proposal?.filesToChange?.length && <p className="mt-1 break-all text-[10px] text-sky-300">{item.proposal.filesToChange.join(' • ')}</p>}
                  {!!item.errors.length && <p className="mt-2 text-[10px] text-red-300">{item.errors.join(' • ')}</p>}
                  {item.status === 'awaiting_sandbox_approval' && <div className="mt-2 space-y-1">
                    <p className="flex items-start gap-1 text-[10px] text-amber-200"><ShieldAlert className="h-3 w-3 shrink-0"/> {isMarathi ? 'प्रस्ताव तयार आहे; अचूक Sandbox plan review तयार होत आहे. Execution बंद आहे.' : 'Proposal ready; preparing exact Sandbox plan review. Execution remains disabled.'}</p>
                    {sandboxPlans[item.finding.id]?.planHash && <div className="rounded bg-slate-900 p-2">
                      <p className="text-[9px] uppercase tracking-wider text-emerald-300">{isMarathi ? 'Review hash तयार' : 'Review hash generated'}</p>
                      <p className="mt-1 break-all font-mono text-[9px] text-slate-300">{sandboxPlans[item.finding.id]?.planHash}</p>
                      <p className="mt-1 text-[9px] text-slate-500">Ref: {sandboxPlans[item.finding.id]?.sourceRef}</p>
                    </div>}
                    {sandboxPlans[item.finding.id]?.error && <p className="text-[10px] text-amber-300">{isMarathi ? 'Sandbox plan review उपलब्ध नाही: ' : 'Sandbox plan review unavailable: '}{sandboxPlans[item.finding.id]?.error}</p>}
                  </div>}
                </article>
              ))}
            </div>}
          </div>

          <p className="border-t border-slate-700/60 pt-3 text-[10px] leading-relaxed text-slate-500">
            {isMarathi
              ? 'सुरक्षा: AI प्रस्ताव आपोआप लागू होत नाही. Sandbox isolation, network बंद, cleanup आणि exact plan hash मंजुरी पूर्ण होईपर्यंत कोणतीही test execution किंवा code बदल होत नाही.'
              : 'Safety: AI proposals are never auto-applied. No test execution or code changes occur until Sandbox isolation, network denial, cleanup, and exact plan-hash approval are implemented.'}
          </p>
        </div>
      </section>
    </div>
  );
}
