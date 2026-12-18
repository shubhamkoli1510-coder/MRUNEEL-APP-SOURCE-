import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import { createSupabaseAuthMiddleware } from './supabaseAuthMiddleware';

const userId = '123e4567-e89b-12d3-a456-426614174000';

function harness(headers: Record<string, string> = {}) {
  const output: { status?: number; body?: unknown; next: boolean; locals: Record<string, unknown> } = {
    next: false,
    locals: {},
  };
  const req = {
    header: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
  const res = {
    locals: output.locals,
    status(code: number) { output.status = code; return this; },
    json(body: unknown) { output.body = body; return this; },
  } as unknown as Response;
  const next = (() => { output.next = true; }) as NextFunction;
  return { req, res, next, output };
}

test('fails closed when Supabase server configuration is missing', async () => {
  const h = harness({ authorization: 'Bearer token' });
  await createSupabaseAuthMiddleware({ projectUrl: '', publishableKey: '' })(h.req, h.res, h.next);
  assert.equal(h.output.status, 503);
  assert.equal(h.output.next, false);
});

test('rejects missing bearer token without contacting Supabase', async () => {
  let called = false;
  const h = harness();
  const middleware = createSupabaseAuthMiddleware(
    { projectUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_test' },
    (async () => { called = true; throw new Error('unexpected'); }) as typeof fetch,
  );
  await middleware(h.req, h.res, h.next);
  assert.equal(h.output.status, 401);
  assert.equal(called, false);
});

test('verifies token with Supabase Auth and records the authenticated user id', async () => {
  let requestUrl = '';
  let requestHeaders: HeadersInit | undefined;
  const h = harness({ authorization: 'Bearer opaque-access-token' });
  const middleware = createSupabaseAuthMiddleware(
    { projectUrl: 'https://project.supabase.co/', publishableKey: 'sb_publishable_test' },
    (async (input: RequestInfo | URL, init?: RequestInit) => {
      requestUrl = String(input);
      requestHeaders = init?.headers;
      return new Response(JSON.stringify({ id: userId, aud: 'authenticated', role: 'authenticated' }), { status: 200 });
    }) as typeof fetch,
  );

  await middleware(h.req, h.res, h.next);
  assert.equal(requestUrl, 'https://project.supabase.co/auth/v1/user');
  assert.equal(new Headers(requestHeaders).get('apikey'), 'sb_publishable_test');
  assert.equal(new Headers(requestHeaders).get('authorization'), 'Bearer opaque-access-token');
  assert.equal(h.output.locals.jarvisAuthUserId, userId);
  assert.equal(h.output.next, true);
});

test('rejects an invalid or expired Supabase session', async () => {
  const h = harness({ authorization: 'Bearer expired-token' });
  const middleware = createSupabaseAuthMiddleware(
    { projectUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_test' },
    (async () => new Response('{}', { status: 401 })) as typeof fetch,
  );
  await middleware(h.req, h.res, h.next);
  assert.equal(h.output.status, 401);
  assert.equal(h.output.next, false);
});

test('fails closed when Supabase Auth is unavailable or returns malformed identity', async () => {
  const unavailable = harness({ authorization: 'Bearer token' });
  const down = createSupabaseAuthMiddleware(
    { projectUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_test' },
    (async () => new Response('{}', { status: 503 })) as typeof fetch,
  );
  await down(unavailable.req, unavailable.res, unavailable.next);
  assert.equal(unavailable.output.status, 503);

  const malformed = harness({ authorization: 'Bearer token' });
  const badIdentity = createSupabaseAuthMiddleware(
    { projectUrl: 'https://project.supabase.co', publishableKey: 'sb_publishable_test' },
    (async () => new Response(JSON.stringify({ id: 'not-a-uuid' }), { status: 200 })) as typeof fetch,
  );
  await badIdentity(malformed.req, malformed.res, malformed.next);
  assert.equal(malformed.output.status, 401);
});
