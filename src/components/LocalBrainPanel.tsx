import React, { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { localBrainAdapter, LocalBrainStatus } from '../core/localBrainBridge';

const MODEL_SHA256 = '1325ae366d31950f137c9c357b9fa89448b176d76998180c08ceaca78bba98be';
const MODEL_URL = 'https://huggingface.co/sanogueralorenzo/Gemma3-1B-IT/resolve/main/gemma3-1b-it-int4.litertlm';
const MODEL_BYTES = 584417280;

interface LocalBrainPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LocalBrainPanel({ isOpen, onClose }: LocalBrainPanelProps) {
  const [status, setStatus] = useState<LocalBrainStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    const next = await localBrainAdapter.getStatus();
    setStatus(next);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setMessage('');
      void refresh();
    }
  }, [isOpen, refresh]);

  if (!isOpen) return null;

  const importAndStart = async () => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      setMessage('Local AI model installation is available in the Android APK only.');
      return;
    }
    setBusy(true);
    setMessage('Select the downloaded .litertlm model. JARVIS will verify its exact size and SHA-256 before installation.');
    try {
      const imported = await localBrainAdapter.importModel(MODEL_SHA256);
      if (!imported.installed || imported.sha256 !== MODEL_SHA256 || imported.modelBytes !== MODEL_BYTES) {
        throw new Error('The imported model did not pass the expected verification result.');
      }
      setMessage('Model verified. Initializing the on-device AI engine…');
      const initialized = await localBrainAdapter.initialize();
      await refresh();
      if (initialized.ready) {
        const reply = await localBrainAdapter.generate('Reply in one short sentence confirming that JARVIS local inference is running without internet.');
        if (!reply.trim()) throw new Error('Local model initialized but returned an empty test response.');
        if (/(?:local inference|jarvis local inference)\s+(?:isn.?t|is not)\s+running|isn.?t running without internet/i.test(reply)) {
          throw new Error('The local model replied with an offline-unavailable message. Runtime initialization succeeded, but the model response test failed.');
        }
        setMessage('Model initialized and returned a non-empty offline response: ' + reply.trim().slice(0, 320));
      } else {
        setMessage(initialized.message);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Model import failed. No unverified model was activated.');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const runOfflineTest = async () => {
    setTesting(true);
    setMessage('Initializing the local runtime and running a real on-device inference test…');
    try {
      const initialized = await localBrainAdapter.initialize();
      if (!initialized.ready) throw new Error(initialized.message || 'Local engine did not initialize.');
      const reply = await localBrainAdapter.generate('Reply in one short sentence confirming that JARVIS local inference is running without internet.');
      if (!reply.trim()) throw new Error('The local model returned an empty response.');
      if (/(?:local inference|jarvis local inference)\s+(?:isn.?t|is not)\s+running|isn.?t running without internet/i.test(reply)) {
        throw new Error('The model returned an offline-unavailable message. The inference test failed despite runtime initialization.');
      }
      await refresh();
      setMessage('Local inference returned a non-empty response: ' + reply.trim().slice(0, 320));
    } catch (error) {
      await refresh();
      setMessage(error instanceof Error ? error.message : 'Offline inference test failed.');
    } finally {
      setTesting(false);
    }
  };

  const installed = Boolean(status?.modelInstalled);
  const initialized = Boolean(status?.initialized);

  return (
    <div className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="JARVIS Local Brain">
      <section className="w-full max-w-md rounded-2xl border border-sky-400/40 bg-[#061426] p-5 shadow-[0_0_45px_rgba(14,165,233,0.18)] text-sky-100">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <p className="text-xs tracking-[0.22em] text-amber-300">JARVIS CORE</p>
            <h2 className="text-xl font-semibold">On-device Local Brain</h2>
          </div>
          <button onClick={onClose} className="rounded-lg border border-sky-500/30 px-3 py-2 text-sm" aria-label="Close Local Brain">Close</button>
        </div>

        <div className="rounded-xl border border-sky-500/20 bg-slate-950/70 p-3 mb-4 text-sm">
          <p>Model: Gemma 3 1B IT · INT4 · LiteRT-LM</p>
          <p className="text-sky-300/80 mt-1">Download size: 584.4 MB</p>
          <p className="text-sky-300/80">Import needs about 1.1 GB free internal storage.</p>
          <p className="text-sky-300/80">Your Galaxy A15 has 8 GB RAM, meeting the model card's 6 GB minimum device-memory profile; actual speed depends on available RAM and thermal conditions.</p>
        </div>

        <div className="text-sm mb-4">
          <p>Runtime status: <span className={initialized ? 'text-emerald-300' : installed ? 'text-amber-300' : 'text-rose-300'}>{initialized ? 'Ready on device' : installed ? 'Model installed; engine not initialized' : 'Model not installed'}</span></p>
          {status?.modelBytes ? <p className="text-sky-300/70 mt-1">Installed model: {Math.round(status.modelBytes / 1048576)} MB</p> : null}
        </div>

        <a href={MODEL_URL} target="_blank" rel="noreferrer" className="block text-center rounded-xl border border-sky-400/50 px-4 py-3 text-sm text-sky-200 hover:bg-sky-950/70 mb-3">
          Download verified model file (584 MB)
        </a>
        <p className="text-[11px] leading-relaxed text-sky-300/60 mb-4">Download the .litertlm file, then return here and import it. The file is checked against a pinned SHA-256 digest before activation. Review the Gemma license before use.</p>

        <button disabled={busy} onClick={importAndStart} className="w-full rounded-xl bg-sky-500/20 border border-sky-300/60 px-4 py-3 font-semibold text-sky-100 disabled:opacity-50">
          {busy ? 'Please wait…' : installed ? 'Verify / Re-import Model' : 'Import Model & Initialize Brain'}
        </button>
        {installed ? <button onClick={() => void runOfflineTest()} disabled={busy || testing} className="w-full mt-2 rounded-xl border border-emerald-400/50 px-4 py-3 text-sm text-emerald-200 disabled:opacity-50">{testing ? 'Testing local inference…' : 'Initialize & Test Offline Brain'}</button> : null}
        <button onClick={() => void refresh()} disabled={busy || testing} className="w-full mt-2 rounded-xl border border-slate-600 px-4 py-2 text-sm text-slate-300 disabled:opacity-50">Refresh status</button>
        {message ? <p role="status" className="mt-3 text-xs leading-relaxed text-amber-200">{message}</p> : null}
        <p className="mt-4 text-[10px] text-slate-500">Gemma terms: https://ai.google.dev/gemma/terms</p>
      </section>
    </div>
  );
}
