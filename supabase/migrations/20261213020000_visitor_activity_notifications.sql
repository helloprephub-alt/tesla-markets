-- Visitor activity notification delivery is additive. Existing notification triggers remain unchanged.
create or replace function public.notify_admins_of_visitor_activity_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_title text;
  v_body text;
  v_location text;
  v_source text;
  v_subscriptions jsonb;
  v_secret text;
  v_push boolean := false;
begin
  v_title := case new.event_type
    when 'page_view' then 'Visitor opened a page'
    when 'navigation' then 'Visitor navigated to another page'
    when 'shop_opened' then 'Visitor entered the shop'
    when 'category_viewed' then 'Visitor viewed a shop category'
    when 'product_viewed' then 'Visitor opened a product'
    when 'cart_opened' then 'Visitor opened their cart'
    when 'cart_item_added' then 'Product added to cart'
    when 'cart_item_removed' then 'Product removed from cart'
    when 'cart_updated' then 'Visitor updated their cart'
    when 'checkout_started' then 'Shop checkout started'
    when 'checkout_details_submitted' then 'Checkout details submitted'
    when 'order_submitted' then 'New shop order submitted'
    when 'order_confirmed' then 'Shop order confirmed'
    when 'payment_proof_submitted' then 'Shop payment proof submitted'
    when 'vehicle_collection_viewed' then 'Visitor opened vehicle collection'
    when 'vehicle_selected' then 'Visitor selected a vehicle'
    when 'vehicle_configuration_updated' then 'Vehicle configuration updated'
    when 'vehicle_checkout_started' then 'Vehicle checkout started'
    when 'vehicle_enquiry_started' then 'Vehicle enquiry started'
    when 'vehicle_enquiry_submitted' then 'Vehicle enquiry submitted'
    when 'investment_started' then 'Investment journey started'
    when 'investment_option_selected' then 'Investment option selected'
    when 'investment_details_submitted' then 'Investment details submitted'
    when 'investment_enquiry_submitted' then 'Investment enquiry submitted'
    when 'enquiry_started' then 'Visitor started an enquiry'
    when 'enquiry_submitted' then 'New website enquiry submitted'
    when 'account_signup' then 'New customer account registered'
    when 'account_login' then 'Customer signed in'
    else 'Visitor interaction'
  end;

  select
    nullif(concat_ws(', ', nullif(sp.city,''), nullif(sp.region,''), nullif(sp.country,'')), ''),
    coalesce(nullif(sp.source,''), nullif(sp.referrer_host,''), 'Direct / unknown')
  into v_location, v_source
  from public.site_presence sp
  where sp.visitor_id = new.visitor_id
  limit 1;

  v_body := left(concat_ws(' · ',
    coalesce(v_location, 'Location unavailable'),
    'Source: ' || coalesce(v_source, 'Direct / unknown'),
    'Page: ' || new.page,
    nullif(new.label,''),
    'Visitor: ' || right(new.visitor_id, 8)
  ), 240);

  insert into public.admin_notifications(type,title,body,entity_type,entity_id,is_read,created_at)
  values('visitor_activity',left(v_title,120),v_body,'visitor_activity',new.id::text,false,now());

  v_push := new.event_type in (
    'navigation','shop_opened','category_viewed','product_viewed',
    'cart_opened','cart_item_added','cart_item_removed','cart_updated',
    'checkout_started','checkout_details_submitted','order_submitted','order_confirmed',
    'payment_proof_submitted','vehicle_collection_viewed','vehicle_selected',
    'vehicle_configuration_updated','vehicle_checkout_started','vehicle_enquiry_started',
    'vehicle_enquiry_submitted','investment_started','investment_option_selected',
    'investment_details_submitted','investment_enquiry_submitted','enquiry_started',
    'enquiry_submitted','account_signup'
  );

  -- Avoid sending two push alerts for the first arrival: the existing new/returning
  -- visitor notification already covers it. Push subsequent page-to-page movement.
  if new.event_type = 'page_view' then
    select exists (
      select 1 from public.visitor_activity_events prior
      where prior.visitor_id = new.visitor_id
        and prior.id <> new.id
        and prior.event_type = 'page_view'
        and prior.page <> new.page
        and prior.created_at > now() - interval '30 minutes'
    ) into v_push;
  end if;

  if not v_push then return new; end if;

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'endpoint', active_sub.endpoint,
      'keys', jsonb_build_object('p256dh', active_sub.p256dh, 'auth', active_sub.auth)
    )),
    '[]'::jsonb
  )
  into v_subscriptions
  from (
    select distinct on (s.user_id)
      s.user_id, s.endpoint, s.p256dh, s.auth
    from public.admin_push_subscriptions s
    join public.customer_profiles cp on cp.id = s.user_id and cp.is_admin = true
    where s.endpoint is not null and s.p256dh is not null and s.auth is not null
      and (s.expiration_time is null or s.expiration_time > now())
    order by s.user_id, s.updated_at desc nulls last, s.created_at desc
  ) active_sub;

  if jsonb_array_length(v_subscriptions) = 0 then return new; end if;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'tesla_markets_push_webhook_secret'
  limit 1;

  if v_secret is null or v_secret = '' then
    raise warning 'Tesla Markets visitor activity push secret is not configured in Vault';
    return new;
  end if;

  perform net.http_post(
    url := 'https://tesla-markets.vercel.app/api/push-notify',
    body := jsonb_build_object(
      'record', jsonb_build_object(
        'id', new.id::text,
        'title', left(v_title, 120),
        'body', left(v_body, 180),
        'customer_name', 'Tesla Markets',
        'url', '/admin.html?page=admin&app=tesla-markets-admin&section=visitors'
      ),
      'subscriptions', v_subscriptions
    ),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-tesla-push-secret', v_secret),
    timeout_milliseconds := 20000
  );

  return new;
end;
$function$;

drop trigger if exists visitor_activity_event_admin_alert on public.visitor_activity_events;
create trigger visitor_activity_event_admin_alert
after insert on public.visitor_activity_events
for each row execute function public.notify_admins_of_visitor_activity_event();
