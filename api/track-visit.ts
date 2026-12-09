import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';

type Request = IncomingMessage & { body?: unknown };
type VisitPayload = { visitorId?: unknown; page?: unknown; firstReferrer?: unknown; landingUrl?: unknown; heartbeat?: unknown };

function header(request: IncomingMessage, name: string): string {
  const value = request.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] || '' : value || '';
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max)
    : '';
}

function safeUrl(value: unknown): URL | null {
  const raw = clean(value, 2048);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed : null;
  } catch {
    return null;
  }
}

function decodedHeader(value: string, max: number): string | null {
  if (!value) return null;
  try { return decodeURIComponent(value.replace(/\+/g, '%20')).slice(0, max); }
  catch { return value.slice(0, max); }
}

export default async function handler(request: Request, response: ServerResponse) {
  const send = (status: number, payload: Record<string, unknown>) => {
    response.statusCode = status;
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Cache-Control', 'no-store');
    response.end(JSON.stringify(payload));
  };

  if (request.method !== 'POST') return send(405, { error: 'Method not allowed' });

  let payload: VisitPayload;
  try {
    payload = typeof request.body === 'string'
      ? JSON.parse(request.body) as VisitPayload
      : (request.body || {}) as VisitPayload;
  } catch {
    return send(400, { error: 'Invalid JSON payload' });
  }

  const visitorId = clean(payload.visitorId, 64);
  const page = clean(payload.page, 120);
  if (!/^visitor_[0-9a-f-]{36}$/i.test(visitorId) || !page || page.startsWith('//')) {
    return send(400, { error: 'Invalid visitor or page value' });
  }

  const referrerUrl = safeUrl(payload.firstReferrer);
  const landingUrl = safeUrl(payload.landingUrl);
  const referrerHost = referrerUrl?.hostname.slice(0, 180) || null;
  const utmSource = landingUrl ? clean(landingUrl.searchParams.get('utm_source'), 100) : '';
  const source = utmSource || referrerHost || 'Direct';

  const countryHeader = header(request, 'x-vercel-ip-country').toUpperCase();
  const country = /^[A-Z]{2}$/.test(countryHeader) ? countryHeader : null;
  const city = decodedHeader(header(request, 'x-vercel-ip-city'), 120);
  const region = decodedHeader(header(request, 'x-vercel-ip-country-region'), 24);

  const url = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return send(503, { error: 'Visitor tracking is not configured on the server.' });

  const db = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { error: trackingError } = await db.rpc('record_visitor_activity_geo', {
    p_visitor_id: visitorId,
    p_page: page,
    p_country: country,
    p_city: city,
    p_region: region,
    p_source: source,
    p_referrer_host: referrerHost,
    p_heartbeat: payload.heartbeat === true
  });
  if (trackingError) {
    console.error('Tesla Markets visitor activity could not be saved', trackingError.message);
    return send(500, { error: 'Could not save visitor activity.' });
  }

  return send(200, { ok: true, country, city, region, source });
}
