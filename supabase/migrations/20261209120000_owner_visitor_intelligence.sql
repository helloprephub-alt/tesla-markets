-- Owner authority, visitor intelligence and management event logging.
-- Prepared on an isolated feature branch. This migration is NOT applied to production.

create table if not exists public.admin_user_roles (
  user_id uuid primary key references public.customer_profiles(id) on delete cascade,
  role text not null check (role in ('owner','admin','analyst','support')),
  permissions text[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists admin_user_roles_single_owner
  on public.admin_user_roles ((role)) where role = 'owner';

alter table public.site_visits
  add column if not exists country_code text,
  add column if not exists country_name text,
  add column if not exists city text,
  add column if not exists region text,
  add column if not exists referrer_host text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists landing_path text,
  add column if not exists device_type text,
  add column if not exists browser_name text,
  add column if not exists os_name text;

alter table public.site_presence
  add column if not exists country_code text,
  add column if not exists country_name text,
  add column if not exists city text,
  add column if not exists region text,
  add column if not exists referrer_host text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists device_type text,
  add column if not exists browser_name text,
  add column if not exists os_name text,
  add column if not exists is_visible boolean not null default true,
  add column if not exists started_at timestamptz not null default now();

create table if not exists public.admin_login_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  event_type text not null default 'login' check (event_type in ('login','logout','session_refresh','login_failed')),
  user_agent text,
  device_type text,
  browser_name text,
  os_name text,
  created_at timestamptz not null default now()
);

alter table public.admin_user_roles enable row level security;
alter table public.admin_login_events enable row level security;

create or replace function public.has_admin_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.admin_user_roles r
    join public.customer_profiles p on p.id = r.user_id
    where r.user_id = (select auth.uid())
      and p.is_admin = true
      and (
        r.role = 'owner'
        or r.permissions @> array[p_permission]
        or r.permissions @> array['*']
      )
  );
$$;

create or replace function public.is_site_owner()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.admin_user_roles r
    join public.customer_profiles p on p.id = r.user_id
    where r.user_id = (select auth.uid())
      and r.role = 'owner'
      and p.is_admin = true
  );
$$;

revoke all on function public.has_admin_permission(text) from public;
revoke all on function public.is_site_owner() from public;
grant execute on function public.has_admin_permission(text) to authenticated;
grant execute on function public.is_site_owner() to authenticated;

drop policy if exists "Owner can view admin roles" on public.admin_user_roles;
create policy "Owner can view admin roles" on public.admin_user_roles
  for select to authenticated using (public.is_site_owner() or user_id = (select auth.uid()));
drop policy if exists "Owner can manage admin roles" on public.admin_user_roles;
create policy "Owner can manage admin roles" on public.admin_user_roles
  for all to authenticated using (public.is_site_owner()) with check (public.is_site_owner());

drop policy if exists "Owner can read admin login events" on public.admin_login_events;
create policy "Owner can read admin login events" on public.admin_login_events
  for select to authenticated using (public.is_site_owner());
drop policy if exists "Admins can record own login events" on public.admin_login_events;
create policy "Admins can record own login events" on public.admin_login_events
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.has_admin_permission('security.view'));

-- Preserve the existing single administrator as the owner only when the database
-- contains exactly one admin profile. If that invariant is not true, do not guess.
do $$
begin
  if (select count(*) from public.customer_profiles where is_admin = true) = 1 then
    insert into public.admin_user_roles (user_id, role, permissions)
    select id, 'owner', array['*']::text[]
    from public.customer_profiles where is_admin = true
    on conflict (user_id) do update
      set role = 'owner', permissions = array['*']::text[], updated_at = now();
  end if;
end $$;

