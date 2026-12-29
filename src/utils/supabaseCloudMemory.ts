import type { PersonalMemory } from '../types/assistant';

type CloudSession = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: { id: string; email?: string };
};

const SESSION_KEY = 'jarvis_supabase_session_v1';
const BLOCKED = /password|passcode|pin|otp|token|api.?key|secret|bank|card number|aadhaar|passport|medical|diagnosis|medicine|health|salary|income|exact location|address|धर्म|जात|आधार|पासवर्ड|पिन|ओटीपी|आरोग्य|औषध|पगार|पत्ता|वैद्यकीय/i;

function config() {
  // These are public client settings; RLS and authenticated user JWTs protect the table.
  // Build-time env values may override them for staging or project rotation.
  // Vite injects import.meta.env in the app; Node-based unit tests do not.
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};
  const url = (env['VITE_SUPABASE_URL'] || 'https://jbixemsmpconpahgyuzb.supabase.co').replace(/\/$/, '');
  const key = env['VITE_SUPABASE_ANON_KEY'] || 'sb_publishable_y_iPVbNjUlBMMk0AJBuShg_oPWVoY2f';
  return { url, key };
}

function readSession(): CloudSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudSession;
    return parsed?.access_token && parsed?.refresh_token && parsed?.user?.id ? parsed : null;
  } catch { return null; }
}

function writeSession(session: CloudSession | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

async function authRequest(path: string, body: Record<string, unknown>) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || 'Supabase authentication failed.');
  return data;
}

async function freshSession(): Promise<CloudSession> {
  const current = readSession();
  if (!current) throw new Error('Sign in to JARVIS Cloud Memory first.');
  if (current.expires_at > Date.now() + 60_000) return current;
  const data = await authRequest('token?grant_type=refresh_token', { refresh_token: current.refresh_token });
  if (!data.access_token || !data.refresh_token || !data.user?.id) {
    writeSession(null);
    throw new Error('Cloud session expired. Sign in again.');
  }
  const next: CloudSession = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
    user: data.user,
  };
  writeSession(next);
  return next;
}

function hasCloudSyncConsent(): boolean {
  try {
    const raw = localStorage.getItem('mruneel_assistant_settings');
    if (!raw) return false;
    const settings = JSON.parse(raw) as { cloudMemorySyncConsent?: boolean };
    return settings.cloudMemorySyncConsent === true;
  } catch {
    return false;
  }
}

export const jarvisCloudMemory = {
  getAccount(): { email: string } | null {
    const session = readSession();
    return session?.user?.email ? { email: session.user.email } : null;
  },

  /** Returns a refreshed, verified Supabase access token for authenticated JARVIS APIs. */
  async getAccessToken(): Promise<string> {
    const session = await freshSession();
    return session.access_token;
  },

  async signIn(email: string, password: string): Promise<void> {
    const data = await authRequest('token?grant_type=password', { email: email.trim(), password });
    if (!data.access_token || !data.refresh_token || !data.user?.id) {
      throw new Error('Sign-in did not return a session. Check the email confirmation and Auth settings.');
    }
    writeSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
      user: data.user,
    });
  },

  async signUp(email: string, password: string): Promise<'signed-in' | 'confirm-email'> {
    const data = await authRequest('signup', { email: email.trim(), password });
    if (data.access_token && data.refresh_token && data.user?.id) {
      writeSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
        user: data.user,
      });
      return 'signed-in';
    }
    return 'confirm-email';
  },

  signOut(): void { writeSession(null); },

  async sync(memories: PersonalMemory[]): Promise<{ uploaded: number; skipped: number }> {
    // Enforce opt-in at the data layer too; hiding/disabling the UI button is not sufficient.
    if (!hasCloudSyncConsent()) throw new Error('Cloud Memory Sync परवानगी OFF आहे. Settings मधून स्पष्टपणे ON केल्याशिवाय डेटा पाठवला जाणार नाही.');
    const session = await freshSession();
    const { url, key } = config();
    const safe = memories
      .filter(m => (m.category === 'preference' || m.category === 'routine') && !BLOCKED.test(m.key + ' ' + m.value))
      .map(m => ({ memory_text: `${m.key}: ${m.value}`.slice(0, 2000), category: m.category }));
    const headers = {
      apikey: key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    };
    const existingResponse = await fetch(
      `${url}/rest/v1/mruneel_cloud_memories?select=memory_text,category&user_id=eq.${encodeURIComponent(session.user.id)}`,
      { headers },
    );
    const existing = await existingResponse.json().catch(() => []);
    if (!existingResponse.ok || !Array.isArray(existing)) throw new Error('Could not read cloud memories. Check Supabase RLS and table access.');
    const seen = new Set(existing.map((row: { memory_text: string; category: string }) => `${row.category}::${row.memory_text}`));
    const pending = safe.filter(row => {
      const id = `${row.category}::${row.memory_text}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).map(row => ({ ...row, user_id: session.user.id }));
    if (pending.length) {
      const uploadResponse = await fetch(`${url}/rest/v1/mruneel_cloud_memories`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify(pending),
      });
      if (!uploadResponse.ok) {
        const error = await uploadResponse.json().catch(() => ({}));
        throw new Error(error.message || 'Cloud memory upload failed. Check table policies and allowed categories.');
      }
    }
    return { uploaded: pending.length, skipped: memories.length - pending.length };
  },
};
