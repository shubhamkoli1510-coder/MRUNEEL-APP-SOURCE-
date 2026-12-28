create table if not exists public.jarvis_self_improvement_scan_runs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_commit_sha text not null check (source_commit_sha ~ '^[a-f0-9]{40}$'),
  status text not null check (status in ('healthy', 'proposals_ready', 'attention_required', 'failed')),
  findings_scanned integer not null check (findings_scanned >= 0),
  proposal_count integer not null check (proposal_count >= 0),
  started_at timestamptz not null,
  completed_at timestamptz not null check (completed_at >= started_at),
  created_at timestamptz not null default now()
);
create index if not exists jarvis_self_improvement_scan_runs_owner_created_idx
  on public.jarvis_self_improvement_scan_runs (user_id, created_at desc);
alter table public.jarvis_self_improvement_scan_runs enable row level security;
revoke all on table public.jarvis_self_improvement_scan_runs from anon;
grant select, insert on table public.jarvis_self_improvement_scan_runs to authenticated;
drop policy if exists jarvis_self_improvement_scan_runs_select_own on public.jarvis_self_improvement_scan_runs;
create policy jarvis_self_improvement_scan_runs_select_own
  on public.jarvis_self_improvement_scan_runs for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists jarvis_self_improvement_scan_runs_insert_own on public.jarvis_self_improvement_scan_runs;
create policy jarvis_self_improvement_scan_runs_insert_own
  on public.jarvis_self_improvement_scan_runs for insert to authenticated
  with check ((select auth.uid()) = user_id);
