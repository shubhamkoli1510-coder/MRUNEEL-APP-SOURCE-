import test from 'node:test';
import assert from 'node:assert/strict';
import { getSupabaseServerConfig } from './supabaseServerConfig';

test('prefers server-only Supabase environment names', () => {
  const config = getSupabaseServerConfig({
    SUPABASE_URL: 'https://server-project.supabase.co/',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_server',
    VITE_SUPABASE_URL: 'https://old-project.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'old-key',
  });
  assert.equal(config.projectUrl, 'https://server-project.supabase.co');
  assert.equal(config.publishableKey, 'sb_publishable_server');
  assert.equal(config.configured, true);
});

test('supports existing VITE environment names for backwards compatibility', () => {
  const config = getSupabaseServerConfig({
    VITE_SUPABASE_URL: 'https://legacy-project.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'legacy-publishable-key',
  });
  assert.equal(config.configured, true);
  assert.equal(config.projectUrl, 'https://legacy-project.supabase.co');
});

test('fails closed for invalid project URLs and missing keys', () => {
  assert.equal(getSupabaseServerConfig({ SUPABASE_URL: 'http://project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'key' }).configured, false);
  assert.equal(getSupabaseServerConfig({ SUPABASE_URL: 'https://project.supabase.co' }).configured, false);
  assert.equal(getSupabaseServerConfig({ SUPABASE_URL: 'https://evil.example.com', SUPABASE_PUBLISHABLE_KEY: 'key' }).configured, false);
});

test('rejects service-role JWTs and Supabase secret keys', () => {
  const payload = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
  const serviceRoleJwt = `header.${payload}.signature`;
  assert.equal(getSupabaseServerConfig({ SUPABASE_URL: 'https://project.supabase.co', SUPABASE_PUBLISHABLE_KEY: serviceRoleJwt }).configured, false);
  assert.equal(getSupabaseServerConfig({ SUPABASE_URL: 'https://project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_secret_do_not_use' }).configured, false);
});

test('rejects obviously privileged or oversized keys', () => {
  assert.equal(getSupabaseServerConfig({ SUPABASE_URL: 'https://project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'service_role' }).configured, false);
  assert.equal(getSupabaseServerConfig({ SUPABASE_URL: 'https://project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'x'.repeat(4097) }).configured, false);
});
