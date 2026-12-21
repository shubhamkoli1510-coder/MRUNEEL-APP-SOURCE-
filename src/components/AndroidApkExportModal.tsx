import React from 'react';
import { ExternalLink, Smartphone, X } from 'lucide-react';

interface AndroidApkExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * The app does not build debug APKs on-device. This panel points users to the
 * repository's signed-release workflow so they install only the verified release.
 */
export const AndroidApkExportModal: React.FC<AndroidApkExportModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-lg bg-zinc-950 border border-sky-500/30 rounded-2xl overflow-hidden shadow-[0_0_50px_rgba(14,165,233,0.18)]">
        <div className="px-5 py-4 border-b border-sky-500/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-sky-300" />
            <h2 className="font-mono text-sm tracking-wider text-sky-200 font-bold">JARVIS SIGNED RELEASE</h2>
          </div>
          <button onClick={onClose} aria-label="Close release panel" className="p-1 rounded-full text-sky-300/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-sky-100">
          <p className="font-semibold text-sky-200">Install only the signed release APK.</p>
          <p className="text-sky-300/80 text-xs leading-relaxed">
            JARVIS release builds are produced and signature-checked by GitHub Actions. This screen does not build an APK on your phone. Debug APK instructions are intentionally not provided.
          </p>

          <a
            href="https://github.com/shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-/actions/workflows/build-apk.yml"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2 w-full rounded-xl bg-sky-500/15 border border-sky-400/50 px-4 py-3 font-semibold text-sky-100 hover:bg-sky-500/25"
          >
            Open official signed-release builds <ExternalLink className="w-4 h-4" />
          </a>

          <ol className="list-decimal pl-5 space-y-2 text-xs text-sky-200/90">
            <li>Open the latest successful <strong>Build Android APK (JARVIS)</strong> run.</li>
            <li>Scroll to <strong>Artifacts</strong> and download <code>JARVIS-Signed-Release-APK</code>.</li>
            <li>Extract the ZIP and install the APK inside it.</li>
          </ol>

          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200/90">
            A successful build and signature check do not prove that the APK installed or that every phone feature works. Verify installation and permissions on the device before relying on it.
          </div>

          <a
            href="https://github.com/shubhamkoli1510-coder/MRUNEEL-APP-SOURCE-/pull/136"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-sky-300 underline underline-offset-4"
          >
            View JARVIS Core changes <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
};
