-- ScanTrack — Optional Date-Organized Text-Only Reporting Views
-- Idempotent migration: safe to run multiple times after 001–003.
-- Mobile and web apps continue working directly with public.parcels even if this migration is skipped.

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
  staff_name
from public.parcels
order by scanned_at desc;

create or replace view public.daily_scan_summary as
select
  (scanned_at at time zone 'UTC')::date as scan_date,
  count(*) as total_scans,
  count(*) filter (where status = 'verified') as verified_count,
  count(*) filter (where status = 'duplicate') as duplicate_count
from public.parcels
group by (scanned_at at time zone 'UTC')::date
order by scan_date desc;

grant select on public.parcels_by_date to anon, authenticated;
grant select on public.daily_scan_summary to anon, authenticated;
