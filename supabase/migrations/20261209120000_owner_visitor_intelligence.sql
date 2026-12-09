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

alter table public.support_conversations add column if not exists visitor_id text;
alter table public.investment_enquiries add column if not exists visitor_id text;
alter table public.vehicle_enquiries add column if not exists visitor_id text;
alter table public.store_orders add column if not exists visitor_id text;
alter table public.business_orders add column if not exists visitor_id text;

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

update public.site_presence set started_at = last_seen_at where started_at > last_seen_at;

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
      and (select auth.jwt()->>'aal') = 'aal2'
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
      and (select auth.jwt()->>'aal') = 'aal2'
  );
$$;

revoke all on function public.has_admin_permission(text) from public;
revoke all on function public.is_site_owner() from public;
grant execute on function public.has_admin_permission(text) to anon, authenticated;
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
  with check (
    user_id = (select auth.uid())
    and (
      public.has_admin_permission('customers.view')
      or public.has_admin_permission('analytics.view')
      or public.has_admin_permission('messages.view')
    )
  );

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

-- Replace legacy broad is_admin policies with explicit permission checks.
-- Customer-owned policies and public catalogue/content policies are preserved.

drop policy if exists "Admins insert audit logs" on public.admin_audit_logs;
drop policy if exists "Admins read audit logs" on public.admin_audit_logs;
create policy "Admins with security permission read audit logs" on public.admin_audit_logs
  for select to authenticated using (public.has_admin_permission('security.view'));
create policy "Admins with security permission insert audit logs" on public.admin_audit_logs
  for insert to authenticated with check (actor_id = (select auth.uid()) and public.has_admin_permission('security.view'));

drop policy if exists "Admins manage notifications" on public.admin_notifications;
create policy "Admins with notification permission read notifications" on public.admin_notifications
  for select to authenticated using (public.has_admin_permission('notifications.view'));
create policy "Admins with notification permission manage notifications" on public.admin_notifications
  for all to authenticated using (public.has_admin_permission('notifications.manage'))
  with check (public.has_admin_permission('notifications.manage'));

drop policy if exists "Admins manage their own push subscriptions" on public.admin_push_subscriptions;
create policy "Admins manage own push subscriptions" on public.admin_push_subscriptions
  for all to authenticated using (user_id = (select auth.uid()) and public.has_admin_permission('notifications.view'))
  with check (user_id = (select auth.uid()) and public.has_admin_permission('notifications.view'));

drop policy if exists "Admins manage admin tasks" on public.admin_tasks;
create policy "Admins with task permission read tasks" on public.admin_tasks
  for select to authenticated using (public.has_admin_permission('tasks.view'));
create policy "Admins with task permission manage tasks" on public.admin_tasks
  for all to authenticated using (public.has_admin_permission('tasks.manage'))
  with check (public.has_admin_permission('tasks.manage'));

drop policy if exists "Admins manage business orders" on public.business_orders;
create policy "Admins with order permission read business orders" on public.business_orders
  for select to authenticated using (public.has_admin_permission('orders.view'));
create policy "Admins with order permission manage business orders" on public.business_orders
  for all to authenticated using (public.has_admin_permission('orders.manage'))
  with check (public.has_admin_permission('orders.manage'));

drop policy if exists "Admins manage business payments" on public.business_payments;
create policy "Admins with order permission read business payments" on public.business_payments
  for select to authenticated using (public.has_admin_permission('orders.view'));
create policy "Admins with order permission manage business payments" on public.business_payments
  for all to authenticated using (public.has_admin_permission('orders.manage'))
  with check (public.has_admin_permission('orders.manage'));

drop policy if exists "Admins manage customer notes" on public.customer_admin_notes;
create policy "Admins with customer permission read notes" on public.customer_admin_notes
  for select to authenticated using (public.has_admin_permission('customers.view'));
create policy "Admins with customer permission manage notes" on public.customer_admin_notes
  for all to authenticated using (public.has_admin_permission('customers.manage'))
  with check (public.has_admin_permission('customers.manage'));

drop policy if exists "Admins can read customer profiles" on public.customer_profiles;
create policy "Admins with customer permission read profiles" on public.customer_profiles
  for select to authenticated using (public.has_admin_permission('customers.view'));

drop policy if exists "Admins delete customer reviews" on public.customer_reviews;
drop policy if exists "Admins update customer reviews" on public.customer_reviews;
drop policy if exists "Customers and admins can submit reviews" on public.customer_reviews;
drop policy if exists "Review readers can see published and admin-visible reviews" on public.customer_reviews;
create policy "Public and permitted admins read reviews" on public.customer_reviews
  for select to anon, authenticated
  using (status = 'published' or public.has_admin_permission('reviews.view'));
