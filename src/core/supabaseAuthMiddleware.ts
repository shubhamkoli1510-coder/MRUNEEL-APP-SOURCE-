import type { NextFunction, Request, Response } from 'express';

export interface SupabaseAuthConfig {
  projectUrl: string;
  publishableKey: string;
}

export interface SupabaseAuthUser {
  id: string;
  aud?: string;
  role?: string;
}

type FetchLike = typeof fetch;

/**
 * Verifies the caller's access token with Supabase Auth itself.
 * No JWT claims are trusted before the Auth server validates the token.
 * Fails closed when server configuration or Auth is unavailable.
 */
export function createSupabaseAuthMiddleware(
  config: SupabaseAuthConfig,
  fetchImpl: FetchLike = fetch,
) {
  const projectUrl = config.projectUrl.trim().replace(/\/$/, '');
  const publishableKey = config.publishableKey.trim();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!projectUrl || !publishableKey || !/^https:\/\//i.test(projectUrl)) {
      res.status(503).json({ error: 'Authenticated Coding Lab is not configured.', executionEnabled: false });
      return;
    }

    const authorization = req.header('authorization') ?? '';
    const match = /^Bearer ([^\s]+)$/i.exec(authorization);
    if (!match || match[1].length > 8192) {
      res.status(401).json({ error: 'A valid Supabase access token is required.', executionEnabled: false });
      return;
    }

    try {
      const response = await fetchImpl(`${projectUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: publishableKey,
          Authorization: `Bearer ${match[1]}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (response.status === 401 || response.status === 403) {
        res.status(401).json({ error: 'Supabase access token is invalid or expired.', executionEnabled: false });
        return;
      }
      if (!response.ok) {
        res.status(503).json({ error: 'Supabase Auth could not verify the session.', executionEnabled: false });
        return;
      }

      const user = await response.json() as Partial<SupabaseAuthUser>;
      if (typeof user.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user.id)) {
        res.status(401).json({ error: 'Supabase returned an invalid user identity.', executionEnabled: false });
        return;
      }

      res.locals.jarvisAuthUserId = user.id;
      next();
    } catch {
      res.status(503).json({ error: 'Supabase Auth verification is unavailable.', executionEnabled: false });
    }
  };
}
