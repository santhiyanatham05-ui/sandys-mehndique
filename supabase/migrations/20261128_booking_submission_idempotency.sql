-- Booking retry protection. This migration preserves all existing booking rows
-- and statuses; it only adds a nullable idempotency key and sets the default
-- status for future bookings.

begin;

alter table public.bookings
  add column if not exists submission_key uuid;

alter table public.bookings
  alter column status set default 'pending';

grant select on table public.bookings to service_role;

create unique index if not exists bookings_submission_key_uidx
  on public.bookings (submission_key);

commit;
