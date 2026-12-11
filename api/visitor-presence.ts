type Request = { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> };
type Response = { statusCode: number; setHeader(name: string, value: string): void; end(body: string): void };

const clean = (value: unknown, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const header = (headers: Request['headers'], ...names: string[]) => {
  for (const name of names) {
    const value = headers[name] ?? headers[name.toLowerCase()];
    const result = Array.isArray(value) ? value[0] : value;
    if (typeof result === 'string' && result.trim()) return result.trim();
  }
  return '';
};
const decodeHeader = (value: string) => { try { return decodeURIComponent(value).slice(0, 120); } catch { return value.slice(0, 120); } };
const deviceDetails = (ua: string) => ({
  browser: /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other',
  os: /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other',
  device: /iPad|Tablet/.test(ua) ? 'tablet' : /Mobile|Android|iPhone/.test(ua) ? 'mobile' : 'desktop'
});

export default async function handler(request: Request, response: Response) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store, max-age=0');
  if (request.method !== 'POST') {
    response.statusCode = 405; response.setHeader('Allow', 'POST');
    response.end(JSON.stringify({ error: 'Method not allowed' })); return;
  }

  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
  if (!url || !anonKey) {
    response.statusCode = 503;
    response.end(JSON.stringify({ error: 'Visitor intelligence public API configuration is missing.' })); return;
  }

  const body = (request.body && typeof request.body === 'object' ? request.body : {}) as Record<string, unknown>;
  const visitorId = clean(body.visitorId, 100);
  const page = clean(body.page, 120);
  if (!/^visitor_[a-f0-9-]{36}$/i.test(visitorId) || !page) {
    response.statusCode = 400; response.end(JSON.stringify({ error: 'Invalid visitor session.' })); return;
  }

  const headers = request.headers || {};
  const ua = clean(header(headers, 'user-agent'), 500);
  const { browser, os, device } = deviceDetails(ua);
  const countryCode = clean(header(headers, 'x-vercel-ip-country', 'cf-ipcountry'), 8).toUpperCase();
  const countryName = countryCode ? (new Intl.DisplayNames(['en'], { type: 'region' }).of(countryCode) || countryCode) : '';
  const city = decodeHeader(header(headers, 'x-vercel-ip-city', 'cf-ipcity'));
  const region = decodeHeader(header(headers, 'x-vercel-ip-country-region', 'cf-region'));
  const referrer = clean(body.referrer, 500);
  let referrerHost = '';
  try { if (referrer) referrerHost = new URL(referrer).hostname.slice(0, 180); } catch {}
  const utm = (body.utm && typeof body.utm === 'object' ? body.utm : {}) as Record<string, unknown>;
  const metadata = {
    country: countryName || countryCode, country_code: countryCode, country_name: countryName, city, region,
    source: clean(utm.source, 120) || referrerHost || 'direct',
    referrer_host: referrerHost,
    utm_source: clean(utm.source, 120), utm_medium: clean(utm.medium, 120), utm_campaign: clean(utm.campaign, 160),
    device_type: device, browser_name: browser, os_name: os,
    is_visible: body.isVisible !== false
  };
  const payload = {
    visitorId, page, recordVisit: body.recordVisit === true,
    landingPath: clean(body.landingPath, 240),
    metadata: { ...metadata, country_name: countryName, location_source: countryCode || city || region ? 'hosting-network-geolocation' : 'unavailable' }
  };
  try {
    const endpoint = url.replace(/\\/$/, '') + '/functions/v1/visitor-presence';
    const result = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: 'Bearer ' + anonKey },
      body: JSON.stringify(payload)
    });
    const resultBody = await result.text();
    if (!result.ok) { response.statusCode = 502; response.end(JSON.stringify({ error: 'Visitor presence service rejected the request.', detail: resultBody.slice(0, 240) })); return; }
    response.statusCode = 200;
    response.end(JSON.stringify({ ok: true, location: { country: countryName || countryCode || null, region: region || null, city: city || null }, locationSource: countryCode || city || region ? 'hosting-network-geolocation' : 'unavailable' }));
  } catch { response.statusCode = 502; response.end(JSON.stringify({ error: 'Visitor presence service could not be reached.' })); }
}
