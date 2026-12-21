-- ScanTrack — Add folder_id and folder_name columns for custom named folders.
-- Idempotent migration: safe to run multiple times after 001–006.

alter table public.parcels
  add column if not exists folder_id text;

alter table public.parcels
  add column if not exists folder_name text;

create index if not exists idx_parcels_folder_id
  on public.parcels (folder_id, scanned_at desc);

-- Append folder_id and folder_name at the end so create or replace view remains valid in PostgreSQL.
create or replace view public.parcels_by_date as
select
  (scanned_at at time zone 'UTC')::date as scan_date,
  scanned_at,
  id,
  tracking_number,
  barcode_format,
  courier,
  service_level,
  status,
  batch_code,
  staff_name,
  list_type,
  folder_id,
  folder_name
from public.parcels
order by scanned_at desc;