create policy "Customers submit own reviews" on public.customer_reviews
  for insert to authenticated with check (
    customer_id = (select auth.uid()) and status = 'pending' and verified_purchase = false
    and source = 'website'
    and length(trim(customer_name)) between 1 and 120
    and length(trim(review_text)) between 10 and 3000
  );
create policy "Admins import reviews" on public.customer_reviews
  for insert to authenticated with check (
    public.has_admin_permission('reviews.manage')
    and source in ('physical_record','admin_import')
    and (verified_purchase = false or order_reference is not null)
  );
create policy "Admins with review permission update reviews" on public.customer_reviews
  for update to authenticated using (public.has_admin_permission('reviews.manage'))
  with check (public.has_admin_permission('reviews.manage'));
create policy "Admins with review permission delete reviews" on public.customer_reviews
  for delete to authenticated using (public.has_admin_permission('reviews.manage'));

drop policy if exists "Admins read email event logs" on public.email_notification_events;
create policy "Admins with notification permission read email events" on public.email_notification_events
  for select to authenticated using (public.has_admin_permission('notifications.view'));
drop policy if exists "Admins read email outbox" on public.email_notification_outbox;
create policy "Admins with notification permission read email outbox" on public.email_notification_outbox
  for select to authenticated using (public.has_admin_permission('notifications.view'));

drop policy if exists "Admins manage investment enquiries" on public.investment_enquiries;
create policy "Admins with enquiry permission read investment enquiries" on public.investment_enquiries
  for select to authenticated using (public.has_admin_permission('enquiries.view'));
create policy "Admins with enquiry permission manage investment enquiries" on public.investment_enquiries
  for update to authenticated using (public.has_admin_permission('enquiries.manage'))
  with check (public.has_admin_permission('enquiries.manage'));
create policy "Admins with enquiry permission delete investment enquiries" on public.investment_enquiries
  for delete to authenticated using (public.has_admin_permission('enquiries.manage'));

drop policy if exists "Admins delete product commerce metadata" on public.product_commerce_metadata;
drop policy if exists "Admins insert product commerce metadata" on public.product_commerce_metadata;
drop policy if exists "Admins update product commerce metadata" on public.product_commerce_metadata;
create policy "Admins manage product commerce metadata" on public.product_commerce_metadata
  for all to authenticated using (public.has_admin_permission('content.manage'))
  with check (public.has_admin_permission('content.manage'));

drop policy if exists "Admins read clicks" on public.site_clicks;
create policy "Admins with analytics permission read clicks" on public.site_clicks
  for select to authenticated using (public.has_admin_permission('analytics.view'));

drop policy if exists "Admins read visitor presence" on public.site_presence;
create policy "Admins with visitor permission read presence" on public.site_presence
  for select to authenticated using (public.has_admin_permission('visitors.view'));

drop policy if exists "Site settings: admin manage" on public.site_settings;
create policy "Admins with settings permission read all settings" on public.site_settings
  for select to authenticated using (public.has_admin_permission('settings.view') or public.has_admin_permission('content.manage'));
create policy "Admins with content permission manage settings" on public.site_settings
  for all to authenticated using (public.has_admin_permission('content.manage'))
  with check (public.has_admin_permission('content.manage'));

drop policy if exists "Admins read page visits" on public.site_visits;
create policy "Admins with analytics permission read page visits" on public.site_visits
  for select to authenticated using (public.has_admin_permission('analytics.view'));

drop policy if exists "Tesla admins read shop orders" on public.store_orders;
drop policy if exists "Tesla admins update shop orders" on public.store_orders;
create policy "Admins with order permission read shop orders" on public.store_orders
  for select to authenticated using (public.has_admin_permission('orders.view'));
create policy "Admins with order permission update shop orders" on public.store_orders
  for update to authenticated using (public.has_admin_permission('orders.manage'))
  with check (public.has_admin_permission('orders.manage'));

drop policy if exists "Tesla admins read shop payment proof metadata" on public.store_payment_submissions;
drop policy if exists "Tesla admins review shop payment proof metadata" on public.store_payment_submissions;
create policy "Admins with order permission read payment proof metadata" on public.store_payment_submissions
  for select to authenticated using (public.has_admin_permission('orders.view'));
create policy "Admins with order permission review payment proofs" on public.store_payment_submissions
  for update to authenticated using (public.has_admin_permission('orders.manage'))
  with check (public.has_admin_permission('orders.manage'));

