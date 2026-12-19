-- ScanTrack — Auth User Profile Trigger, RLS Policies, Storage Update Policy & Realtime
-- Idempotent migration: safe to run multiple times.

-- 1. Auto-create a public.profiles row when a new auth.users record is created
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, staff_code, full_name, email, role)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data->>'staff_code',
      'WH-' || upper(substr(replace(new.id::text, '-', ''), 1, 6))
    ),
    coalesce(
      new.raw_user_meta_data->>'full_name',
      split_part(coalesce(new.email, 'Staff'), '@', 1)
    ),
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data->>'role', ''), 'staff')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 2. Allow authenticated users to insert their own profile row
drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

-- 3. Allow authenticated users to overwrite/update parcel images (needed for upsert: true)
drop policy if exists "Authenticated users can update parcel images" on storage.objects;
create policy "Authenticated users can update parcel images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'parcel-images')
  with check (bucket_id = 'parcel-images');

-- 4. Enable Supabase Realtime publication for parcels and batches
do $$
begin
  alter publication supabase_realtime add table public.parcels;
exception
  when duplicate_object then null;
end
$$;

do $$
begin
  alter publication supabase_realtime add table public.batches;
exception
  when duplicate_object then null;
end
$$;
