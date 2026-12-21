-- ScanTrack — Add optional sku column to parcels.
-- Idempotent migration: safe to run multiple times after 001–007.

alter table public.parcels
  add column if not exists sku text;

create index if not exists idx_parcels_sku
  on public.parcels (sku)
  where sku is not null;

-- Append sku at the end so create or replace view remains valid in PostgreSQL.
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
  folder_name,
  sku
from public.parcels
order by scanned_at desc;