drop policy if exists "admin update conversation" on public.support_conversations;
drop policy if exists "conversation customer or admin read" on public.support_conversations;
create policy "Admins with message permission read conversations" on public.support_conversations
  for select to authenticated using (public.has_admin_permission('messages.view'));
create policy "Admins with enquiry permission update conversations" on public.support_conversations
  for update to authenticated using (public.has_admin_permission('enquiries.manage'))
  with check (public.has_admin_permission('enquiries.manage'));
create policy "Customers read own conversations" on public.support_conversations
  for select to authenticated using (customer_id = (select auth.uid()));

drop policy if exists "message sender is owner or admin" on public.support_messages;
drop policy if exists "messages customer or admin read" on public.support_messages;
create policy "Customers and permitted admins read messages" on public.support_messages
  for select to authenticated using (
    exists (select 1 from public.support_conversations c
      where c.id = support_messages.conversation_id
      and (c.customer_id = (select auth.uid()) or public.has_admin_permission('messages.view')))
  );
create policy "Customers and permitted admins send messages" on public.support_messages
  for insert to authenticated with check (
    sender_id = (select auth.uid())
    and (
      (sender_role = 'customer' and exists (
        select 1 from public.support_conversations c
        where c.id = support_messages.conversation_id and c.customer_id = (select auth.uid())
      ))
      or
      (sender_role = 'management' and public.has_admin_permission('messages.reply') and exists (
        select 1 from public.support_conversations c
        where c.id = support_messages.conversation_id
      ))
    )
  );

drop policy if exists "Tesla admins can read translation issues" on public.translation_issues;
create policy "Admins with translation permission read translation issues" on public.translation_issues
  for select to authenticated using (public.has_admin_permission('translation.view'));

drop policy if exists "Admins manage vehicle catalogue" on public.vehicle_catalog;
create policy "Admins with catalogue permission read vehicle catalogue" on public.vehicle_catalog
  for select to authenticated using (public.has_admin_permission('catalogue.view'));
create policy "Admins with catalogue permission manage vehicle catalogue" on public.vehicle_catalog
  for all to authenticated using (public.has_admin_permission('catalogue.manage'))
  with check (public.has_admin_permission('catalogue.manage'));

drop policy if exists "admin update enquiry" on public.vehicle_enquiries;
drop policy if exists "enquiry owner or admin read" on public.vehicle_enquiries;
create policy "Admins with enquiry permission read vehicle enquiries" on public.vehicle_enquiries
  for select to authenticated using (public.has_admin_permission('enquiries.view'));
create policy "Admins with enquiry permission update vehicle enquiries" on public.vehicle_enquiries
  for update to authenticated using (public.has_admin_permission('enquiries.manage'))
  with check (public.has_admin_permission('enquiries.manage'));
create policy "Customers read own vehicle enquiries" on public.vehicle_enquiries
  for select to authenticated using (customer_id = (select auth.uid()));


create or replace function public.notify_admins_of_business_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.admin_notifications (type, title, body, entity_type, entity_id, is_read, created_at)
  values (
    'new_order', 'New business order',
    'A new ' || left(coalesce(new.item_type,'business'),80) || ' order ' ||
    left(coalesce(new.order_reference,new.id::text),80) || ' has been created.',
    'business_orders', new.id::text, false, now()
  );
  return new;
end;
$$;

drop trigger if exists business_order_admin_notification on public.business_orders;
create trigger business_order_admin_notification
  after insert on public.business_orders
  for each row execute function public.notify_admins_of_business_order();

create or replace function public.notify_admins_of_admin_login()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.admin_notifications (type, title, body, entity_type, entity_id, is_read, created_at)
  values (
    'admin_login', 'Administrator sign-in',
    'An administrator account signed in: ' || left(coalesce(new.email,'account'),180) || '.',
    'admin_login_events', new.id::text, false, now()
  );
  return new;
end;
$$;

drop trigger if exists admin_login_notification on public.admin_login_events;
create trigger admin_login_notification
  after insert on public.admin_login_events
  for each row execute function public.notify_admins_of_admin_login();


-- New visitor events remain in-app/realtime only; avoid emailing the owner for every anonymous browser session.
create or replace function public.tesla_queue_admin_notification_email()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare a record;
begin
  if new.type = 'new_visitor' then
    return new;
  end if;
  for a in
    select u.id, u.email, coalesce(p.display_name, u.raw_user_meta_data->>'name', 'Tesla Markets Admin') as display_name
    from auth.users u
    join public.customer_profiles p on p.id = u.id
    where p.is_admin = true and u.email is not null
  loop
    perform public.queue_tesla_email(
      'admin-notification:' || new.id || ':admin:' || a.id,
      'admin_alert',
      a.email,
      a.display_name,
      a.id,
      jsonb_build_object(
        'notification_type', new.type,
        'title', new.title,
        'body', left(new.body, 1200),
        'entity_type', new.entity_type,
        'entity_id', new.entity_id,
        'created_at', new.created_at
      ),
      'admin'
    );
  end loop;
  return new;
