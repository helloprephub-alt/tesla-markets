-- Allow the trusted Vercel tracking route to persist approximate visit metadata
-- through a narrowly scoped SECURITY DEFINER RPC, without a service-role key.
create or replace function public.record_visitor_activity_geo(
  p_visitor_id text,
  p_page text,
  p_country text,
  p_city text,
  p_region text,
  p_source text,
  p_referrer_host text,
  p_heartbeat boolean
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_country text;
  v_city text;
  v_region text;
  v_source text;
  v_referrer text;
begin
  if coalesce(auth.role(),'') not in ('anon','authenticated','service_role') then
    raise exception 'Not authorised to record visitor activity';
  end if;
  if p_visitor_id is null or p_visitor_id !~ '^visitor_[0-9a-f-]{36}$' then
    raise exception 'Invalid visitor identifier';
  end if;
  if p_page is null or length(p_page)=0 or length(p_page)>120 or left(p_page,2)='//' then
    raise exception 'Invalid page value';
  end if;

  v_country := case when p_country ~ '^[A-Z]{2}$' then p_country else null end;
  v_city := left(nullif(btrim(p_city),''),120);
  v_region := left(nullif(btrim(p_region),''),24);
  v_source := left(coalesce(nullif(btrim(p_source),''),'Direct'),100);
  v_referrer := left(nullif(btrim(p_referrer_host),''),180);

  if coalesce(p_heartbeat,false) is not true then
    insert into public.site_visits(page,visitor_id,country,city,region,source,referrer_host)
    values(left(p_page,120),p_visitor_id,v_country,v_city,v_region,v_source,v_referrer);
  end if;

  insert into public.site_presence(visitor_id,page,last_seen_at,country,city,region,source,referrer_host)
  values(p_visitor_id,left(p_page,120),now(),v_country,v_city,v_region,v_source,v_referrer)
  on conflict(visitor_id) do update set
    page=excluded.page,
    last_seen_at=excluded.last_seen_at,
    country=coalesce(excluded.country,public.site_presence.country),
    city=coalesce(excluded.city,public.site_presence.city),
    region=coalesce(excluded.region,public.site_presence.region),
    source=coalesce(excluded.source,public.site_presence.source),
    referrer_host=coalesce(excluded.referrer_host,public.site_presence.referrer_host);

  update public.support_conversations
  set visitor_country=coalesce(v_country,visitor_country),
      visitor_city=coalesce(v_city,visitor_city),
      visitor_region=coalesce(v_region,visitor_region),
      visitor_source=coalesce(v_source,visitor_source)
  where visitor_id=p_visitor_id;
end;
$function$;

revoke all on function public.record_visitor_activity_geo(text,text,text,text,text,text,text,boolean) from public;
grant execute on function public.record_visitor_activity_geo(text,text,text,text,text,text,text,boolean) to anon,authenticated;
