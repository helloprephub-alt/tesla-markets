-- Send customer-message Web Push to every current administrator device.
-- Exclude incomplete/expired endpoints and any profile not explicitly marked admin.
CREATE OR REPLACE FUNCTION public.notify_admins_of_customer_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  subs jsonb;
  secret_value text;
  customer_name text;
  customer_email text;
  push_request_id bigint;
BEGIN
  IF NEW.sender_role IS DISTINCT FROM 'customer' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'endpoint', s.endpoint,
        'keys', jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth)
      )
      ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO subs
  FROM public.admin_push_subscriptions AS s
  JOIN public.customer_profiles AS cp
    ON cp.id = s.user_id
   AND cp.is_admin IS TRUE
  WHERE s.endpoint IS NOT NULL
    AND s.endpoint <> ''
    AND s.p256dh IS NOT NULL
    AND s.p256dh <> ''
    AND s.auth IS NOT NULL
    AND s.auth <> ''
    AND (s.expiration_time IS NULL OR s.expiration_time > now());

  IF jsonb_array_length(subs) = 0 THEN
    RAISE WARNING 'Tesla Markets push skipped: no valid administrator subscriptions';
    RETURN NEW;
  END IF;

  SELECT
    COALESCE(NULLIF(cp.display_name, ''), sc.visitor_email, 'A customer'),
    sc.visitor_email
  INTO customer_name, customer_email
  FROM public.support_conversations AS sc
  LEFT JOIN public.customer_profiles AS cp ON cp.id = sc.customer_id
  WHERE sc.id = NEW.conversation_id;

  SELECT decrypted_secret
  INTO secret_value
  FROM vault.decrypted_secrets
  WHERE name = 'tesla_markets_push_webhook_secret'
  LIMIT 1;

  IF secret_value IS NULL OR secret_value = '' THEN
    RAISE WARNING 'Tesla Markets push webhook secret is not configured in Vault';
    RETURN NEW;
  END IF;

  push_request_id := net.http_post(
    url := 'https://tesla-markets.vercel.app/api/push-notify',
    body := jsonb_build_object(
      'record', jsonb_build_object(
        'id', NEW.id,
        'body', COALESCE(NULLIF(NEW.body, ''), 'A customer sent an attachment'),
        'conversation_id', NEW.conversation_id,
        'customer_name', customer_name,
        'customer_email', customer_email
      ),
      'subscriptions', subs
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-tesla-push-secret', secret_value
    ),
    timeout_milliseconds := 20000
  );

  RAISE LOG 'Tesla Markets push request queued: message_id %, request_id %, subscriptions %',
    NEW.id, push_request_id, jsonb_array_length(subs);

  RETURN NEW;
END;
$function$;
