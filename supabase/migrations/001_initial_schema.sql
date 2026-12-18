-- ScanTrack — Supabase PostgreSQL Schema, RLS Policies, and Storage Bucket
-- Run via Supabase SQL Editor or `supabase db push`

create extension if not exists "pgcrypto";

-- 1. Staff & Admin Profiles (linked to Supabase Auth users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  staff_code text unique not null,
  full_name text not null,
  email text not null,
  role text not null default 'staff' check (role in ('staff', 'supervisor', 'admin')),
  hub_name text not null default 'ORD-North Distribution Hub',
  bay_name text not null default 'Bay 4',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Batches
create table if not exists public.batches (
  id text primary key,
  code text not null,
  name text not null,
  status text not null default 'active' check (status in ('active', 'closed', 'exported')),
  started_at timestamptz not null default now(),
  closed_at timestamptz,
  staff_id uuid references public.profiles (id) on delete set null,
  staff_name text not null,
  hub_name text not null default 'ORD-North Distribution Hub',
  parcel_count integer not null default 0,
  duplicate_count integer not null default 0,
  image_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_batches_status on public.batches (status);
create index if not exists idx_batches_started_at on public.batches (started_at desc);

-- 3. Parcels (Central cloud parcel records)
create table if not exists public.parcels (
  id text primary key,
  tracking_number text not null,
  courier text not null check (courier in ('UPS', 'FedEx', 'DHL', 'USPS', 'Other')),
  service_level text,
  barcode_format text not null default 'CODE-128',
  status text not null default 'verified' check (status in ('verified', 'duplicate')),
  batch_id text references public.batches (id) on delete set null,
  batch_code text not null,
  staff_id uuid references public.profiles (id) on delete set null,
  staff_name text not null,
  staff_code text not null,
  scanned_at timestamptz not null default now(),
  image_path text, -- Storage object key: YYYY-MM-DD/Courier/<tracking_number>.jpg
  image_url text,
  image_filename text not null,
  image_size_bytes integer not null default 0,
  image_width integer not null default 0,
  image_height integer not null default 0,
  duplicate_of_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_parcels_tracking_number on public.parcels (tracking_number);
create index if not exists idx_parcels_courier on public.parcels (courier);
create index if not exists idx_parcels_batch_id on public.parcels (batch_id);
create index if not exists idx_parcels_scanned_at on public.parcels (scanned_at desc);

-- 4. Sync audit log (tracks offline batch uploads from mobile devices)
create table if not exists public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  staff_id uuid references public.profiles (id) on delete set null,
  synced_count integer not null default 0,
  failed_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- 5. Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_batches_updated_at on public.batches;
create trigger trg_batches_updated_at
  before update on public.batches
  for each row execute function public.set_updated_at();

drop trigger if exists trg_parcels_updated_at on public.parcels;
create trigger trg_parcels_updated_at
  before update on public.parcels
  for each row execute function public.set_updated_at();

-- 6. Row-Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.batches enable row level security;
alter table public.parcels enable row level security;
alter table public.sync_logs enable row level security;

create policy "Authenticated users can read profiles"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id);

create policy "Authenticated staff can view batches"
  on public.batches for select
  to authenticated
  using (true);

create policy "Authenticated staff can insert/update batches"
  on public.batches for all
  to authenticated
  using (true)
  with check (true);

create policy "Authenticated staff can view parcels"
  on public.parcels for select
  to authenticated
  using (true);

create policy "Authenticated staff can insert/update/delete parcels"
  on public.parcels for all
  to authenticated
  using (true)
  with check (true);

create policy "Authenticated staff can insert sync logs"
  on public.sync_logs for insert
  to authenticated
  with check (true);

create policy "Authenticated staff can read sync logs"
  on public.sync_logs for select
  to authenticated
  using (true);

-- 7. Supabase Storage bucket for Parcel Photos
insert into storage.buckets (id, name, public)
values ('parcel-images', 'parcel-images', false)
on conflict (id) do nothing;

create policy "Authenticated users can upload parcel images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'parcel-images');

create policy "Authenticated users can view parcel images"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'parcel-images');

create policy "Authenticated users can update/delete parcel images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'parcel-images');
