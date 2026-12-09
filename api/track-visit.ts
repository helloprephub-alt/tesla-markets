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
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return send(503, { error: 'Visitor tracking is not configured on the server.' });

  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const now = new Date().toISOString();

  if (payload.heartbeat !== true) {
    const { error: visitError } = await db.from('site_visits').insert({
      page, visitor_id: visitorId, country, city, region, source, referrer_host: referrerHost
    });
    if (visitError) {
      console.error('Tesla Markets visitor event could not be saved', visitError.message);
      return send(500, { error: 'Could not save visitor activity.' });
    }
  }

  const { error: presenceError } = await db.from('site_presence').upsert({
    visitor_id: visitorId, page, last_seen_at: now, country, city, region, source, referrer_host: referrerHost
  }, { onConflict: 'visitor_id' });
  if (presenceError) {
    console.error('Tesla Markets visitor presence could not be saved', presenceError.message);
    return send(500, { error: 'Could not save visitor presence.' });
  }

  const { error: conversationError } = await db.from('support_conversations').update({
    visitor_country: country, visitor_city: city, visitor_region: region, visitor_source: source
  }).eq('visitor_id', visitorId);
  if (conversationError) {
    console.error('Tesla Markets visitor metadata could not be linked to enquiries', conversationError.message);
    return send(500, { error: 'Could not link visitor details to enquiries.' });
  }

  return send(200, { ok: true, country, city, region, source });
}
