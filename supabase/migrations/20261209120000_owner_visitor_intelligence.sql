-- Owner authority, staff permissions, and first-party visitor intelligence.
-- Prepared for review; this migration is NOT applied to production by this change.

create table if not exists public.admin_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','analyst','support','commerce')),
  permissions jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_memberships_permissions_array check (jsonb_typeof(permissions) = 'array')
);

create table if not exists public.visitor_intelligence (
  visitor_id text primary key check (length(visitor_id) between 8 and 100),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  first_page text,
  last_page text,
  referrer_host text,
  source text,
  medium text,
  campaign text,
  device_type text,
  browser text,
  country_code text,
  country_name text,
  region text,
  city text,
  linked_customer_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_login_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  event_type text not null check (event_type in ('login_success','login_failure','logout','mfa_enrolled','mfa_verified','session_revoked')),
  ip_country text,
  user_agent_family text,
  created_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);

create index if not exists visitor_intelligence_last_seen_idx on public.visitor_intelligence(last_seen_at desc);
create index if not exists visitor_intelligence_country_idx on public.visitor_intelligence(country_code);
create index if not exists visitor_intelligence_source_idx on public.visitor_intelligence(source);
create index if not exists admin_login_events_created_idx on public.admin_login_events(created_at desc);

alter table public.admin_memberships enable row level security;
alter table public.visitor_intelligence enable row level security;
alter table public.admin_login_events enable row level security;

-- Bootstrap only when the existing installation has exactly one admin.
-- This avoids guessing which account owns the business if multiple admins exist.
do $$
declare
  admin_count integer;
  bootstrap_user uuid;
begin
  select count(*), (array_agg(id order by created_at asc))[1]
    into admin_count, bootstrap_user
  from public.customer_profiles
  where is_admin is true;

  if admin_count = 1 and bootstrap_user is not null then
    insert into public.admin_memberships(user_id, role, permissions, created_by)
    values (bootstrap_user, 'owner', '["*"]'::jsonb, bootstrap_user)
    on conflict (user_id) do nothing;
  end if;
end $$;

create or replace function public.has_admin_permission(p_permission text default '*')
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.admin_memberships m
    where m.user_id = (select auth.uid())
      and (
        m.role = 'owner'
        or m.permissions ? '*'
        or m.permissions ? p_permission
      )
  );
$$;

revoke all on function public.has_admin_permission(text) from public;
grant execute on function public.has_admin_permission(text) to authenticated;

drop policy if exists "admin_memberships_self_or_owner_read" on public.admin_memberships;
create policy "admin_memberships_self_or_owner_read"
on public.admin_memberships for select to authenticated
using (user_id = (select auth.uid()) or public.has_admin_permission('team.manage'));

drop policy if exists "admin_memberships_owner_manage" on public.admin_memberships;
create policy "admin_memberships_owner_manage"
on public.admin_memberships for all to authenticated
using (public.has_admin_permission('team.manage') and role <> 'owner')
with check (public.has_admin_permission('team.manage') and role <> 'owner');

drop policy if exists "visitor_intelligence_owner_read" on public.visitor_intelligence;
create policy "visitor_intelligence_owner_read"
on public.visitor_intelligence for select to authenticated
using (public.has_admin_permission('visitors.read'));

drop policy if exists "visitor_intelligence_public_first_touch_insert" on public.visitor_intelligence;
create policy "visitor_intelligence_public_first_touch_insert"
on public.visitor_intelligence for insert to anon, authenticated
with check (
  length(visitor_id) between 8 and 100
  and (country_code is null or length(country_code) = 2)
  and (city is null or length(city) <= 120)
  and (region is null or length(region) <= 120)
  and (first_page is null or length(first_page) <= 300)
  and (last_page is null or length(last_page) <= 300)
  and (referrer_host is null or length(referrer_host) <= 180)
  and (source is null or length(source) <= 120)
  and (medium is null or length(medium) <= 120)
  and (campaign is null or length(campaign) <= 180)
  and (device_type is null or device_type in ('mobile','tablet','desktop','unknown'))
  and (browser is null or length(browser) <= 80)
);

drop policy if exists "admin_login_events_owner_read" on public.admin_login_events;
create policy "admin_login_events_owner_read"
on public.admin_login_events for select to authenticated
using (public.has_admin_permission('security.read'));

-- Existing admin notification centre receives investment-intake alerts.
create or replace function public.notify_admins_of_investment_enquiry()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.admin_notifications(title, body, type, is_read, created_at)
  values (
    'New investment enquiry',
    'A new investment enquiry has been received and is ready for review.',
    'investment_enquiry',
    false,
    now()
  );
  return new;
end;
$$;

drop trigger if exists notify_admins_on_investment_enquiry on public.investment_enquiries;
create trigger notify_admins_on_investment_enquiry
after insert on public.investment_enquiries
for each row execute function public.notify_admins_of_investment_enquiry();

-- First-seen visitor alert. The primary key ensures one row/alert per browser visitor id.
create or replace function public.notify_admins_of_new_visitor()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.admin_notifications(title, body, type, is_read, created_at)
  values (
    'New website visitor',
    'A new anonymous browser has started a website session.',
    'new_visitor',
    false,
    now()
  );
  return new;
end;
$$;

drop trigger if exists notify_admins_on_new_visitor on public.visitor_intelligence;
create trigger notify_admins_on_new_visitor
after insert on public.visitor_intelligence
for each row execute function public.notify_admins_of_new_visitor();

revoke all on function public.notify_admins_of_investment_enquiry() from public, anon, authenticated;
revoke all on function public.notify_admins_of_new_visitor() from public, anon, authenticated;

grant select on public.admin_memberships, public.visitor_intelligence, public.admin_login_events to authenticated;
grant insert on public.visitor_intelligence to anon, authenticated;
