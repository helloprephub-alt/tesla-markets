import { createClient } from '@supabase/supabase-js';

type Request = { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> };
type Response = { statusCode: number; setHeader(name: string, value: string): void; end(body: string): void };
const clean = (value: unknown, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const decodeHeader = (value: unknown) => { const raw = clean(value, 180); try { return decodeURIComponent(raw); } catch { return raw; } };
const userAgentDetails = (ua: string) => ({
  browser: /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other',
  os: /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other',
  device: /iPad|Tablet/.test(ua) ? 'tablet' : /Mobile|Android|iPhone/.test(ua) ? 'mobile' : 'desktop'
});
export default async function handler(request: Request, response: Response) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store, max-age=0');
  response.setHeader('Vary', 'Origin');
  if (request.method !== 'POST') { response.statusCode = 405; response.setHeader('Allow', 'POST'); response.end(JSON.stringify({ error: 'Method not allowed' })); return; }
  const url = process.env.VITE_SUPABASE_URL || '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || '';
  if (!url || !anonKey) { response.statusCode = 503; response.end(JSON.stringify({ error: 'Visitor tracking is not configured' })); return; }
  const body = (request.body && typeof request.body === 'object' ? request.body : {}) as Record<string, unknown>;
  const visitorId = clean(body.visitorId, 100), page = clean(body.page, 120);
  if (!/^visitor_[a-f0-9-]{36}$/i.test(visitorId) || !page) { response.statusCode = 400; response.end(JSON.stringify({ error: 'Invalid visitor session' })); return; }
  const headers = request.headers || {}, ua = clean(headers['user-agent'], 500), { browser, os, device } = userAgentDetails(ua);
  const referrer = clean(body.referrer, 500); let referrerHost = '';
  try { if (referrer) referrerHost = new URL(referrer).hostname.slice(0, 180); } catch {}
  const countryCode = clean(headers['x-vercel-ip-country'], 8).toUpperCase();
  const countryName = countryCode ? (new Intl.DisplayNames(['en'], { type: 'region' }).of(countryCode) || countryCode) : '';
  const city = decodeHeader(headers['x-vercel-ip-city']);
  const region = decodeHeader(headers['x-vercel-ip-country-region']);
  const utm = (body.utm && typeof body.utm === 'object' ? body.utm : {}) as Record<string, unknown>;
  const metadata = {
    country_code: countryCode, country_name: countryName, city, region, referrer_host: referrerHost,
    utm_source: clean(utm.source, 120), utm_medium: clean(utm.medium, 120), utm_campaign: clean(utm.campaign, 160),
    device_type: device, browser_name: browser, os_name: os, is_visible: body.isVisible !== false
  };
  const supabase = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { error: presenceError } = await supabase.rpc('record_site_presence_intelligence', { p_visitor_id: visitorId, p_page: page, p_metadata: metadata });
  if (presenceError) { response.statusCode = 502; response.end(JSON.stringify({ error: 'Could not record visitor presence' })); return; }
  if (body.recordVisit === true) {
    const { error: visitError } = await supabase.from('site_visits').insert({ page, visitor_id: visitorId, ...metadata, landing_path: clean(body.landingPath, 240) });
    if (visitError) { response.statusCode = 502; response.end(JSON.stringify({ error: 'Presence recorded; page view could not be saved' })); return; }
  }
  response.statusCode = 204; response.end('');
}
