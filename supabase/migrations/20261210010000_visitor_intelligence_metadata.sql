-- Visitor Intelligence: additive metadata only; existing visit and presence rows are preserved.
alter table public.site_presence
  add column if not exists country_code text,
  add column if not exists country_name text,
  add column if not exists device_type text,
  add column if not exists browser_name text,
  add column if not exists os_name text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists is_visible boolean not null default true,
  add column if not exists location_source text,
  add column if not exists started_at timestamptz not null default now();

alter table public.site_visits
  add column if not exists country_code text,
  add column if not exists country_name text,
  add column if not exists device_type text,
  add column if not exists browser_name text,
  add column if not exists os_name text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists landing_path text,
  add column if not exists is_visible boolean not null default true,
  add column if not exists location_source text;

create index if not exists site_presence_last_seen_at_idx on public.site_presence (last_seen_at desc);
create index if not exists site_visits_created_at_country_idx on public.site_visits (created_at desc, country_code);


-- Deliver push alerts for each page entry while keeping routine page activity out of admin email.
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
  if new.type not in ('new_visitor','visitor_page_view','admin_login') then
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

  v_title := case
    when new.type='admin_login' then 'Administrator sign-in'
    when new.type='visitor_page_view' then 'Visitor page activity'
    else 'New website visitor'
  end;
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
when (new.type = any (array['new_visitor'::text, 'visitor_page_view'::text, 'admin_login'::text]))
execute function public.push_admin_security_and_visitor_alerts();

create or replace function public.tesla_queue_admin_notification_email()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare a record;
begin
  -- Page-by-page visitor activity is delivered through push and the admin inbox,
  -- not email, to avoid flooding the administrator's mailbox.
  if new.type = 'visitor_page_view' then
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
