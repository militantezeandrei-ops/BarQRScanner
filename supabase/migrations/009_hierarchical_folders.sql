-- ScanTrack — Hierarchical nested folders table for Windows File Explorer–style navigation.
-- Idempotent migration: safe to run multiple times after 001–008.

create table if not exists public.folders (
  id text primary key,
  name text not null,
  parent_id text references public.folders(id) on delete set null,
  list_type text not null default 'normal' check (list_type in ('normal', 'refund')),
  any_courier boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_folders_list_parent
  on public.folders (list_type, parent_id);

create index if not exists idx_folders_parent_id
  on public.folders (parent_id);

alter table public.folders enable row level security;

drop policy if exists "folders_personal_select" on public.folders;
create policy "folders_personal_select"
  on public.folders for select
  to anon, authenticated
  using (true);

drop policy if exists "folders_personal_insert" on public.folders;
create policy "folders_personal_insert"
  on public.folders for insert
  to anon, authenticated
  with check (true);

drop policy if exists "folders_personal_update" on public.folders;
create policy "folders_personal_update"
  on public.folders for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "folders_personal_delete" on public.folders;
create policy "folders_personal_delete"
  on public.folders for delete
  to anon, authenticated
  using (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'folders'
     ) then
    alter publication supabase_realtime add table public.folders;
  end if;
end $$;
