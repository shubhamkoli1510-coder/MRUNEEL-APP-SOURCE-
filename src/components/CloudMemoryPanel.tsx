import React, { useState } from "react";
import { PersonalMemory } from "../types/assistant";
import {
  hasCloudMemorySession,
  isCloudMemoryConfigured,
  requestCloudMemorySignIn,
  syncCloudMemories,
} from "../core/supabaseCloudMemory";

interface Props {
  memories: PersonalMemory[];
  syncConsent: boolean;
  onConsentChange: (value: boolean) => void;
}

export const CloudMemoryPanel: React.FC<Props> = ({ memories, syncConsent, onConsentChange }) => {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(() => hasCloudMemorySession());
  const configured = isCloudMemoryConfigured();

  const sendLink = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await requestCloudMemorySignIn(email);
      setMessage("Sign-in link sent. Open the email on this phone to finish signing in.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send sign-in link.");
    } finally {
      setBusy(false);
    }
  };

  const sync = async () => {
    setBusy(true);
    setMessage("");
    try {
      const count = await syncCloudMemories(
        memories
          .filter((memory) => memory.category === "preference" || memory.category === "routine")
          .map(({ key, value, category }) => ({ key, value, category: category as "preference" | "routine" })),
        syncConsent,
      );
      setMessage(`${count} preference/routine memories synced securely.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Cloud sync failed.");
    } finally {
      setSignedIn(hasCloudMemorySession());
      setBusy(false);
    }
  };

  return (
    <section className="p-3 rounded-xl hud-panel space-y-3">
      <div className="font-bold text-amber-300 font-mono text-xs">MRUNEEL CLOUD MEMORY</div>
      <p className="text-[11px] text-amber-200/80">
        Optional backup for preference and routine memories. Local phone memory remains available.
        Personal/contact memories are never uploaded by this feature.
      </p>
      <label className="flex items-start gap-2 text-xs text-amber-200">
        <input
          type="checkbox"
          checked={syncConsent}
          onChange={(event) => onConsentChange(event.target.checked)}
          className="mt-0.5 accent-amber-500"
        />
        I explicitly allow MRUNEEL to sync preference and routine memories to my private cloud account.
      </label>
      {!configured ? (
        <p className="text-[11px] text-amber-400">Cloud setup is not enabled in this app build yet.</p>
      ) : (
        <>
          <form onSubmit={sendLink} className="flex gap-2">
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Your email for secure sign-in"
              required
              className="min-w-0 flex-1 bg-black/80 border border-amber-500/30 rounded-lg px-3 py-2 text-xs text-amber-100"
            />
            <button disabled={busy} className="px-3 py-2 rounded-lg bg-amber-600 text-black text-xs font-bold disabled:opacity-50">
              {busy ? "Wait…" : "Send link"}
            </button>
          </form>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-amber-300">{signedIn ? "Cloud account signed in" : "Not signed in"}</span>
            <button
              type="button"
              onClick={sync}
              disabled={busy || !syncConsent || !signedIn}
              className="px-3 py-2 rounded-lg border border-amber-500/40 text-amber-200 text-xs disabled:opacity-40"
            >
              Sync approved memories
            </button>
          </div>
        </>
      )}
      {message && <p role="status" className="text-[11px] text-amber-200">{message}</p>}
    </section>
  );
};
