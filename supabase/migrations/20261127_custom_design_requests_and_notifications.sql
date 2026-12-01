-- Private customer design references and notification delivery records.
-- Review and apply manually. Does not remove customer rows or alter existing gallery policies.
-- Apply after the existing admin, customer-request, and secure-form rate-limit migrations.

begin;

alter table public.design_requests
  add column if not exists email text,
  add column if not exists service text,
  add column if not exists event_location text,
  add column if not exists customization_requirements text,
  add column if not exists additional_message text,
  add column if not exists reference_photo_count integer not null default 0,
  add column if not exists submission_key uuid;

create unique index if not exists design_requests_submission_key_idx
  on public.design_requests (submission_key);

alter table public.design_requests
  drop constraint if exists design_requests_status_check;
alter table public.design_requests
  add constraint design_requests_status_check
  check (status in ('new', 'under_review', 'accepted', 'rejected', 'completed', 'in_progress'));

alter table public.design_requests
  drop constraint if exists design_requests_reference_photo_count_check;
alter table public.design_requests
  add constraint design_requests_reference_photo_count_check
  check (reference_photo_count between 0 and 5);

create table if not exists public.design_request_images (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.design_requests(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size bigint not null check (byte_size between 1 and 5242880),
  created_at timestamptz not null default now(),
  constraint design_request_images_path_matches_request
    check (split_part(storage_path, '/', 1) = request_id::text)
);

create index if not exists design_request_images_request_created_idx
  on public.design_request_images (request_id, created_at);

alter table public.design_request_images enable row level security;
revoke all on table public.design_request_images from public, anon, authenticated;
grant select on table public.design_request_images to authenticated;
grant select on table public.design_request_images to service_role;
grant select on table public.bookings, public.design_requests, public.enquiries, public.admin_users to service_role;

drop policy if exists design_request_images_admin_select on public.design_request_images;
create policy design_request_images_admin_select
  on public.design_request_images
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );
drop policy if exists design_request_images_admin_select_guard on public.design_request_images;
create policy design_request_images_admin_select_guard
  on public.design_request_images
  as restrictive
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

-- Uploads and removals are server-side only; admins receive short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-design-requests',
  'customer-design-requests',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists customer_design_requests_no_client_access on storage.objects;
create policy customer_design_requests_no_client_access
  on storage.objects
  as restrictive
  for all
  to anon, authenticated
  using (bucket_id <> 'customer-design-requests')
  with check (bucket_id <> 'customer-design-requests');

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  source_table text not null check (source_table in ('bookings', 'design_requests', 'enquiries')),
  record_id uuid not null,
  status text not null default 'processing'
    check (status in ('processing', 'sent', 'failed')),
  resend_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_table, record_id)
);

alter table public.notification_deliveries enable row level security;
revoke all on table public.notification_deliveries from public, anon, authenticated;
grant select on table public.notification_deliveries to authenticated;
grant select, insert, update on table public.notification_deliveries to service_role;

drop policy if exists notification_deliveries_admin_select on public.notification_deliveries;
create policy notification_deliveries_admin_select
  on public.notification_deliveries
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );
drop policy if exists notification_deliveries_admin_select_guard on public.notification_deliveries;
create policy notification_deliveries_admin_select_guard
  on public.notification_deliveries
  as restrictive
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

create or replace function public.create_design_request_with_images(
  p_customer_name text,
  p_phone text,
  p_email text,
  p_service text,
  p_event_date date,
  p_event_location text,
  p_customization_requirements text,
  p_additional_message text,
  p_submission_key uuid,
  p_request_id uuid,
  p_image_paths text[],
  p_file_names text[],
  p_mime_types text[],
  p_byte_sizes bigint[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  request_id uuid;
  image_count integer := coalesce(cardinality(p_image_paths), 0);
  image_index integer;
begin
  if image_count > 5
     or image_count <> coalesce(cardinality(p_file_names), 0)
     or image_count <> coalesce(cardinality(p_mime_types), 0)
     or image_count <> coalesce(cardinality(p_byte_sizes), 0) then
    raise exception 'Invalid design request image metadata' using errcode = '22023';
  end if;

  select id into request_id
  from public.design_requests
  where submission_key = p_submission_key;
  if request_id is not null then
    return jsonb_build_object('request_id', request_id, 'created', false);
  end if;

  insert into public.design_requests (
    customer_name, phone, email, service, event_date, event_location,
    customization_requirements, additional_message, design_notes,
    reference_photo_count, status, submission_key, id
  )
  values (
    p_customer_name, p_phone, p_email, p_service, p_event_date, p_event_location,
    p_customization_requirements, nullif(p_additional_message, ''),
    p_customization_requirements, image_count, 'new', p_submission_key, p_request_id
  )
  on conflict (submission_key) do nothing
  returning id into request_id;

  if request_id is null then
    select id into request_id
    from public.design_requests
    where submission_key = p_submission_key;
    return jsonb_build_object('request_id', request_id, 'created', false);
  end if;

  for image_index in 1..image_count loop
    insert into public.design_request_images (
      request_id, storage_path, file_name, mime_type, byte_size
    )
    values (
      request_id,
      p_image_paths[image_index],
      p_file_names[image_index],
      p_mime_types[image_index],
      p_byte_sizes[image_index]
    );
  end loop;

  return jsonb_build_object('request_id', request_id, 'created', true);
end;
$function$;

revoke all on function public.create_design_request_with_images(
  text, text, text, text, date, text, text, text, uuid, uuid, text[], text[], text[], bigint[]
) from public, anon, authenticated;
grant execute on function public.create_design_request_with_images(
  text, text, text, text, date, text, text, text, uuid, uuid, text[], text[], text[], bigint[]
) to service_role;

commit;
