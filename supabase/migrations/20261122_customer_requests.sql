-- Customer-submitted design requests and contact enquiries.
-- Public visitors can insert only; only public.admin_users members can read,
-- and only admins can update request/enquiry status. This migration is for review only.

begin;

create table if not exists public.design_requests (
  id uuid primary key default gen_random_uuid(),
  customer_name text,
  phone text,
  couple_initials text,
  event_date date,
  favourite_motifs text,
  preferred_style text,
  design_notes text,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  topic text not null,
  message text not null,
  status text not null default 'new'
    constraint enquiries_status_check
    check (status in ('new', 'replied', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.design_requests
  add column if not exists status text not null default 'new';
alter table public.enquiries
  add column if not exists status text not null default 'new';
alter table public.design_requests alter column status set default 'new';
alter table public.design_requests alter column status set not null;
alter table public.enquiries alter column status set default 'new';
alter table public.enquiries alter column status set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.design_requests'::regclass
      and conname = 'design_requests_status_check'
  ) then
    alter table public.design_requests
      add constraint design_requests_status_check
      check (status in ('new', 'in_progress', 'completed'));
  end if;
end
$$;

create index if not exists design_requests_created_at_idx
  on public.design_requests (created_at desc);
create index if not exists enquiries_created_at_idx
  on public.enquiries (created_at desc);

alter table public.design_requests enable row level security;
alter table public.enquiries enable row level security;

revoke all on table public.design_requests from public, anon, authenticated;
revoke all on table public.enquiries from public, anon, authenticated;
revoke insert (id, customer_name, phone, couple_initials, event_date, favourite_motifs, preferred_style, design_notes, status, created_at)
  on table public.design_requests from public, anon, authenticated;
revoke insert (id, name, email, topic, message, status, created_at)
  on table public.enquiries from public, anon, authenticated;
revoke update (id, customer_name, phone, couple_initials, event_date, favourite_motifs, preferred_style, design_notes, status, created_at)
  on table public.design_requests from public, anon, authenticated;
revoke update (id, name, email, topic, message, status, created_at)
  on table public.enquiries from public, anon, authenticated;

grant insert (customer_name, phone, couple_initials, event_date, favourite_motifs, preferred_style, design_notes)
  on table public.design_requests to anon, authenticated;
grant select on table public.design_requests to authenticated;
grant update (status) on table public.design_requests to authenticated;

grant insert (name, email, topic, message)
  on table public.enquiries to anon, authenticated;
grant select on table public.enquiries to authenticated;
grant update (status) on table public.enquiries to authenticated;

drop policy if exists "Public can submit design requests" on public.design_requests;
create policy "Public can submit design requests"
  on public.design_requests
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Admins can read design requests" on public.design_requests;
create policy "Admins can read design requests"
  on public.design_requests
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

drop policy if exists "Only admins may read design requests" on public.design_requests;
create policy "Only admins may read design requests"
  on public.design_requests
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

drop policy if exists "Admins can update design request status" on public.design_requests;
create policy "Admins can update design request status"
  on public.design_requests
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

drop policy if exists "Only admins may update design requests" on public.design_requests;
create policy "Only admins may update design requests"
  on public.design_requests
  as restrictive
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

drop policy if exists "Public can submit enquiries" on public.enquiries;
create policy "Public can submit enquiries"
  on public.enquiries
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Admins can read enquiries" on public.enquiries;
create policy "Admins can read enquiries"
  on public.enquiries
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

drop policy if exists "Only admins may read enquiries" on public.enquiries;
create policy "Only admins may read enquiries"
  on public.enquiries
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

drop policy if exists "Admins can update enquiry status" on public.enquiries;
create policy "Admins can update enquiry status"
  on public.enquiries
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

drop policy if exists "Only admins may update enquiries" on public.enquiries;
create policy "Only admins may update enquiries"
  on public.enquiries
  as restrictive
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.admin_users
      where admin_users.user_id = (select auth.uid())
    )
  );

commit;
