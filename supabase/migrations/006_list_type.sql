-- ScanTrack — Add list_type column for separating Normal scans vs Refund/Cancel scans.
-- Idempotent migration: safe to run multiple times after 001–005.

alter table public.parcels
  add column if not exists list_type text not null default 'normal';

alter table public.parcels drop constraint if exists parcels_list_type_check;

alter table public.parcels
  add constraint parcels_list_type_check
  check (list_type in ('normal', 'refund')) not valid;

create index if not exists idx_parcels_list_type
  on public.parcels (list_type, scanned_at desc);

-- Append list_type at the end so create or replace view remains valid in PostgreSQL.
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
  list_type
from public.parcels
order by scanned_at desc;
