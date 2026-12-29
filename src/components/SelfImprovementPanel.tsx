import React, { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, ShieldCheck, X, ScanSearch } from 'lucide-react';
import { jarvisCloudMemory } from '../utils/supabaseCloudMemory';

interface Readiness {
  assistant: string;
  engine: string;
  planningRoute: boolean;
  planningRouteRequiresAuthentication?: boolean;
  authenticationConfigured?: boolean;
  approvalChallengeRoutes?: boolean;
  selfImprovementScanRoute?: boolean;
  durableScanHistoryConfigured?: boolean;
  proposalEngineConfigured?: boolean;
  sourceSnapshot: boolean;
  sandboxConfigured: boolean;
  sandboxExecutionEnabled: boolean;
  automaticCodeApplication: boolean;
  approvalRequired: boolean;
  limitations: string[];
}

interface ScanResult {
  available: boolean;
  source?: { commitSha: string; branch: string };
  report?: {
    status: string;
    findingsScanned: number;
    proposals: Array<{
      finding: { title: string; severity: string; evidence: string };
      status: string;
      summary: string | null;
      filesToChange: string[];
      risks: string[];
      testsToRun: string[];
      unifiedDiff: string | null;
      errors: string[];
    }>;
  };
  message?: string;
  reason?: string;
  executionEnabled?: boolean;
}

interface ScanHistoryItem {
  id: string;
  sourceCommitSha: string;
  status: string;
  findingsScanned: number;
  proposalCount: number;
  startedAt: number;
  completedAt: number;
}

