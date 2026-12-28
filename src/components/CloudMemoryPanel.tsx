import React, { useState } from 'react';
import type { PersonalMemory } from '../types/assistant';
import { jarvisCloudMemory } from '../utils/supabaseCloudMemory';

interface Props { consent: boolean; memories: PersonalMemory[]; }

export const CloudMemoryPanel: React.FC<Props> = ({ consent, memories }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [account, setAccount] = useState(() => jarvisCloudMemory.getAccount());
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setMessage('');
    try { await action(); setAccount(jarvisCloudMemory.getAccount()); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Cloud memory operation failed.'); }
    finally { setBusy(false); }
  };

  return <section className="p-3 rounded-xl border border-sky-500/30 bg-sky-950/10 space-y-3 text-xs text-amber-100">
    <div>
      <strong className="text-sky-300">JARVIS Cloud Memory (Supabase)</strong>
      <p className="mt-1 text-[11px] text-amber-400/70">Cloud sync स्वतंत्र आणि ऐच्छिक आहे. फक्त Preference आणि Routine स्मृती पाठवल्या जातील; इतर वर्ग व ओळखता येणारी संवेदनशील माहिती वगळली जाईल.</p>
    </div>
    {!consent && <p className="text-amber-300">आधी वरची Cloud Memory परवानगी ON कर. तोपर्यंत कोणतीही स्मृती अपलोड होणार नाही.</p>}
    {account ? <>
      <p className="text-emerald-300">Signed in: {account.email}</p>
      <button disabled={busy || !consent} onClick={() => void run(async () => {
        const result = await jarvisCloudMemory.sync(memories);
        setMessage(`Sync पूर्ण. नवीन अपलोड: ${result.uploaded}; वगळलेल्या/आधीच असलेल्या: ${result.skipped}.`);
      })} className="w-full p-2 rounded-lg bg-sky-600 text-white disabled:opacity-40"> {busy ? 'काम सुरू आहे…' : 'Sync safe memories now'} </button>
      <button disabled={busy} onClick={() => { jarvisCloudMemory.signOut(); setAccount(null); setMessage('Cloud account मधून sign out केले.'); }} className="w-full p-2 rounded-lg border border-amber-500/30">Sign out</button>
    </> : <>
      <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" className="w-full bg-black/70 border border-amber-500/30 rounded-lg px-3 py-2" />
      <input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password (किमान 8 अक्षरे)" className="w-full bg-black/70 border border-amber-500/30 rounded-lg px-3 py-2" />
      <div className="grid grid-cols-2 gap-2">
        <button disabled={busy || !email.trim() || password.length < 8} onClick={() => void run(async () => { await jarvisCloudMemory.signIn(email, password); setPassword(''); setMessage('JARVIS Cloud Memory मध्ये sign in झाले.'); })} className="p-2 rounded-lg bg-sky-600 text-white disabled:opacity-40">Sign in</button>
        <button disabled={busy || !email.trim() || password.length < 8} onClick={() => void run(async () => { const result = await jarvisCloudMemory.signUp(email, password); setPassword(''); setMessage(result === 'confirm-email' ? 'Email confirmation पूर्ण करून मग sign in कर.' : 'Account तयार झाले आणि sign in झाले.'); })} className="p-2 rounded-lg border border-sky-500/40 disabled:opacity-40">Create account</button>
      </div>
    </>}
    {message && <p aria-live="polite" className="text-emerald-300 break-words">{message}</p>}
  </section>;
};
