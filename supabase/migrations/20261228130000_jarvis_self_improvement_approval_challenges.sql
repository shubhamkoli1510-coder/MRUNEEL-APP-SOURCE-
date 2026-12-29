create table if not exists public.jarvis_self_improvement_approval_challenges (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  phase text not null check (phase in ('dependency_bootstrap', 'test_execution')),
  source_commit_sha text not null check (source_commit_sha ~ '^[a-f0-9]{40}$'),
  dependency_plan_hash text not null check (dependency_plan_hash ~ '^[a-f0-9]{64}$'),
  execution_plan_hash text not null check (execution_plan_hash ~ '^[a-f0-9]{64}$'),
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz null,
  spend_consent_minor_units bigint not null check (spend_consent_minor_units >= 0),
  created_at timestamptz not null default now()
);
create index if not exists jarvis_self_improvement_approval_user_expiry_idx
  on public.jarvis_self_improvement_approval_challenges (user_id, expires_at);
alter table public.jarvis_self_improvement_approval_challenges enable row level security;
revoke all on table public.jarvis_self_improvement_approval_challenges from anon;
grant select, insert, update on table public.jarvis_self_improvement_approval_challenges to authenticated;
drop policy if exists jarvis_self_improvement_approval_select_own on public.jarvis_self_improvement_approval_challenges;
create policy jarvis_self_improvement_approval_select_own
  on public.jarvis_self_improvement_approval_challenges for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists jarvis_self_improvement_approval_insert_own on public.jarvis_self_improvement_approval_challenges;
create policy jarvis_self_improvement_approval_insert_own
  on public.jarvis_self_improvement_approval_challenges for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists jarvis_self_improvement_approval_update_own on public.jarvis_self_improvement_approval_challenges;
create policy jarvis_self_improvement_approval_update_own
  on public.jarvis_self_improvement_approval_challenges for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
