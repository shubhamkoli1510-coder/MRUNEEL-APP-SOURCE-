export interface CloudMemoryInput {
  key: string;
  value: string;
  category: "preference" | "routine";
}

export interface CloudMemoryRecord {
  id: string;
  memory_text: string;
  category: "preference" | "routine";
  created_at: string;
  updated_at: string;
}

interface CloudSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user_id: string;
}

const SESSION_KEY = "mruneel_supabase_session_v1";
const viteEnv = (import.meta as any).env ?? {};
const url = (viteEnv.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const publishableKey = viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY || "";

export function isCloudMemoryConfigured(): boolean {
  return Boolean(url && publishableKey);
}

function headers(accessToken?: string): HeadersInit {
  return {
    apikey: publishableKey,
    "Content-Type": "application/json",
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}

function readSession(): CloudSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as CloudSession;
    if (!session.access_token || !session.refresh_token || !session.user_id) return null;
    return session;
  } catch {
    return null;
  }
}

function saveSession(session: CloudSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearCloudMemorySession(): void {
  localStorage.removeItem(SESSION_KEY);
}

export async function requestCloudMemorySignIn(email: string): Promise<void> {
  if (!isCloudMemoryConfigured()) throw new Error("Cloud memory is not configured in this build.");
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error("Enter a valid email address.");
  const response = await fetch(`${url}/auth/v1/otp?redirect_to=${encodeURIComponent("mruneel://auth/callback")}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ email: normalizedEmail, create_user: true }),
  });
  if (!response.ok) throw new Error("Could not send the sign-in link. Please try again.");
}

/** Call once on app startup to exchange the email-link fragment for a local session. */
export async function consumeCloudMemorySignInLink(callbackUrl?: string): Promise<boolean> {
  if (!isCloudMemoryConfigured() || typeof window === "undefined") return false;
  const callback = callbackUrl || window.location.href;
  const fragment = callback.includes("#") ? callback.slice(callback.indexOf("#") + 1) : "";
  const params = new URLSearchParams(fragment);
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (!accessToken || !refreshToken) return false;
  const response = await fetch(`${url}/auth/v1/user`, { headers: headers(accessToken) });
  if (!response.ok) throw new Error("The sign-in link is invalid or expired.");
  const user = await response.json() as { id?: string };
  if (!user.id) throw new Error("Could not verify the signed-in account.");
  const expiresIn = Number(params.get("expires_in") || "3600");
  saveSession({
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user_id: user.id,
  });
  if (!callbackUrl) window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  return true;
}

async function getValidSession(): Promise<CloudSession> {
  const session = readSession();
  if (!session) throw new Error("Sign in to MRUNEEL Cloud Memory first.");
  const now = Math.floor(Date.now() / 1000);
  if (session.expires_at > now + 60) return session;

  const response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  if (!response.ok) {
    clearCloudMemorySession();
    throw new Error("Your cloud sign-in expired. Please sign in again.");
  }
  const refreshed = await response.json() as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    user?: { id?: string };
  };
  if (!refreshed.access_token || !refreshed.refresh_token || !refreshed.user?.id) {
    clearCloudMemorySession();
    throw new Error("Could not refresh cloud sign-in. Please sign in again.");
  }
  const next: CloudSession = {
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token,
    expires_at: now + Number(refreshed.expires_in || 3600),
    user_id: refreshed.user.id,
  };
  saveSession(next);
  return next;
}

export function hasCloudMemorySession(): boolean {
  const session = readSession();
  return Boolean(session && session.expires_at > Math.floor(Date.now() / 1000));
}

/** Sync only explicitly consented preference/routine entries. Never sync personal/contact categories. */
export async function syncCloudMemories(
  memories: CloudMemoryInput[],
  explicitConsent: boolean,
): Promise<number> {
  if (!explicitConsent) throw new Error("Cloud memory sync requires explicit consent.");
  if (!isCloudMemoryConfigured()) throw new Error("Cloud memory is not configured in this build.");
  const session = await getValidSession();
  const rows = memories
    .filter((item) => (item.category === "preference" || item.category === "routine"))
    .map((item) => ({
      user_id: session.user_id,
      memory_text: `${item.key.trim()}: ${item.value.trim()}`.slice(0, 2000),
      category: item.category,
    }))
    .filter((item) => item.memory_text.length > 1);
  if (!rows.length) return 0;
  const response = await fetch(
    `${url}/rest/v1/mruneel_cloud_memories?on_conflict=user_id,memory_text,category`,
    {
      method: "POST",
      headers: {
        ...headers(session.access_token),
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(rows),
    },
  );
  if (!response.ok) throw new Error("Cloud memory sync failed. Local memories are unchanged.");
  return rows.length;
}


/** Parse only the two permitted cloud-memory categories into local memory records. */
export function parseCloudMemoryRows(rows: unknown[]): CloudMemoryRecord[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const row = raw as Partial<CloudMemoryRecord>;
    if (typeof row.id !== "string" || typeof row.memory_text !== "string") return [];
    if (row.category !== "preference" && row.category !== "routine") return [];
    const splitAt = row.memory_text.indexOf(":");
    if (splitAt < 1) return [];
    const key = row.memory_text.slice(0, splitAt).trim();
    const value = row.memory_text.slice(splitAt + 1).trim();
    if (!key || !value) return [];
    return [{
      id: row.id,
      memory_text: `${key}: ${value}`,
      category: row.category,
      created_at: typeof row.created_at === "string" ? row.created_at : new Date(0).toISOString(),
      updated_at: typeof row.updated_at === "string" ? row.updated_at : new Date(0).toISOString(),
    }];
  });
}

/** Pull the signed-in user's rows; RLS remains the authoritative user boundary. */
export async function pullCloudMemories(): Promise<CloudMemoryRecord[]> {
  if (!isCloudMemoryConfigured()) throw new Error("Cloud memory is not configured in this build.");
  const session = await getValidSession();
  const query = new URLSearchParams({
    select: "id,memory_text,category,created_at,updated_at",
    user_id: `eq.${session.user_id}`,
    order: "updated_at.desc",
    limit: "500",
  });
  const response = await fetch(`${url}/rest/v1/mruneel_cloud_memories?${query.toString()}`, {
    headers: headers(session.access_token),
  });
  if (!response.ok) throw new Error("Could not restore cloud memories. Local memories are unchanged.");
  const rows = await response.json() as unknown[];
  return parseCloudMemoryRows(rows);
}

/** Revoke the current Supabase session server-side, then clear it locally even on network failure. */
export async function logoutCloudMemory(): Promise<void> {
  const session = readSession();
  try {
    if (session && isCloudMemoryConfigured()) {
      const response = await fetch(`${url}/auth/v1/logout`, {
        method: "POST",
        headers: headers(session.access_token),
      });
      if (!response.ok) throw new Error("Supabase server-side session revocation was not confirmed.");
    }
  } finally {
    clearCloudMemorySession();
  }
}

export async function getCloudMemoryStatus(): Promise<{ configured: boolean; signedIn: boolean }> {
  return { configured: isCloudMemoryConfigured(), signedIn: hasCloudMemorySession() };
}