create or replace function public.owner_set_admin_role(
  p_user_id uuid,
  p_role text,
  p_permissions text[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = public, auth
as $
begin
  if not public.is_site_owner() then
    raise exception 'Only the site owner can manage administrator roles';
  end if;
  if p_role not in ('admin','analyst','support') then
    raise exception 'Unsupported staff role';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'The owner cannot change their own role';
  end if;
  if not exists (select 1 from public.customer_profiles where id = p_user_id) then
    raise exception 'The selected customer profile does not exist';
  end if;
  update public.customer_profiles set is_admin = true, updated_at = now() where id = p_user_id;
  insert into public.admin_user_roles (user_id, role, permissions, created_by, updated_at)
  values (p_user_id, p_role, coalesce(p_permissions,'{}'), (select auth.uid()), now())
  on conflict (user_id) do update set
    role = excluded.role, permissions = excluded.permissions, updated_at = now();
  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'admin_role_assigned', 'customer_profile', p_user_id::text,
    jsonb_build_object('role',p_role,'permissions',coalesce(p_permissions,'{}')));
end;
$;

create or replace function public.owner_revoke_admin_role(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $
begin
  if not public.is_site_owner() then
    raise exception 'Only the site owner can manage administrator roles';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'The owner cannot revoke their own access';
  end if;
  if exists (select 1 from public.admin_user_roles where user_id = p_user_id and role = 'owner') then
    raise exception 'The owner role cannot be revoked through staff management';
  end if;
  delete from public.admin_user_roles where user_id = p_user_id;
  update public.customer_profiles set is_admin = false, updated_at = now() where id = p_user_id;
  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'admin_role_revoked', 'customer_profile', p_user_id::text, '{}'::jsonb);
end;
$;

revoke all on function public.owner_set_admin_role(uuid,text,text[]) from public;
revoke all on function public.owner_revoke_admin_role(uuid) from public;
grant execute on function public.owner_set_admin_role(uuid,text,text[]) to authenticated;
grant execute on function public.owner_revoke_admin_role(uuid) to authenticated;

create or replace function public.record_site_presence_intelligence(
  p_visitor_id text,
  p_page text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_new boolean;
begin
  if p_visitor_id is null or length(p_visitor_id) > 100
     or p_visitor_id !~ '^visitor_[a-fA-F0-9-]{36}$'
     or p_page is null or length(p_page) > 120 then
    raise exception 'Invalid visitor presence payload';
  end if;

  select not exists (
    select 1 from public.site_presence where visitor_id = p_visitor_id
  ) into v_is_new;

  insert into public.site_presence (
    visitor_id, page, last_seen_at, country_code, country_name, city, region,
    referrer_host, utm_source, utm_medium, utm_campaign,
    device_type, browser_name, os_name, is_visible
  ) values (
    p_visitor_id, p_page, now(),
    left(p_metadata->>'country_code', 8),
    left(p_metadata->>'country_name', 100),
    left(p_metadata->>'city', 100),
    left(p_metadata->>'region', 100),
    left(p_metadata->>'referrer_host', 180),
    left(p_metadata->>'utm_source', 120),
    left(p_metadata->>'utm_medium', 120),
    left(p_metadata->>'utm_campaign', 160),
    left(p_metadata->>'device_type', 40),
    left(p_metadata->>'browser_name', 60),
    left(p_metadata->>'os_name', 60),
    coalesce((p_metadata->>'is_visible')::boolean, true)
  )
  on conflict (visitor_id) do update set
    page = excluded.page,
    last_seen_at = now(),
    country_code = coalesce(excluded.country_code, site_presence.country_code),
    country_name = coalesce(excluded.country_name, site_presence.country_name),
    city = coalesce(excluded.city, site_presence.city),
    region = coalesce(excluded.region, site_presence.region),
    referrer_host = coalesce(excluded.referrer_host, site_presence.referrer_host),
    utm_source = coalesce(excluded.utm_source, site_presence.utm_source),
    utm_medium = coalesce(excluded.utm_medium, site_presence.utm_medium),
    utm_campaign = coalesce(excluded.utm_campaign, site_presence.utm_campaign),
    device_type = coalesce(excluded.device_type, site_presence.device_type),
    browser_name = coalesce(excluded.browser_name, site_presence.browser_name),
    os_name = coalesce(excluded.os_name, site_presence.os_name),
    is_visible = excluded.is_visible;

  if v_is_new then
    insert into public.admin_notifications (type, title, body, entity_type, entity_id, is_read, created_at)
    values (
      'new_visitor', 'New website visitor',
      'A new anonymous visitor has opened ' || left(p_page, 120) || '.',
      'site_presence', p_visitor_id, false, now()
    );
  end if;
end;
$$;

revoke all on function public.record_site_presence_intelligence(text,text,jsonb) from public;
grant execute on function public.record_site_presence_intelligence(text,text,jsonb) to anon, authenticated;

create or replace function public.notify_admins_of_investment_enquiry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.admin_notifications (type, title, body, entity_type, entity_id, is_read, created_at)
  values (
    'new_enquiry',
    'New investment enquiry',
    'A new investment enquiry has been submitted for ' || left(coalesce(new.opportunity, 'Investment information'), 180) || '.',
    'investment_enquiries',
    new.id::text,
    false,
    now()
  );
  return new;
end;
$$;

drop trigger if exists investment_enquiry_admin_notification on public.investment_enquiries;
create trigger investment_enquiry_admin_notification
  after insert on public.investment_enquiries
  for each row execute function public.notify_admins_of_investment_enquiry();

create index if not exists site_visits_created_at_idx on public.site_visits (created_at desc);
create index if not exists site_visits_country_created_at_idx on public.site_visits (country_code, created_at desc);
create index if not exists site_presence_last_seen_idx on public.site_presence (last_seen_at desc);
create index if not exists admin_login_events_created_at_idx on public.admin_login_events (created_at desc);
