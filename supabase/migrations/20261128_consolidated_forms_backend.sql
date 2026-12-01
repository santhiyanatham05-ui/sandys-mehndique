-- Consolidated, rerunnable schema support for secure public forms.
-- Adds columns and supporting objects without deleting or rewriting customer rows.
-- Deliberately does not change existing bookings/enquiries/design_requests INSERT grants or policies.
-- Review and apply manually in staging before production.

begin;

alter table public.bookings
  add column if not exists submission_key uuid;
alter table public.bookings
  alter column status set default 'pending';
create unique index if not exists bookings_submission_key_uidx
  on public.bookings (submission_key);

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

create unique index if not exists design_requests_submission_key_uidx
  on public.design_requests (submission_key);

alter table public.enquiries
  add column if not exists submission_key uuid;
create unique index if not exists enquiries_submission_key_uidx
  on public.enquiries (submission_key);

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
grant select on table public.design_request_images to authenticated, service_role;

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

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-design-requests',
  'customer-design-requests',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists customer_design_requests_no_client_access on storage.objects;
create policy customer_design_requests_no_client_access
  on storage.objects
  as restrictive
  for all
  to anon, authenticated
  using (bucket_id <> 'customer-design-requests')
  with check (bucket_id <> 'customer-design-requests');

create schema if not exists form_security_private;
revoke all on schema form_security_private from public, anon, authenticated;
grant usage on schema form_security_private to service_role;

create table if not exists form_security_private.form_submission_rate_limits (
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  form_kind text not null check (form_kind in ('booking', 'design_request', 'enquiry')),
  request_count integer not null check (request_count > 0),
  window_started_at timestamptz not null,
  primary key (ip_hash, form_kind)
);

alter table form_security_private.form_submission_rate_limits enable row level security;
revoke all on table form_security_private.form_submission_rate_limits from public, anon, authenticated;
grant select, insert, update, delete
  on table form_security_private.form_submission_rate_limits to service_role;

