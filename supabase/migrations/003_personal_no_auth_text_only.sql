-- ScanTrack — Personal Mode (No Auth, Text-Only DB Sync)
-- Idempotent migration: safe to run multiple times.
--
-- Personal Mode:
--   - No Supabase Auth sign-in required.
--   - Barcode/QR text and metadata are synced directly using the anon key.
--   - Label photos are stored locally on device only (not uploaded to Supabase Storage).

-- 1. Batches: grant anon + authenticated full access
drop policy if exists "Personal mode anon+auth access batches" on public.batches;
create policy "Personal mode anon+auth access batches"
  on public.batches for all
  to anon, authenticated
  using (true)
  with check (true);

-- 2. Parcels: grant anon + authenticated full access
drop policy if exists "Personal mode anon+auth access parcels" on public.parcels;
create policy "Personal mode anon+auth access parcels"
  on public.parcels for all
  to anon, authenticated
  using (true)
  with check (true);

-- 3. Sync logs: grant anon + authenticated full access
drop policy if exists "Personal mode anon+auth access sync_logs" on public.sync_logs;
create policy "Personal mode anon+auth access sync_logs"
  on public.sync_logs for all
  to anon, authenticated
  using (true)
  with check (true);
