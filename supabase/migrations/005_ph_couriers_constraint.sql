-- Replace US courier check constraint with Philippines couriers.
-- Uses NOT VALID so any legacy rows remain intact while new writes enforce the PH allowlist.
alter table public.parcels drop constraint if exists parcels_courier_check;

alter table public.parcels
  add constraint parcels_courier_check
  check (
    courier in (
      'LEX/Lazada',
      'SPX/Shopee',
      'Flash Express',
      'J&T Express',
      'XDE',
      'YTO Express',
      'J&T Cargo',
      'Ninja Van',
      'Drop Off'
    )
  ) not valid;