interface SandboxPlanResult {
  valid: boolean;
  approved: boolean;
  status: string;
  planHash: string;
  dependencyPlanHash: string;
  sourceRef: string;
  commands: string[];
  timeoutSeconds: number;
  networkPolicy: string;
  snapshotFileCount: number | null;
  snapshotTotalBytes: number | null;
  executionEnabled: false;
  sandboxCreated: false;
  commandsExecuted: false;
  filesModified: false;
  error?: string;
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
  const [account, setAccount] = useState(() => jarvisCloudMemory.getAccount());
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planResult, setPlanResult] = useState<SandboxPlanResult | null>(null);

  const loadHistory = useCallback(async () => {
    // Avoid a doomed token refresh/request when the user has not signed in.
    if (!jarvisCloudMemory.getAccount()) {
      setScanHistory([]);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const accessToken = await jarvisCloudMemory.getAccessToken();
      if (!accessToken) {
        setScanHistory([]);
        return;
      }
      const response = await fetch(API_BASE_URL + '/api/self-improvement/scan-history?limit=20', {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + accessToken },
      });
      const data = await response.json().catch(() => ({})) as { available?: boolean; history?: ScanHistoryItem[]; reason?: string };
      if (!response.ok || data.available !== true || !Array.isArray(data.history)) {
        throw new Error(data.reason || ('Scan history returned HTTP ' + response.status + '.'));
      }
      setScanHistory(data.history);
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : 'Could not load JARVIS scan history.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAccount(jarvisCloudMemory.getAccount());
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

  const prepareSandboxPlan = useCallback(async (proposal: { filesToChange: string[]; unifiedDiff: string }) => {
    setPlanLoading(true);
    setPlanError(null);
    setPlanResult(null);
    try {
      if (!scanResult?.source?.commitSha) throw new Error('Pinned scan commit is missing.');
      const accessToken = await jarvisCloudMemory.getAccessToken();
      if (!accessToken) throw new Error('JARVIS account sign-in is required.');
      const response = await fetch(API_BASE_URL + '/api/self-improvement/sandbox-plan', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + accessToken,
        },
        body: JSON.stringify({ sourceRef: scanResult.source.commitSha, proposal }),
      });
      const data = await response.json().catch(() => ({})) as SandboxPlanResult;
      if (!response.ok || data.valid !== true || !data.planHash) {
        throw new Error(data.error || ('Plan preparation returned HTTP ' + response.status + '.'));
      }
      setPlanResult(data);
    } catch (cause) {
      setPlanError(cause instanceof Error ? cause.message : 'JARVIS could not prepare a review-only plan.');
    } finally {
      setPlanLoading(false);
    }
  }, [scanResult]);

  const runScan = useCallback(async () => {
    setScanLoading(true);
    setScanError(null);
    setScanResult(null);
    try {
      const accessToken = await jarvisCloudMemory.getAccessToken();
      if (!accessToken) {
        setAccount(jarvisCloudMemory.getAccount());
        throw new Error('JARVIS account sign-in expired. Sign in again in Settings → Cloud Memory.');
      }
      const response = await fetch(`${API_BASE_URL}/api/self-improvement/scan`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => ({})) as ScanResult;
      if (!response.ok) throw new Error(data.reason || data.message || `Self-improvement scan returned HTTP ${response.status}. The updated backend may not be deployed yet.`);
      if (data.available !== true || !data.report) throw new Error(data.reason || 'JARVIS could not prepare a reviewable scan.');
      setScanResult(data);
      void loadHistory();
    } catch (cause) {
      setScanError(cause instanceof Error ? cause.message : 'JARVIS self-improvement scan failed.');
    } finally {
      setScanLoading(false);
      setAccount(jarvisCloudMemory.getAccount());
    }
  }, [loadHistory]);

  useEffect(() => {
    if (isOpen) { void refresh(); void loadHistory(); }
  }, [isOpen, refresh, loadHistory]);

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
              <p className="text-xs text-slate-400">Diagnostics • AI proposals • Approval-gated validation</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close self-improvement panel" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"><X size={18} /></button>
        </header>

        <div className="mb-4 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-sm text-amber-100">
          Scan फक्त source वाचतो आणि review साठी proposals तयार करतो. तो code बदलत नाही, commit करत नाही किंवा sandbox चालवत नाही.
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
                ['Approval storage API', Boolean(readiness.approvalChallengeRoutes)],
                ['Read-only scan API', Boolean(readiness.selfImprovementScanRoute)],
                ['Durable scan history', Boolean(readiness.durableScanHistoryConfigured)],
                ['AI + source access', Boolean(readiness.proposalEngineConfigured)],
                ['Sandbox configured', readiness.sandboxConfigured],
                ['Sandbox execution', readiness.sandboxExecutionEnabled],
                ['Automatic code application', readiness.automaticCodeApplication],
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
          </>
        )}

        <div className="mt-5 rounded-xl border border-sky-400/20 bg-slate-900/60 p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-sky-200"><ScanSearch size={16} /> Read-only self-improvement scan</div>
          {account ? (
            <p className="mb-3 text-xs text-slate-400">Signed in as {account.email}. Sign-in token is used only to verify your JARVIS API request; cloud memory sync consent is not required and no memories are uploaded.</p>
          ) : (
            <p className="mb-3 text-xs text-amber-300">आधी Settings मधील JARVIS Cloud Memory मध्ये sign in कर. फक्त account verification लागते; Cloud Memory Sync ON करण्याची गरज नाही.</p>
          )}
          <button onClick={() => void runScan()} disabled={scanLoading || !account || !readiness?.selfImprovementScanRoute || !readiness.proposalEngineConfigured} className="w-full rounded-lg bg-sky-500/20 px-3 py-3 text-sm font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-40">
            {scanLoading ? 'JARVIS source तपासत आहे…' : 'Run JARVIS self-improvement scan'}
          </button>
          {scanError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 p-3 text-xs text-rose-200">{scanError}</p>}
          {scanResult?.report && (
            <div className="mt-3 space-y-3">
              <p className="text-xs text-emerald-300">Scan complete • {scanResult.report.findingsScanned} findings • Commit {scanResult.source?.commitSha.slice(0, 8)}</p>
              {scanResult.report.proposals.length === 0 && <p className="text-xs text-slate-300">या scan मध्ये review करण्यासारखा सुरक्षित बदल सापडला नाही.</p>}
              {scanResult.report.proposals.map((proposal, index) => (
                <article key={`${proposal.finding.title}-${index}`} className="rounded-lg border border-slate-700 bg-black/30 p-3">
                  <div className="text-sm font-semibold text-slate-100">{proposal.finding.title}</div>
                  <div className="mt-1 text-[11px] uppercase tracking-wide text-amber-300">{proposal.finding.severity} • {proposal.status}</div>
                  <p className="mt-2 text-xs text-slate-400">{proposal.summary || proposal.finding.evidence}</p>
                  {proposal.filesToChange.length > 0 && <p className="mt-2 text-xs text-sky-200">Files: {proposal.filesToChange.join(', ')}</p>}
                  {proposal.risks.length > 0 && <p className="mt-2 text-xs text-amber-200">Risks: {proposal.risks.join(' • ')}</p>}
                  {proposal.unifiedDiff && <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-black/60 p-2 text-[10px] text-emerald-200">{proposal.unifiedDiff.slice(0, 10_000)}</pre>}
                  {proposal.errors.map((item, errorIndex) => <p key={errorIndex} className="mt-2 text-xs text-rose-300">{item}</p>)}
                  {proposal.unifiedDiff && proposal.filesToChange.length > 0 && (
                    <button
                      onClick={() => void prepareSandboxPlan({ filesToChange: proposal.filesToChange, unifiedDiff: proposal.unifiedDiff! })}
                      disabled={planLoading}
                      className="mt-3 w-full rounded-lg border border-sky-400/30 px-3 py-2 text-xs font-semibold text-sky-200 disabled:opacity-40"
                    >
                      {planLoading ? 'Pinned source plan तयार होत आहे…' : 'Prepare review-only sandbox plan'}
                    </button>
                  )}
                </article>
              ))}
              {planError && <p role="alert" className="rounded-lg border border-rose-400/30 p-2 text-xs text-rose-200">{planError}</p>}
              {planResult && (
                <div className="rounded-lg border border-sky-400/25 bg-sky-400/5 p-3">
                  <p className="text-xs font-semibold text-sky-200">Review-only plan prepared</p>
                  <p className="mt-1 break-all text-[10px] text-slate-400">Plan SHA-256: {planResult.planHash}</p>
                  <p className="mt-1 break-all text-[10px] text-slate-400">Dependency plan: {planResult.dependencyPlanHash}</p>
                  <p className="mt-1 text-xs text-slate-300">Pinned commit {planResult.sourceRef.slice(0, 8)} • {planResult.snapshotFileCount ?? '—'} files • {planResult.timeoutSeconds}s test limit</p>
                  <p className="mt-1 text-[10px] text-slate-400">Commands: {planResult.commands.join(' · ')}</p>
                  <p className="mt-2 text-xs text-amber-200">Approval is still required. No sandbox was created, no command ran, and no repository file changed.</p>
                </div>
              )}
              <p className="flex items-center gap-2 text-[11px] text-slate-400"><ShieldCheck size={14} className="text-emerald-300" /> Read-only result. No code changes, sandbox, or deployment occurred.</p>
            </div>
          )}
        </div>

        <div className="mt-5 rounded-xl border border-slate-700 bg-slate-900/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-200">JARVIS Scan History</h3>
            <button onClick={() => void loadHistory()} disabled={historyLoading || !account} className="rounded-lg border border-slate-600 px-2 py-1 text-xs text-slate-300 disabled:opacity-40">
              {historyLoading ? 'Loading…' : 'Refresh history'}
            </button>
          </div>
          {historyError && <p role="alert" className="mb-2 text-xs text-rose-300">{historyError}</p>}
          {!account && <p className="text-xs text-amber-300">History पाहण्यासाठी JARVIS account sign in आवश्यक आहे.</p>}
          {account && !historyLoading && scanHistory.length === 0 && !historyError && <p className="text-xs text-slate-400">अजून कोणताही जतन केलेला scan उपलब्ध नाही.</p>}
          <div className="space-y-2">
            {scanHistory.map(item => (
              <article key={item.id} className="rounded-lg border border-slate-700/80 bg-black/20 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200">{item.status.replaceAll('_', ' ')}</span>
                  <span className="text-[10px] text-slate-500">{new Date(item.completedAt).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{item.findingsScanned} findings • {item.proposalCount} proposals • {item.sourceCommitSha.slice(0, 8)}</p>
              </article>
            ))}
          </div>
        </div>

        <p className="mt-4 flex items-center gap-2 text-xs text-slate-400"><ShieldCheck size={14} className="text-emerald-300" /> Sensitive actions and code application remain approval-gated.</p>
        <button onClick={onClose} className="mt-5 w-full rounded-xl bg-sky-500/15 px-4 py-3 text-sm font-semibold text-sky-100 hover:bg-sky-500/25">Close</button>
      </section>
    </div>
  );
}
