-- Add privacy-minimised approximate visitor geography and event notifications.
-- Coordinates and raw IP addresses are deliberately not stored.
alter table public.site_visits
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists region text,
  add column if not exists source text,
  add column if not exists referrer_host text;

alter table public.site_presence
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists region text,
  add column if not exists source text,
  add column if not exists referrer_host text;

alter table public.support_conversations
  add column if not exists visitor_id text,
  add column if not exists visitor_country text,
  add column if not exists visitor_city text,
  add column if not exists visitor_region text,
  add column if not exists visitor_source text;

create index if not exists support_conversations_visitor_id_idx
  on public.support_conversations(visitor_id)
  where visitor_id is not null;

create index if not exists site_presence_last_seen_idx
  on public.site_presence(last_seen_at desc);

-- One durable in-app/email notification for the first observed page view per visitor.
create unique index if not exists admin_notifications_new_visitor_once
  on public.admin_notifications(entity_type, entity_id)
  where type = 'new_visitor' and entity_id is not null;

create or replace function public.notify_admins_of_first_visitor()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  visitor_label text;
begin
  if new.visitor_id is null or new.visitor_id = '' then
    return new;
  end if;

  visitor_label := coalesce(
    nullif(concat_ws(', ', nullif(new.city,''), nullif(new.country,'')), ''),
    'Location unavailable'
  );

  insert into public.admin_notifications(type,title,body,entity_type,entity_id,is_read,created_at)
  values(
    'new_visitor',
    'New website visitor',
    left(visitor_label || ' · ' || coalesce(nullif(new.source,''),'Direct') || ' · ' || new.page, 240),
    'visitor',
    new.visitor_id,
    false,
    now()
  )
  on conflict (entity_type,entity_id) where type = 'new_visitor' and entity_id is not null
  do nothing;

  return new;
end;
$function$;

drop trigger if exists trg_notify_admins_of_first_visitor on public.site_visits;
create trigger trg_notify_admins_of_first_visitor
after insert on public.site_visits
for each row execute function public.notify_admins_of_first_visitor();

-- Store orders get an in-app/email event. Existing store-order Web Push remains
-- owned by trg_notify_admins_of_store_order to avoid duplicate push alerts.
create or replace function public.notify_admins_of_new_store_order()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.status = 'saved_for_later' then
    return new;
  end if;

  insert into public.admin_notifications(type,title,body,entity_type,entity_id,is_read,created_at)
  values(
    'new_order',
    'New customer order',
    left('Order ' || coalesce(nullif(new.order_reference,''),new.id::text) || ' · ' || coalesce(nullif(new.customer_name,''),'Customer'), 240),
    'store_order',
    new.id::text,
    false,
    now()
  )
  on conflict do nothing;

  return new;
end;
$function$;

drop trigger if exists trg_admin_notification_new_store_order on public.store_orders;
create trigger trg_admin_notification_new_store_order
after insert on public.store_orders
for each row execute function public.notify_admins_of_new_store_order();

-- New visitor and administrator-login events also use the existing Web Push gateway.
create or replace function public.push_admin_security_and_visitor_alerts()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_subscriptions jsonb;
  v_secret text;
  v_title text;
  v_url text;
begin
  if new.type not in ('new_visitor','admin_login') then
    return new;
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'endpoint', active_sub.endpoint,
      'keys', jsonb_build_object('p256dh',active_sub.p256dh,'auth',active_sub.auth)
    )),
    '[]'::jsonb
  )
  into v_subscriptions
  from (
    select distinct on (s.user_id)
      s.user_id,s.endpoint,s.p256dh,s.auth
    from public.admin_push_subscriptions s
    join public.customer_profiles cp on cp.id=s.user_id and cp.is_admin=true
    where s.endpoint is not null and s.p256dh is not null and s.auth is not null
      and (s.expiration_time is null or s.expiration_time>now())
    order by s.user_id,s.updated_at desc nulls last,s.created_at desc
  ) active_sub;

  if jsonb_array_length(v_subscriptions)=0 then
    return new;
  end if;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name='tesla_markets_push_webhook_secret'
  limit 1;

  if v_secret is null or v_secret='' then
    raise warning 'Tesla Markets push webhook secret is not configured in Vault';
    return new;
  end if;

  v_title := case when new.type='admin_login' then 'Administrator sign-in' else 'New website visitor' end;
  v_url := case when new.type='admin_login'
    then '/admin.html?page=admin&app=tesla-markets-admin&section=security'
    else '/admin.html?page=admin&app=tesla-markets-admin&section=visitors'
  end;

  perform net.http_post(
    url:='https://tesla-markets.vercel.app/api/push-notify',
    body:=jsonb_build_object(
      'record',jsonb_build_object(
        'id',new.id,
        'body',left(coalesce(new.body,new.title),180),
        'customer_name','Tesla Markets',
        'url',v_url
      ),
      'subscriptions',v_subscriptions
    ),
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'x-tesla-push-secret',v_secret
    ),
    timeout_milliseconds:=20000
  );

  return new;
end;
$function$;

drop trigger if exists trg_push_admin_security_visitor_alerts on public.admin_notifications;
create trigger trg_push_admin_security_visitor_alerts
after insert on public.admin_notifications
for each row
when (new.type in ('new_visitor','admin_login'))
execute function public.push_admin_security_and_visitor_alerts();

revoke all on function public.notify_admins_of_first_visitor() from public, anon, authenticated;
revoke all on function public.notify_admins_of_new_store_order() from public, anon, authenticated;
revoke all on function public.push_admin_security_and_visitor_alerts() from public, anon, authenticated;