end;
$function$;


-- Record privileged management changes without copying customer PII into the audit log.
create or replace function public.audit_admin_table_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $audit$
declare
  v_new jsonb := '{}'::jsonb;
  v_old jsonb := '{}'::jsonb;
  v_entity_id text;
  v_changes jsonb := '{}'::jsonb;
  v_key text;
begin
  if (select auth.uid()) is null
     or (select auth.jwt()->>'aal') <> 'aal2'
     or not exists (
       select 1 from public.admin_user_roles r
       join public.customer_profiles p on p.id = r.user_id
       where r.user_id = (select auth.uid()) and p.is_admin = true
     ) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  v_entity_id := coalesce(
    v_new->>'id', v_old->>'id',
    v_new->>'key', v_old->>'key',
    v_new->>'order_reference', v_old->>'order_reference',
    v_new->>'visitor_id', v_old->>'visitor_id',
    v_new->>'product_id', v_old->>'product_id',
    v_new->>'customer_id', v_old->>'customer_id',
    v_new->>'user_id', v_old->>'user_id'
  );

  foreach v_key in array array['status','is_read','is_published','availability','crm_stage','responder_paused','role','permissions','assigned_to','tracking_number','tracking_url'] loop
    if v_old ? v_key or v_new ? v_key then
      if v_old->v_key is distinct from v_new->v_key then
        v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('from',v_old->v_key,'to',v_new->v_key));
      end if;
    end if;
  end loop;

  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    (select auth.uid()),
    lower(tg_op) || '_' || tg_table_name,
    tg_table_name,
    v_entity_id,
    jsonb_build_object('operation',tg_op,'table',tg_table_name,'changes',v_changes)
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$audit$;

revoke all on function public.audit_admin_table_change() from public;

drop trigger if exists trg_audit_admin_admin_notifications on public.admin_notifications;
create trigger trg_audit_admin_admin_notifications
  after insert or update or delete on public.admin_notifications
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_admin_tasks on public.admin_tasks;
create trigger trg_audit_admin_admin_tasks
  after insert or update or delete on public.admin_tasks
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_admin_push_subscriptions on public.admin_push_subscriptions;
create trigger trg_audit_admin_admin_push_subscriptions
  after insert or update or delete on public.admin_push_subscriptions
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_business_orders on public.business_orders;
create trigger trg_audit_admin_business_orders
  after insert or update or delete on public.business_orders
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_business_payments on public.business_payments;
create trigger trg_audit_admin_business_payments
  after insert or update or delete on public.business_payments
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_customer_admin_notes on public.customer_admin_notes;
create trigger trg_audit_admin_customer_admin_notes
  after insert or update or delete on public.customer_admin_notes
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_customer_reviews on public.customer_reviews;
create trigger trg_audit_admin_customer_reviews
  after insert or update or delete on public.customer_reviews
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_investment_enquiries on public.investment_enquiries;
create trigger trg_audit_admin_investment_enquiries
  after insert or update or delete on public.investment_enquiries
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_product_commerce_metadata on public.product_commerce_metadata;
create trigger trg_audit_admin_product_commerce_metadata
  after insert or update or delete on public.product_commerce_metadata
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_site_settings on public.site_settings;
create trigger trg_audit_admin_site_settings
  after insert or update or delete on public.site_settings
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_store_orders on public.store_orders;
create trigger trg_audit_admin_store_orders
  after insert or update or delete on public.store_orders
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_store_payment_submissions on public.store_payment_submissions;
create trigger trg_audit_admin_store_payment_submissions
  after insert or update or delete on public.store_payment_submissions
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_support_messages on public.support_messages;
create trigger trg_audit_admin_support_messages
  after insert or update or delete on public.support_messages
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_support_conversations on public.support_conversations;
create trigger trg_audit_admin_support_conversations
  after insert or update or delete on public.support_conversations
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_vehicle_catalog on public.vehicle_catalog;
create trigger trg_audit_admin_vehicle_catalog
  after insert or update or delete on public.vehicle_catalog
  for each row execute function public.audit_admin_table_change();

drop trigger if exists trg_audit_admin_vehicle_enquiries on public.vehicle_enquiries;
create trigger trg_audit_admin_vehicle_enquiries
  after insert or update or delete on public.vehicle_enquiries
  for each row execute function public.audit_admin_table_change();

