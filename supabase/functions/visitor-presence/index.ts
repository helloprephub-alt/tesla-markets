import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Payload = { visitorId?: unknown; page?: unknown; recordVisit?: unknown; landingPath?: unknown; metadata?: Record<string, unknown> };
const clean = (value: unknown, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: corsHeaders });

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  let body: Payload;
  try { body = await request.json() as Payload; } catch { return json({ error: 'Invalid JSON body' }, 400); }
  const visitorId = clean(body.visitorId, 100);
  const page = clean(body.page, 120);
  if (!/^visitor_[a-f0-9-]{36}$/i.test(visitorId) || !page) return json({ error: 'Invalid visitor session' }, 400);
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const suppliedApiKey = request.headers.get('apikey') || '';
  const acceptedKeys = new Set<string>();
  const legacyAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (legacyAnonKey) acceptedKeys.add(legacyAnonKey);
  try {
    const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}') as Record<string, string>;
    for (const value of Object.values(publishableKeys)) if (typeof value === 'string' && value) acceptedKeys.add(value);
  } catch {}
  if (!suppliedApiKey || !acceptedKeys.has(suppliedApiKey)) return json({ error: 'A valid Tesla Markets public API key is required' }, 401);
  if (!supabaseUrl || !serviceRoleKey) return json({ error: 'Visitor intelligence backend is not configured' }, 503);
  const input = body.metadata && typeof body.metadata === 'object' ? body.metadata : {};
  const metadata = {
    country: clean(input.country, 100), country_code: clean(input.country_code, 8).toUpperCase(), country_name: clean(input.country_name, 100),
    city: clean(input.city, 100), region: clean(input.region, 100), source: clean(input.source, 120) || 'direct', referrer_host: clean(input.referrer_host, 180),
    device_type: clean(input.device_type, 40), browser_name: clean(input.browser_name, 60), os_name: clean(input.os_name, 60),
    utm_source: clean(input.utm_source, 120), utm_medium: clean(input.utm_medium, 120), utm_campaign: clean(input.utm_campaign, 160),
    is_visible: input.is_visible !== false, location_source: clean(input.location_source, 60) || 'unavailable'
  };
  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: previous, error: previousError } = await supabase.from('site_presence').select('started_at,last_seen_at,page').eq('visitor_id', visitorId).maybeSingle();
  if (previousError) return json({ error: 'Could not read visitor session' }, 502);
  const now = new Date().toISOString();
  const { error: presenceError } = await supabase.from('site_presence').upsert({
    visitor_id: visitorId, page, last_seen_at: now, started_at: previous?.started_at || now,
    country: metadata.country, country_code: metadata.country_code, country_name: metadata.country_name, city: metadata.city, region: metadata.region,
    source: metadata.source, referrer_host: metadata.referrer_host, device_type: metadata.device_type, browser_name: metadata.browser_name, os_name: metadata.os_name,
    utm_source: metadata.utm_source, utm_medium: metadata.utm_medium, utm_campaign: metadata.utm_campaign, is_visible: metadata.is_visible, location_source: metadata.location_source
  }, { onConflict: 'visitor_id' });
  if (presenceError) return json({ error: 'Could not save visitor presence' }, 502);
  if (body.recordVisit === true) {
    const { error: visitError } = await supabase.from('site_visits').insert({ page, visitor_id: visitorId, created_at: now, ...metadata, landing_path: clean(body.landingPath, 240) });
    if (visitError) return json({ error: 'Presence saved but page entry could not be recorded' }, 502);
    // The existing site_visits trigger creates the single first-visitor alert.
    // Only create a page-activity alert when an established visitor changes pages.
    if (previous && previous.page !== page) {
      const location = [metadata.city, metadata.region, metadata.country_name || metadata.country_code].filter(Boolean).join(', ') || 'Location unavailable from network metadata';
      const { error: noticeError } = await supabase.from('admin_notifications').insert({
        type: 'visitor_page_view', title: 'Visitor opened another page',
        body: 'A visitor viewed ' + page + '. Location: ' + location + '. Device: ' + (metadata.device_type || 'unknown') + '. Source: ' + metadata.source + '.',
        entity_type: 'site_presence', entity_id: visitorId, is_read: false, created_at: now
      });
      if (noticeError) return json({ error: 'Page entry recorded but notification could not be saved' }, 502);
    }
  }
  return json({ ok: true, location: { country: metadata.country_name || metadata.country_code || null, region: metadata.region || null, city: metadata.city || null }, locationSource: metadata.location_source });
});
