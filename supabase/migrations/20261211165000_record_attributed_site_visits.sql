create or replace function public.record_site_visit(
  p_page text,
  p_visitor_id text,
  p_referrer_host text default null,
  p_landing_path text default null,
  p_utm_source text default null,
  p_utm_medium text default null,
  p_utm_campaign text default null,
  p_country_code text default null,
  p_country_name text default null,
  p_city text default null,
  p_region text default null,
  p_device_type text default null,
  p_browser_name text default null,
  p_os_name text default null,
  p_location_source text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_country_code text;
  v_country_name text;
  v_referrer_host text;
  v_utm_source text;
  v_source text;
  v_device_type text;
begin
  if p_page is null or length(btrim(p_page)) = 0 or length(p_page) > 120 then
    raise exception 'Invalid page value' using errcode = '22023';
  end if;
  if p_visitor_id is null or length(p_visitor_id) > 100 or p_visitor_id !~ '^visitor_[A-Za-z0-9_-]+$' then
    raise exception 'Invalid visitor identifier' using errcode = '22023';
  end if;
  if coalesce(length(p_referrer_host), 0) > 180
     or coalesce(length(p_landing_path), 0) > 500
     or coalesce(length(p_utm_source), 0) > 120
     or coalesce(length(p_utm_medium), 0) > 120
     or coalesce(length(p_utm_campaign), 0) > 160
     or coalesce(length(p_country_code), 0) > 2
     or coalesce(length(p_country_name), 0) > 100
     or coalesce(length(p_city), 0) > 120
     or coalesce(length(p_region), 0) > 120
     or coalesce(length(p_browser_name), 0) > 80
     or coalesce(length(p_os_name), 0) > 80 then
    raise exception 'Visitor metadata exceeds allowed length' using errcode = '22023';
  end if;

  v_country_code := nullif(upper(btrim(coalesce(p_country_code, ''))), '');
  v_country_name := nullif(btrim(coalesce(p_country_name, '')), '');
  v_referrer_host := nullif(lower(btrim(coalesce(p_referrer_host, ''))), '');
  v_utm_source := nullif(btrim(coalesce(p_utm_source, '')), '');
  v_source := left(coalesce(v_utm_source, v_referrer_host, 'direct'), 180);
  v_device_type := case when p_device_type in ('mobile','desktop','tablet') then p_device_type else null end;

  insert into public.site_visits (
    page, visitor_id, country, country_code, country_name, city, region,
    source, referrer_host, device_type, browser_name, os_name,
    utm_source, utm_medium, utm_campaign, landing_path, location_source, is_visible
  ) values (
    btrim(p_page), p_visitor_id, v_country_name, v_country_code, v_country_name,
    nullif(btrim(coalesce(p_city, '')), ''),
    nullif(btrim(coalesce(p_region, '')), ''),
    v_source, v_referrer_host, v_device_type,
    nullif(btrim(coalesce(p_browser_name, '')), ''),
    nullif(btrim(coalesce(p_os_name, '')), ''),
    v_utm_source,
    nullif(btrim(coalesce(p_utm_medium, '')), ''),
    nullif(btrim(coalesce(p_utm_campaign, '')), ''),
    case when p_landing_path like '/%' then p_landing_path else '/' end,
    case when p_location_source = 'vercel-edge' then 'vercel-edge' else 'unavailable' end,
    true
  )
  returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.record_site_visit(text,text,text,text,text,text,text,text,text,text,text,text,text,text,text) from public;
grant execute on function public.record_site_visit(text,text,text,text,text,text,text,text,text,text,text,text,text,text,text) to anon, authenticated;
