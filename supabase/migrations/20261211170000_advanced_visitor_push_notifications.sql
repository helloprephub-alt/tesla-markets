-- Advanced visitor push notifications. This changes only visitor notification formatting and cadence.
create or replace function public.notify_admins_of_first_visitor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_country_code text;
  v_country_name text;
  v_city text;
  v_location text;
  v_flag text;
  v_source text;
  v_page text;
  v_device text;
  v_browser text;
  v_visitor_type text;
  v_title text;
  v_body text;
begin
  if new.visitor_id is null or new.visitor_id = '' then
    return new;
  end if;

  v_country_code := case
    when new.country_code ~ '^[A-Z]{2}$'
      and coalesce(nullif(new.country_name,''), nullif(new.country,'')) is not null
    then new.country_code
    else null
  end;

  if v_country_code is not null then
    v_country_name := coalesce(nullif(new.country_name,''), nullif(new.country,''), v_country_code);
    v_city := nullif(btrim(coalesce(new.city,'')), '');
    v_flag := chr(127397 + ascii(substr(v_country_code,1,1)))
           || chr(127397 + ascii(substr(v_country_code,2,1)));
    v_location := v_flag || ' ' || coalesce(v_city || ', ', '') || v_country_name;
  else
    -- Never display a city or guessed country without a valid country code.
    v_location := 'Location unavailable';
  end if;

  v_source := coalesce(
    nullif(btrim(new.utm_source),''),
    nullif(btrim(new.source),''),
    nullif(btrim(new.referrer_host),''),
    'Direct'
  );
  v_source := case
    when lower(v_source) like '%pinterest%' then 'Pinterest'
    when lower(v_source) like '%google%' then 'Google'
    when lower(v_source) like '%facebook%' then 'Facebook'
    when lower(v_source) like '%instagram%' then 'Instagram'
    when lower(v_source) like '%tiktok%' then 'TikTok'
    when lower(v_source) like '%youtube%' then 'YouTube'
    when lower(v_source) like '%linkedin%' then 'LinkedIn'
    when lower(v_source) like '%bing%' then 'Bing'
    when lower(v_source) in ('direct','(direct)','none') then 'Direct'
    else left(regexp_replace(v_source, '^www\\.', ''), 50)
  end;

  v_page := case
    when nullif(btrim(new.landing_path),'') is not null and btrim(new.landing_path) <> '/'
      then btrim(new.landing_path)
    else coalesce(nullif(btrim(new.page),''), nullif(btrim(new.landing_path),''), 'Website')
  end;
  v_page := left(regexp_replace(v_page, '^landing:', ''), 70);
  v_page := initcap(replace(replace(v_page, '/', ' / '), '-', ' '));
  v_device := coalesce(nullif(new.os_name,''), nullif(new.device_type,''), 'Device unavailable');
  v_browser := coalesce(nullif(new.browser_name,''), 'Browser unavailable');

  if exists (
    select 1
    from public.site_visits prior
    where prior.visitor_id = new.visitor_id
      and prior.id <> new.id
      and prior.created_at <= new.created_at
  ) then
    v_visitor_type := 'returning';
    v_title := 'Returning website visit';
  else
    v_visitor_type := 'new';
    v_title := 'New website visit';
  end if;

  v_body := left(concat_ws(' · ',
    v_location,
    'Source: ' || v_source,
    'Page: ' || v_page,
    v_device,
    v_browser,
    initcap(v_visitor_type) || ' visitor'
  ), 240);

  if v_visitor_type = 'new' then
    insert into public.admin_notifications(type,title,body,entity_type,entity_id,is_read,created_at)
    values('new_visitor',v_title,v_body,'visitor',new.visitor_id,false,now())
    on conflict (entity_type,entity_id)
      where type = 'new_visitor' and entity_id is not null
    do nothing;
  elsif not exists (
    select 1
    from public.admin_notifications existing
    where existing.type = 'returning_visitor'
      and existing.entity_type = 'visitor'
      and existing.entity_id = new.visitor_id
      and existing.created_at > now() - interval '24 hours'
  ) then
    insert into public.admin_notifications(type,title,body,entity_type,entity_id,is_read,created_at)
    values('returning_visitor',v_title,v_body,'visitor',new.visitor_id,false,now());
  end if;

  return new;
end;
$function$;

create or replace function public.push_admin_security_and_visitor_alerts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscriptions jsonb;
  v_secret text;
  v_title text;
  v_url text;
begin
  if new.type not in ('new_visitor','returning_visitor','admin_login') then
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
    when new.type='returning_visitor' then 'Returning website visit'
    else 'New website visit'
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
        'title',v_title,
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
