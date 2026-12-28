export interface SupabaseServerEnvironment {
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export interface SupabaseServerConfig {
  projectUrl: string;
  publishableKey: string;
  configured: boolean;
}

/**
 * Prefer server-only Render environment names. VITE_* fallbacks preserve
 * compatibility with existing deployments; these values must be publishable
 * client keys only, never a service-role or secret key.
 */
function isPrivilegedSupabaseKey(key: string): boolean {
  if (/^sb_secret_/i.test(key) || /^service_role$/i.test(key)) return true;
  const payload = key.split('.')[1];
  if (!payload) return false;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { role?: unknown };
    return claims.role === 'service_role';
  } catch {
    return false;
  }
}

export function getSupabaseServerConfig(
  env: SupabaseServerEnvironment = process.env,
): SupabaseServerConfig {
  const projectUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const publishableKey = (
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const validUrl = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl);
  const validKey = publishableKey.length > 0 && publishableKey.length <= 4096 &&
    !isPrivilegedSupabaseKey(publishableKey);
  return {
    projectUrl: validUrl ? projectUrl : '',
    publishableKey: validKey ? publishableKey : '',
    configured: validUrl && validKey,
  };
}