create or replace function public.consume_form_submission_rate_limit(
  p_ip_hash text,
  p_form_kind text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, form_security_private
as $function$
declare
  current_count integer;
  request_time timestamptz := statement_timestamp();
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$'
     or p_form_kind is null
     or p_form_kind not in ('booking', 'design_request', 'enquiry') then
    raise exception 'Invalid rate-limit key or form kind'
      using errcode = '22023';
  end if;

  insert into form_security_private.form_submission_rate_limits as limits (
    ip_hash,
    form_kind,
    request_count,
    window_started_at
  )
  values (p_ip_hash, p_form_kind, 1, request_time)
  on conflict (ip_hash, form_kind)
  do update set
    request_count = case
      when limits.window_started_at <= request_time - interval '1 hour' then 1
      else limits.request_count + 1
    end,
    window_started_at = case
      when limits.window_started_at <= request_time - interval '1 hour' then request_time
      else limits.window_started_at
    end
  returning request_count into current_count;

  return current_count <= 5;
end;
$function$;

revoke all on function public.consume_form_submission_rate_limit(text, text)
  from public, anon, authenticated;
grant execute on function public.consume_form_submission_rate_limit(text, text)
  to service_role;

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
  saved_request_id uuid;
  image_count integer := coalesce(cardinality(p_image_paths), 0);
  image_index integer;
begin
  if p_customer_name is null or length(btrim(p_customer_name)) not between 1 and 100
     or p_phone is null or length(btrim(p_phone)) not between 1 and 40
     or p_customization_requirements is null
     or length(btrim(p_customization_requirements)) not between 1 and 4000
     or p_submission_key is null or p_request_id is null then
    raise exception 'Invalid custom design request fields' using errcode = '22023';
  end if;

  if image_count > 5
     or image_count <> coalesce(cardinality(p_file_names), 0)
     or image_count <> coalesce(cardinality(p_mime_types), 0)
     or image_count <> coalesce(cardinality(p_byte_sizes), 0) then
    raise exception 'Invalid design request image metadata' using errcode = '22023';
  end if;

  select id into saved_request_id
  from public.design_requests
  where submission_key = p_submission_key;
  if saved_request_id is not null then
    return jsonb_build_object('request_id', saved_request_id, 'created', false);
  end if;

  insert into public.design_requests (
    customer_name, phone, email, service, event_date, event_location,
    customization_requirements, additional_message, design_notes,
    reference_photo_count, status, submission_key, id
  )
  values (
    btrim(p_customer_name), btrim(p_phone), p_email, p_service, p_event_date, p_event_location,
    btrim(p_customization_requirements), nullif(btrim(coalesce(p_additional_message, '')), ''),
    btrim(p_customization_requirements), image_count, 'new', p_submission_key, p_request_id
  )
  on conflict (submission_key) do nothing
  returning id into saved_request_id;

  if saved_request_id is null then
    select id into saved_request_id
    from public.design_requests
    where submission_key = p_submission_key;
    return jsonb_build_object('request_id', saved_request_id, 'created', false);
  end if;

  for image_index in 1..image_count loop
    if p_image_paths[image_index] is null
       or split_part(p_image_paths[image_index], '/', 1) <> p_request_id::text
       or p_file_names[image_index] is null
       or p_file_names[image_index] ~ '[/\\]'
       or p_mime_types[image_index] not in ('image/jpeg', 'image/png', 'image/webp')
       or p_byte_sizes[image_index] not between 1 and 5242880 then
      raise exception 'Invalid design request image metadata' using errcode = '22023';
    end if;

    insert into public.design_request_images (
      request_id, storage_path, file_name, mime_type, byte_size
    )
    values (
      saved_request_id,
      p_image_paths[image_index],
      p_file_names[image_index],
      p_mime_types[image_index],
      p_byte_sizes[image_index]
    );
  end loop;

  return jsonb_build_object('request_id', saved_request_id, 'created', true);
end;
$function$;

revoke all on function public.create_design_request_with_images(
  text, text, text, text, date, text, text, text, uuid, uuid, text[], text[], text[], bigint[]
) from public, anon, authenticated;
grant execute on function public.create_design_request_with_images(
  text, text, text, text, date, text, text, text, uuid, uuid, text[], text[], text[], bigint[]
) to service_role;

do $policies$
declare
  table_name text;
begin
  foreach table_name in array array['bookings', 'design_requests', 'enquiries'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('grant select on table public.%I to authenticated, service_role', table_name);
    execute format('grant update (status) on table public.%I to authenticated', table_name);
    execute format('grant insert on table public.%I to service_role', table_name);

    execute format(
      'drop policy if exists %I on public.%I',
      table_name || '_consolidated_admin_select',
      table_name
    );
    execute format(
      'create policy %I on public.%I as permissive for select to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))',
      table_name || '_consolidated_admin_select',
      table_name
    );
    execute format(
      'drop policy if exists %I on public.%I',
      table_name || '_consolidated_admin_select_guard',
      table_name
    );
    execute format(
      'create policy %I on public.%I as restrictive for select to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))',
      table_name || '_consolidated_admin_select_guard',
      table_name
    );
    execute format(
      'drop policy if exists %I on public.%I',
      table_name || '_consolidated_admin_update',
      table_name
    );
    execute format(
      'create policy %I on public.%I as permissive for update to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid()))) with check (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))',
      table_name || '_consolidated_admin_update',
      table_name
    );
    execute format(
      'drop policy if exists %I on public.%I',
      table_name || '_consolidated_admin_update_guard',
      table_name
    );
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid()))) with check (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))',
      table_name || '_consolidated_admin_update_guard',
      table_name
    );
  end loop;

  execute 'drop policy if exists design_request_images_consolidated_admin_select on public.design_request_images';
  execute 'create policy design_request_images_consolidated_admin_select on public.design_request_images as permissive for select to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))';
  execute 'drop policy if exists design_request_images_consolidated_admin_select_guard on public.design_request_images';
  execute 'create policy design_request_images_consolidated_admin_select_guard on public.design_request_images as restrictive for select to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))';

  execute 'drop policy if exists notification_deliveries_consolidated_admin_select on public.notification_deliveries';
  execute 'create policy notification_deliveries_consolidated_admin_select on public.notification_deliveries as permissive for select to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))';
  execute 'drop policy if exists notification_deliveries_consolidated_admin_select_guard on public.notification_deliveries';
  execute 'create policy notification_deliveries_consolidated_admin_select_guard on public.notification_deliveries as restrictive for select to authenticated using (exists (select 1 from public.admin_users where admin_users.user_id = (select auth.uid())))';
end
$policies$;

grant select on table public.design_request_images to authenticated, service_role;
grant select on table public.notification_deliveries to authenticated;
grant select, insert, update on table public.notification_deliveries to service_role;
grant select, insert on table public.bookings, public.design_requests, public.enquiries to service_role;

do $publication$
declare
  relation_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach relation_name in array array[
      'bookings', 'design_requests', 'design_request_images', 'enquiries', 'notification_deliveries'
    ] loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = relation_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', relation_name);
      end if;
    end loop;
  end if;
end
$publication$;

notify pgrst, 'reload schema';

commit;
