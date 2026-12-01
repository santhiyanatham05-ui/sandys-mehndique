-- Captcha-free form submissions use server-side validation, honeypots and the
-- existing atomic per-IP rate limiter. No customer rows are deleted or rewritten.
-- Apply after the admin, customer-request, secure-submission, notification and
-- booking-idempotency migrations.

begin;

alter table public.design_requests
  add column if not exists email text,
  add column if not exists service text,
  add column if not exists event_location text,
  add column if not exists customization_requirements text,
  add column if not exists additional_message text,
  add column if not exists reference_photo_count integer not null default 0,
  add column if not exists submission_key uuid;

alter table public.design_requests
  alter column email drop not null,
  alter column service drop not null,
  alter column event_date drop not null,
  alter column event_location drop not null,
  alter column additional_message drop not null;

alter table public.bookings
  add column if not exists submission_key uuid;
alter table public.enquiries
  add column if not exists submission_key uuid;

create unique index if not exists bookings_submission_key_uidx
  on public.bookings (submission_key);
create unique index if not exists design_requests_submission_key_idx
  on public.design_requests (submission_key);
create unique index if not exists enquiries_submission_key_uidx
  on public.enquiries (submission_key);

alter table public.bookings
  alter column status set default 'pending';

alter table public.design_requests enable row level security;
alter table public.enquiries enable row level security;

revoke insert on table public.bookings, public.design_requests, public.enquiries
  from public, anon, authenticated;
revoke insert (
  id, customer_name, phone, email, service, event_date, event_time, location,
  message, status, created_at, submission_key
) on table public.bookings from public, anon, authenticated;
revoke insert (
  id, customer_name, phone, couple_initials, event_date, favourite_motifs,
  preferred_style, design_notes, email, service, event_location,
  customization_requirements, additional_message, reference_photo_count,
  status, created_at, submission_key
) on table public.design_requests from public, anon, authenticated;
revoke insert (
  id, name, email, topic, message, status, created_at, submission_key
) on table public.enquiries from public, anon, authenticated;
revoke all on table public.design_requests, public.enquiries
  from public, anon;
grant select on table public.design_requests, public.enquiries to authenticated;
grant update (status) on table public.design_requests, public.enquiries to authenticated;
grant insert, select on table public.bookings, public.design_requests, public.enquiries to service_role;

drop policy if exists "Public can submit design requests" on public.design_requests;
drop policy if exists "Public can submit enquiries" on public.enquiries;

do $publication$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array[
      'bookings',
      'design_requests',
      'design_request_images',
      'enquiries',
      'notification_deliveries'
    ] loop
      if to_regclass(format('public.%I', table_name)) is not null
         and not exists (
           select 1
           from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = table_name
         ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end
$publication$;

notify pgrst, 'reload schema';

commit;
