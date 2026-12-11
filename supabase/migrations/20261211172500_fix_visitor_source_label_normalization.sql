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
    else left(regexp_replace(v_source, '^www[.]', ''), 50)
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
